"""FastAPI application for REM TANGAN — all contract endpoints."""
from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import agent, config
from app.agent import run_agent_evaluate
from app.auth import bearer_token, current_user, log_in, log_out, require_admin, require_customer
from app.agent_tools import HUMAN_DECIDED, destination_type, normalize_destination, page_age_days
from app.db import (
    Account,
    AgentProposal,
    AuditLog,
    EvidenceRecord,
    ProtectionSetting,
    ReviewQueue,
    Transaction,
    User,
    get_db,
    init_db_and_seed,
    parse_details,
    reset_all_demo,
    to_utc,
    utcnow,
    write_audit,
)
from app.demo_users import DEMO_USERS
from app.engine import (
    InsufficientFundsError,
    cancel_held_transaction,
    find_idempotent,
    process_transfer,
    request_transaction_review,
    resume_held_transaction,
    return_disputed_transaction,
)
from app.schemas import (
    AccountOut,
    AgentEvaluateResponse,
    AgentProposalOut,
    AuditLogListResponse,
    AuditLogOut,
    CancelResponse,
    CapabilitiesOut,
    CitationOut,
    DemoAccountCardOut,
    DemoLoginOut,
    EvidenceDeleteResponse,
    EvidenceListResponse,
    EvidencePatchRequest,
    EvidencePatchResponse,
    EvidenceRecordOut,
    HealthResponse,
    LoginRequest,
    LoginResponse,
    MeAccountResponse,
    ProtectionOut,
    ProtectionUpdateRequest,
    RequestReviewRequest,
    RequestReviewResponse,
    ResetBalanceResponse,
    ResumeResponse,
    ReviewItemOut,
    ReviewListResponse,
    ReviewResolveRequest,
    ReviewResolveResponse,
    SyntheticSourceOut,
    SyntheticSourcesResponse,
    TargetOut,
    ToolCallOut,
    TransactionOut,
    TransferCreateRequest,
    TransferResponse,
    UserOut,
)
from app.synthetic_data import BANK, DEMO_ACCOUNTS, QRIS, SYNTHETIC_BY_DOC_ID, SYNTHETIC_SOURCES, TARGETS, merchant_name


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db_and_seed()
    yield


app = FastAPI(title="REM TANGAN API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def _sender(db: Session, user: User) -> tuple[Account, ProtectionSetting | None]:
    """Rekening dan perlindungan milik pengguna yang sedang masuk."""
    account = db.query(Account).filter_by(user_id=user.id).first()
    if account is None:
        raise HTTPException(status_code=404, detail="Akun ini belum punya rekening.")
    return account, db.query(ProtectionSetting).filter_by(user_id=user.id).first()


def _account_out(account: Account) -> AccountOut:
    return AccountOut(
        id=account.id,
        bank_name=account.bank_name,
        account_number=account.account_number,
        balance=account.balance,
        currency=account.currency,
        updated_at=to_utc(account.updated_at),
    )


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, email=user.email, role=user.role)


def _protection_out(p: ProtectionSetting) -> ProtectionOut:
    return ProtectionOut(
        id=p.id,
        is_enabled=p.is_enabled,
        delay_seconds=p.delay_seconds,
        consent_accepted=p.consent_accepted,
        consent_accepted_at=to_utc(p.consent_accepted_at),
        review_policy_version=p.review_policy_version,
        updated_at=to_utc(p.updated_at),
    )


def _txn_out(db: Session, t: Transaction) -> TransactionOut:
    dispute = None
    if t.engine_decision == "BUKTI_KUAT":
        dispute = (
            db.query(ReviewQueue)
            .filter_by(transaction_id=t.id, reason_type="USER_DISPUTE")
            .order_by(ReviewQueue.created_at.desc())
            .first()
        )
    return TransactionOut(
        id=t.id,
        sender_account_id=t.sender_account_id,
        target_account_number=t.target_account_number,
        target_bank_name=t.target_bank_name,
        amount=t.amount,
        note=t.note,
        engine_decision=t.engine_decision,
        matched_evidence_id=t.matched_evidence_id,
        status=t.status,
        hold_until=to_utc(t.hold_until),
        created_at=to_utc(t.created_at),
        updated_at=to_utc(t.updated_at),
        merchant_name=merchant_name(t.target_account_number),
        review_status=dispute.status if dispute else None,
        review_notes=dispute.reviewer_notes if dispute and dispute.status in ("APPROVED", "REJECTED") else None,
    )


def _evidence_out(e: EvidenceRecord | None) -> EvidenceRecordOut | None:
    if e is None:
        return None
    return EvidenceRecordOut(
        id=e.id,
        account_number=e.account_number,
        bank_name=e.bank_name,
        status=e.status,
        extracted_summary=e.extracted_summary,
        raw_text=e.raw_text,
        source_doc_id=e.source_doc_id,
        source_name=e.source_name,
        authorization_status=e.authorization_status,
        validated_by="Peninjau" if e.status in HUMAN_DECIDED else "Belum diputuskan peninjau",
        expires_at=to_utc(e.expires_at),
        is_enabled=e.is_enabled,
        created_at=to_utc(e.created_at),
        updated_at=to_utc(e.updated_at),
    )


def _citations_out(citations: list[dict]) -> list[CitationOut]:
    out = []
    for c in citations:
        page = SYNTHETIC_BY_DOC_ID.get(c["doc_id"])
        out.append(
            CitationOut(
                doc_id=c["doc_id"],
                quote=c["quote"],
                title=page["title"] if page else None,
                page_text=page["raw_text"] if page else None,
                age_days=page_age_days(page) if page else None,
            )
        )
    return out


def _latest_proposal_out(db: Session, r: ReviewQueue) -> AgentProposalOut | None:
    """Usulan yang menempel pada item ini; kalau tidak ada, usulan terakhir untuk tujuan yang sama."""
    q = db.query(AgentProposal).order_by(AgentProposal.created_at.desc())
    p = q.filter_by(review_id=r.id).first() or q.filter_by(destination=r.account_number).first()
    if p is None:
        return None
    return AgentProposalOut(
        destination=p.destination,
        destination_type=p.destination_type,
        holder_name=p.holder_name,
        verdict=p.verdict,
        reasoning=p.reasoning,
        citations=_citations_out(json.loads(p.citations or "[]")),
        downgrade_reason=p.downgrade_reason,
        run_mode=p.run_mode,
        created_at=to_utc(p.created_at),
    )


def _agent_out(db: Session, result: dict) -> AgentEvaluateResponse:
    evidence = db.query(EvidenceRecord).filter_by(id=result["evidence_id"]).first() if result.get("evidence_id") else None
    review = db.query(ReviewQueue).filter_by(id=result["review_id"]).first() if result.get("review_id") else None
    return AgentEvaluateResponse(
        run_mode=result["run_mode"],
        fallback_reason=result["fallback_reason"],
        model_name=result["model_name"],
        account_number=result["account_number"],
        final_status=result["final_status"],
        verdict=result["verdict"],
        summary=result["summary"],
        duration_ms=result["duration_ms"],
        tool_calls=[ToolCallOut(**c) for c in result["tool_calls"]],
        proposals=[
            AgentProposalOut(
                destination=p["destination"],
                destination_type=p["destination_type"],
                holder_name=p["holder_name"],
                verdict=p["verdict"],
                reasoning=p["reasoning"],
                citations=_citations_out(p["citations"]),
                downgrade_reason=p["downgrade_reason"],
                run_mode=result["run_mode"],
                outcome=p["outcome"],
            )
            for p in result["proposals"]
        ],
        evidence_record=_evidence_out(evidence),
        review_item=_review_out(db, review) if review else None,
    )


def _review_out(db: Session, r: ReviewQueue) -> ReviewItemOut:
    evidence = None
    if r.evidence_id:
        evidence = db.query(EvidenceRecord).filter_by(id=r.evidence_id).first()
    transaction = db.query(Transaction).filter_by(id=r.transaction_id).first() if r.transaction_id else None
    return ReviewItemOut(
        id=r.id,
        evidence_id=r.evidence_id,
        transaction_id=r.transaction_id,
        account_number=r.account_number,
        reason_type=r.reason_type,
        status=r.status,
        reviewer_notes=r.reviewer_notes,
        resolved_at=to_utc(r.resolved_at),
        created_at=to_utc(r.created_at),
        updated_at=to_utc(r.updated_at),
        evidence_record=_evidence_out(evidence),
        proposal=_latest_proposal_out(db, r),
        transaction=_txn_out(db, transaction) if transaction else None,
    )


def _audit_out(a: AuditLog) -> AuditLogOut:
    return AuditLogOut(
        id=a.id,
        actor_type=a.actor_type,
        actor_id=a.actor_id,
        action=a.action,
        entity_type=a.entity_type,
        entity_id=a.entity_id,
        account_number=a.account_number,
        merchant_name=merchant_name(a.account_number),
        details=parse_details(a.details),
        created_at=to_utc(a.created_at),
    )


def _capabilities() -> CapabilitiesOut:
    return CapabilitiesOut(
        db_backend=config.db_backend(), ai_mode=config.ai_mode(), model=config.GEMINI_MODEL
    )


# --------------------------------------------------------------------------
# 0. Masuk dan keluar
# --------------------------------------------------------------------------
@app.get("/api/auth/demo-accounts", response_model=list[DemoLoginOut])
def demo_accounts():
    """Akun contoh untuk halaman masuk. Kata sandinya sengaja terbuka, isinya fiktif."""
    return [DemoLoginOut(**{k: u[k] for k in DemoLoginOut.model_fields}) for u in DEMO_USERS]


@app.post("/api/auth/login", response_model=LoginResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    result = log_in(db, body.email, body.password)
    if result is None:
        raise HTTPException(status_code=401, detail="Email atau kata sandinya salah.")
    db.commit()
    token, user = result
    return LoginResponse(token=token, user=_user_out(user))


@app.post("/api/auth/logout", status_code=204)
def logout(token: str = Depends(bearer_token), db: Session = Depends(get_db)):
    log_out(db, token)
    db.commit()


# --------------------------------------------------------------------------
# 1. GET /api/health
# --------------------------------------------------------------------------
@app.get("/api/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        status="ok",
        db_backend=config.db_backend(),
        ai_mode=config.ai_mode(),
        model=config.GEMINI_MODEL,
        ai_last_error=agent.last_ai_error,
    )


# --------------------------------------------------------------------------
# 2. GET /api/me/account
# --------------------------------------------------------------------------
@app.get("/api/me/account", response_model=MeAccountResponse)
def me_account(user: User = Depends(require_customer), db: Session = Depends(get_db)):
    account, protection = _sender(db, user)
    txns = (
        db.query(Transaction)
        .filter_by(sender_account_id=account.id)
        .order_by(Transaction.created_at.desc())
        .all()
    )
    return MeAccountResponse(
        user=_user_out(user),
        account=_account_out(account),
        protection=_protection_out(protection),
        transactions=[_txn_out(db, t) for t in txns],
        capabilities=_capabilities(),
    )


# --------------------------------------------------------------------------
# 3. PUT /api/me/protection
# --------------------------------------------------------------------------
@app.put("/api/me/protection", response_model=ProtectionOut)
def update_protection(body: ProtectionUpdateRequest, user: User = Depends(require_customer), db: Session = Depends(get_db)):
    if body.is_enabled and not body.consent_accepted:
        raise HTTPException(status_code=400, detail="consent_accepted harus true untuk mengaktifkan perlindungan.")
    account, protection = _sender(db, user)
    now = utcnow()
    protection.is_enabled = body.is_enabled
    protection.delay_seconds = body.delay_seconds
    if body.consent_accepted:
        protection.consent_accepted = True
        if protection.consent_accepted_at is None:
            protection.consent_accepted_at = now
    else:
        protection.consent_accepted = False
        protection.consent_accepted_at = None
    protection.updated_at = now
    write_audit(
        db,
        actor_type="USER",
        actor_id=user.id,
        action="PROTECTION_SETTINGS_UPDATED",
        entity_type="protection_setting",
        entity_id=protection.id,
        account_number=account.account_number,
        details={
            "is_enabled": body.is_enabled,
            "delay_seconds": body.delay_seconds,
            "consent_accepted": body.consent_accepted,
        },
    )
    db.commit()
    db.refresh(protection)
    return _protection_out(protection)


# --------------------------------------------------------------------------
# 4. POST /api/demo/reset-balance
# --------------------------------------------------------------------------
@app.post("/api/demo/reset-balance", response_model=ResetBalanceResponse)
def reset_balance(reset_all: bool = Query(default=False), user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Pengguna mengisi ulang saldonya sendiri. Reset penuh mengembalikan data semua akun."""
    is_customer = user.role == "END_USER"
    if not reset_all and not is_customer:
        raise HTTPException(status_code=403, detail="Isi ulang saldo hanya untuk pengguna.")
    try:
        account = _sender(db, user)[0] if is_customer else None
        if reset_all:
            reset_all_demo(db)
            message = "Demo direset penuh: saldo, bukti, antrean review, dan transaksi dikembalikan ke awal."
        else:
            account.balance = next(u["account"]["balance"] for u in DEMO_USERS if u["id"] == user.id)
            account.updated_at = utcnow()
            message = f"Saldo demo pengirim direset ke {account.balance}."
        write_audit(
            db,
            actor_type="USER" if is_customer else "REVIEWER",
            actor_id=user.id,
            action="DEMO_RESET_ALL" if reset_all else "DEMO_RESET_BALANCE",
            entity_type="account" if account else None,
            entity_id=account.id if account else None,
            account_number=account.account_number if account else None,
            details={"reset_all": reset_all},
        )
        db.commit()
        if account:
            db.refresh(account)
    except Exception:
        db.rollback()
        raise
    return ResetBalanceResponse(account=_account_out(account) if account else None, message=message)


# --------------------------------------------------------------------------
# 5. POST /api/transfers  (synchronous, deterministic, ZERO LLM calls)
# --------------------------------------------------------------------------
@app.post("/api/transfers", response_model=TransferResponse)
def create_transfer(
    body: TransferCreateRequest,
    idempotency_key_header: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    account, protection = _sender(db, user)
    idem = body.idempotency_key or idempotency_key_header

    def run() -> dict:
        return process_transfer(
            db,
            sender_account=account,
            protection=protection,
            target_bank_name=body.target_bank_name,
            # "8801 0003" dan "8801-0003" adalah tujuan yang sama, jadi buktinya juga sama.
            target_account_number=normalize_destination(body.target_account_number) or body.target_account_number.strip(),
            amount=body.amount,
            note=body.note,
            idempotency_key=idem,
        )

    try:
        result = run()
        db.commit()
    except (InsufficientFundsError, IntegrityError) as exc:
        db.rollback()
        # Kiriman yang sama persis tiba bersamaan dan satunya sudah tercatat: pakai yang itu.
        if find_idempotent(db, idem) is not None:
            result = run()
        elif isinstance(exc, InsufficientFundsError):
            raise HTTPException(status_code=400, detail=str(exc))
        else:
            raise
    except Exception:
        db.rollback()
        raise
    txn = result["transaction"]
    db.refresh(txn)
    return TransferResponse(
        transaction=_txn_out(db, txn),
        account_balance=account.balance,
        message=result["message"],
        disclaimer=result["disclaimer"],
        matched_evidence=_evidence_out(result["matched_evidence"]),
    )


# --------------------------------------------------------------------------
# 6. POST /api/transfers/{id}/cancel
# --------------------------------------------------------------------------
@app.post("/api/transfers/{id}/cancel", response_model=CancelResponse)
def cancel_transfer(id: str, user: User = Depends(require_customer), db: Session = Depends(get_db)):
    account, _protection = _sender(db, user)
    txn = db.query(Transaction).filter_by(id=id, sender_account_id=account.id).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan.")
    try:
        cancel_held_transaction(db, transaction=txn, sender_account=account)
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.refresh(txn)
    return CancelResponse(transaction=_txn_out(db, txn), account_balance=account.balance)


# --------------------------------------------------------------------------
# 6b. POST /api/transfers/{id}/resume  (hanya setelah jedanya habis)
# --------------------------------------------------------------------------
@app.post("/api/transfers/{id}/resume", response_model=ResumeResponse)
def resume_transfer(id: str, user: User = Depends(require_customer), db: Session = Depends(get_db)):
    account, _protection = _sender(db, user)
    txn = db.query(Transaction).filter_by(id=id, sender_account_id=account.id).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan.")
    try:
        resume_held_transaction(db, transaction=txn, sender_account=account)
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.refresh(txn)
    return ResumeResponse(transaction=_txn_out(db, txn), account_balance=account.balance)


# --------------------------------------------------------------------------
# 7. POST /api/transfers/{id}/request-review
# --------------------------------------------------------------------------
@app.post("/api/transfers/{id}/request-review", response_model=RequestReviewResponse)
def request_review(id: str, body: RequestReviewRequest | None = None, user: User = Depends(require_customer), db: Session = Depends(get_db)):
    account, _protection = _sender(db, user)
    txn = db.query(Transaction).filter_by(id=id, sender_account_id=account.id).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan.")
    try:
        review = request_transaction_review(
            db, transaction=txn, sender_account=account, reason=body.reason if body else None
        )
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.refresh(txn)
    db.refresh(review)
    return RequestReviewResponse(transaction=_txn_out(db, txn), review=_review_out(db, review))


# --------------------------------------------------------------------------
# 8. GET /api/agent/synthetic-sources
# --------------------------------------------------------------------------
@app.get("/api/agent/synthetic-sources", response_model=SyntheticSourcesResponse)
def synthetic_sources(_user: User = Depends(current_user)):
    return SyntheticSourcesResponse(
        sources=[SyntheticSourceOut(**s) for s in SYNTHETIC_SOURCES],
        targets=[TargetOut(**t) for t in TARGETS],
        demo_accounts=[DemoAccountCardOut(**a) for a in DEMO_ACCOUNTS],
    )


# --------------------------------------------------------------------------
# 9. POST /api/agent/evaluate
# --------------------------------------------------------------------------
@app.post("/api/agent/evaluate", response_model=AgentEvaluateResponse)
def agent_evaluate(body: dict, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    account_number = body.get("account_number")
    doc_id = body.get("doc_id")
    if not account_number and not doc_id:
        raise HTTPException(status_code=400, detail="account_number atau doc_id wajib diisi.")
    if doc_id and doc_id not in SYNTHETIC_BY_DOC_ID:
        raise HTTPException(status_code=404, detail="Halaman tidak ditemukan.")
    try:
        result = run_agent_evaluate(db, account_number=account_number, doc_id=doc_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _agent_out(db, result)


# --------------------------------------------------------------------------
# 10. GET /api/evidence
# --------------------------------------------------------------------------
@app.get("/api/evidence", response_model=EvidenceListResponse)
def list_evidence(status: str | None = Query(default=None), account_number: str | None = Query(default=None), user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = db.query(EvidenceRecord)
    if user.role == "END_USER":
        # Pengguna hanya boleh melihat bukti yang menyangkut transfernya sendiri.
        account, _protection = _sender(db, user)
        own = db.query(Transaction.matched_evidence_id).filter(
            Transaction.sender_account_id == account.id, Transaction.matched_evidence_id.is_not(None)
        )
        q = q.filter(EvidenceRecord.id.in_(own))
    if status:
        q = q.filter_by(status=status)
    if account_number:
        q = q.filter_by(account_number=account_number)
    items = q.order_by(EvidenceRecord.created_at.desc()).all()
    return EvidenceListResponse(items=[_evidence_out(e) for e in items])


# --------------------------------------------------------------------------
# 11. PATCH /api/evidence/{id}  (admin)
# --------------------------------------------------------------------------
@app.patch("/api/evidence/{id}", response_model=EvidencePatchResponse)
def patch_evidence(id: str, body: EvidencePatchRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    item = db.query(EvidenceRecord).filter_by(id=id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Evidence tidak ditemukan.")
    if body.status is not None:
        item.status = body.status.value
    if body.extracted_summary is not None:
        item.extracted_summary = body.extracted_summary
    if body.expires_at is not None:
        item.expires_at = to_utc(body.expires_at)
    item.updated_at = utcnow()
    write_audit(
        db,
        actor_type="REVIEWER",
        actor_id=admin.id,
        action="EVIDENCE_UPDATED",
        entity_type="evidence_record",
        entity_id=item.id,
        account_number=item.account_number,
        details={"reason": body.reason, "status": body.status.value if body.status else None},
    )
    db.commit()
    db.refresh(item)
    return EvidencePatchResponse(item=_evidence_out(item))


# --------------------------------------------------------------------------
# 12. DELETE /api/evidence/{id}  (admin)
# --------------------------------------------------------------------------
@app.delete("/api/evidence/{id}", response_model=EvidenceDeleteResponse)
def delete_evidence(id: str, reason: str | None = Query(default=None), admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    item = db.query(EvidenceRecord).filter_by(id=id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Evidence tidak ditemukan.")
    account_number = item.account_number
    write_audit(
        db,
        actor_type="REVIEWER",
        actor_id=admin.id,
        action="EVIDENCE_DELETED",
        entity_type="evidence_record",
        entity_id=item.id,
        account_number=account_number,
        details={"reason": reason},
    )
    db.delete(item)
    db.commit()
    return EvidenceDeleteResponse(ok=True, deleted_id=id)


# --------------------------------------------------------------------------
# 13. GET /api/reviews
# --------------------------------------------------------------------------
@app.get("/api/reviews", response_model=ReviewListResponse)
def list_reviews(status: str | None = Query(default=None), _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    q = db.query(ReviewQueue)
    if status:
        q = q.filter_by(status=status)
    items = q.order_by(ReviewQueue.created_at.desc()).all()
    return ReviewListResponse(items=[_review_out(db, r) for r in items])


# --------------------------------------------------------------------------
# 14. POST /api/reviews/{id}/resolve  (admin)
# --------------------------------------------------------------------------
@app.post("/api/reviews/{id}/resolve", response_model=ReviewResolveResponse)
def resolve_review(id: str, body: ReviewResolveRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    review = db.query(ReviewQueue).filter_by(id=id).first()
    if review is None:
        raise HTTPException(status_code=404, detail="Review tidak ditemukan.")
    if review.status != "OPEN":
        raise HTTPException(status_code=400, detail="Permintaan ini sudah diputuskan. Muat ulang antreannya.")
    now = utcnow()
    evidence = None
    if review.evidence_id:
        evidence = db.query(EvidenceRecord).filter_by(id=review.evidence_id).first()

    action = body.action.value
    agent_recheck = None
    disputed = None
    try:
        if action == "APPROVE_STRONG":
            review.status = "APPROVED"
            if evidence is None and review.account_number:
                evidence = EvidenceRecord(
                    account_number=review.account_number,
                    bank_name=BANK if destination_type(review.account_number) == "BANK_ACCOUNT" else QRIS,
                    status="STRONG_EVIDENCE",
                    extracted_summary=body.reviewer_notes,
                    authorization_status="AUTHORIZED_SYNTHETIC",
                )
                db.add(evidence)
                db.flush()
                review.evidence_id = evidence.id
            if evidence is not None:
                evidence.status = "STRONG_EVIDENCE"
                evidence.extracted_summary = body.reviewer_notes or evidence.extracted_summary
                evidence.expires_at = now + timedelta(days=int(body.expires_days or 30))
                evidence.updated_at = now
            disputed = return_disputed_transaction(db, review=review, evidence_is_strong=True)
        elif action == "REJECT":
            review.status = "REJECTED"
            if evidence is not None:
                evidence.status = "REJECTED"
                evidence.updated_at = now
            disputed = return_disputed_transaction(db, review=review, evidence_is_strong=False)
        elif action == "REQUEST_RECHECK":
            review.status = "RECHECK_REQUESTED"
            review.reviewer_notes = body.reviewer_notes
            review.resolved_at = now
            review.updated_at = now
            # Belum ditulis ke basis data (tanpa flush). Kalau ditulis sekarang, SQLite terkunci
            # selama Gemini bekerja, dan transfer pengguna ikut macet.
            db.add(
                AuditLog(
                    actor_type="REVIEWER",
                    actor_id=admin.id,
                    action="REVIEW_RECHECK_REQUESTED",
                    entity_type="review_queue",
                    entity_id=review.id,
                    account_number=review.account_number,
                    details=json.dumps({"reviewer_notes": body.reviewer_notes}, ensure_ascii=False),
                    created_at=now,
                )
            )
            # Peninjau yang meminta, jadi hasilnya selalu dikirim balik walau tanpa bukti baru.
            is_dispute = review.reason_type == "USER_DISPUTE"
            recheck_result = run_agent_evaluate(
                db,
                account_number=review.account_number,
                requested_by_reviewer=True,
                review_id=review.id if is_dispute else None,
            )
            if is_dispute or not recheck_result["review_id"]:
                # Jangan sampai item ini hilang dari antrean: agen tidak punya usulan baru,
                # atau masih ada transfer pengguna yang menunggu keputusan manusia.
                review.status = "OPEN"
                review.resolved_at = None
                review.reviewer_notes = f"{body.reviewer_notes} (Cek ulang AI: {recheck_result['summary']})"
            db.flush()
            agent_recheck = _agent_out(db, recheck_result)

        if action != "REQUEST_RECHECK":
            review.reviewer_notes = body.reviewer_notes
            review.resolved_at = now
            review.updated_at = now
        write_audit(
            db,
            actor_type="REVIEWER",
            actor_id=admin.id,
            action="REVIEW_RESOLVED",
            entity_type="review_queue",
            entity_id=review.id,
            account_number=review.account_number,
            details={
                "action": action,
                "reviewer_notes": body.reviewer_notes,
                "expires_days": body.expires_days,
                **({"transaction_id": disputed.id, "transaction_status": disputed.status} if disputed else {}),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(review)
    if evidence is not None:
        db.refresh(evidence)
    return ReviewResolveResponse(
        review=_review_out(db, review),
        evidence_record=_evidence_out(evidence),
        agent_recheck=agent_recheck,
    )


# --------------------------------------------------------------------------
# 15. GET /api/audit-logs
# --------------------------------------------------------------------------
@app.get("/api/audit-logs", response_model=AuditLogListResponse)
def list_audit_logs(
    actor_type: str | None = Query(default=None),
    action: str | None = Query(default=None),
    account_number: str | None = Query(default=None),
    limit: int = Query(default=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if actor_type:
        q = q.filter_by(actor_type=actor_type)
    if action:
        q = q.filter_by(action=action)
    if account_number:
        q = q.filter_by(account_number=account_number)
    items = q.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return AuditLogListResponse(items=[_audit_out(a) for a in items])
