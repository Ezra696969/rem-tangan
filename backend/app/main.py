"""FastAPI application for REM TANGAN — all 15 contract endpoints."""
from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app import config
from app.agent import run_agent_evaluate
from app.db import (
    DEMO_ACCOUNT_ID,
    DEMO_USER_ID,
    Account,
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
from app.engine import (
    InsufficientFundsError,
    cancel_held_transaction,
    process_transfer,
    request_transaction_review,
)
from app.schemas import (
    AccountOut,
    AgentEvaluateResponse,
    AuditLogListResponse,
    AuditLogOut,
    CancelResponse,
    CapabilitiesOut,
    DemoAccountCardOut,
    EvidenceDeleteResponse,
    EvidenceListResponse,
    EvidencePatchRequest,
    EvidencePatchResponse,
    EvidenceRecordOut,
    HealthResponse,
    MeAccountResponse,
    ProtectionOut,
    ProtectionUpdateRequest,
    RequestReviewRequest,
    RequestReviewResponse,
    ResetBalanceResponse,
    ReviewItemOut,
    ReviewListResponse,
    ReviewResolveRequest,
    ReviewResolveResponse,
    Role,
    SyntheticSourceOut,
    SyntheticSourcesResponse,
    ToolCallOut,
    TransactionOut,
    TransferCreateRequest,
    TransferResponse,
    UserOut,
)
from app.synthetic_data import DEMO_ACCOUNTS, SYNTHETIC_SOURCES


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
def _demo_sender(db: Session):
    user = db.query(User).filter_by(id=DEMO_USER_ID).first()
    account = db.query(Account).filter_by(id=DEMO_ACCOUNT_ID).first()
    protection = (
        db.query(ProtectionSetting).filter_by(user_id=DEMO_USER_ID).first() if user else None
    )
    if user is None or account is None:
        init_db_and_seed()
        db.expire_all()
        user = db.query(User).filter_by(id=DEMO_USER_ID).first()
        account = db.query(Account).filter_by(id=DEMO_ACCOUNT_ID).first()
        protection = db.query(ProtectionSetting).filter_by(user_id=DEMO_USER_ID).first()
    return user, account, protection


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


def _txn_out(t: Transaction) -> TransactionOut:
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
        expires_at=to_utc(e.expires_at),
        is_enabled=e.is_enabled,
        created_at=to_utc(e.created_at),
        updated_at=to_utc(e.updated_at),
    )


def _review_out(db: Session, r: ReviewQueue) -> ReviewItemOut:
    evidence = None
    if r.evidence_id:
        evidence = db.query(EvidenceRecord).filter_by(id=r.evidence_id).first()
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
        details=parse_details(a.details),
        created_at=to_utc(a.created_at),
    )


def _capabilities() -> CapabilitiesOut:
    return CapabilitiesOut(
        db_backend=config.db_backend(), ai_mode=config.ai_mode(), model=config.GEMINI_MODEL
    )


def require_reviewer(x_demo_role: str | None = Header(default=None, alias="X-Demo-Role")) -> str:
    role = (x_demo_role or "END_USER").upper()
    if role not in (Role.REVIEWER.value, Role.ADMIN.value):
        raise HTTPException(status_code=403, detail="Endpoint ini memerlukan peran REVIEWER atau ADMIN.")
    return role


# --------------------------------------------------------------------------
# 1. GET /api/health
# --------------------------------------------------------------------------
@app.get("/api/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        status="ok", db_backend=config.db_backend(), ai_mode=config.ai_mode(), model=config.GEMINI_MODEL
    )


# --------------------------------------------------------------------------
# 2. GET /api/me/account
# --------------------------------------------------------------------------
@app.get("/api/me/account", response_model=MeAccountResponse)
def me_account(db: Session = Depends(get_db)):
    user, account, protection = _demo_sender(db)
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
        transactions=[_txn_out(t) for t in txns],
        capabilities=_capabilities(),
    )


# --------------------------------------------------------------------------
# 3. PUT /api/me/protection
# --------------------------------------------------------------------------
@app.put("/api/me/protection", response_model=ProtectionOut)
def update_protection(body: ProtectionUpdateRequest, db: Session = Depends(get_db)):
    if body.is_enabled and not body.consent_accepted:
        raise HTTPException(status_code=400, detail="consent_accepted harus true untuk mengaktifkan perlindungan.")
    _user, _account, protection = _demo_sender(db)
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
        actor_id=_user.id,
        action="PROTECTION_SETTINGS_UPDATED",
        entity_type="protection_setting",
        entity_id=protection.id,
        account_number=_account.account_number,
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
def reset_balance(reset_all: bool = Query(default=False), db: Session = Depends(get_db)):
    try:
        _user, account, _protection = _demo_sender(db)
        if reset_all:
            reset_all_demo(db)
            write_audit(
                db,
                actor_type="USER",
                actor_id=_user.id,
                action="DEMO_RESET_ALL",
                entity_type="account",
                entity_id=account.id,
                account_number=account.account_number,
                details={"reset_all": True},
            )
            message = "Demo direset penuh: saldo, bukti, antrean review, dan transaksi dikembalikan ke awal."
        else:
            account.balance = 5_000_000
            account.updated_at = utcnow()
            write_audit(
                db,
                actor_type="USER",
                actor_id=_user.id,
                action="DEMO_RESET_BALANCE",
                entity_type="account",
                entity_id=account.id,
                account_number=account.account_number,
                details={"reset_all": False},
            )
            message = "Saldo demo pengirim direset ke 5000000."
        db.commit()
        db.refresh(account)
    except Exception:
        db.rollback()
        raise
    return ResetBalanceResponse(account=_account_out(account), message=message)


# --------------------------------------------------------------------------
# 5. POST /api/transfers  (synchronous, deterministic, ZERO LLM calls)
# --------------------------------------------------------------------------
@app.post("/api/transfers", response_model=TransferResponse)
def create_transfer(
    body: TransferCreateRequest,
    idempotency_key_header: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
):
    _user, account, protection = _demo_sender(db)
    idem = body.idempotency_key or idempotency_key_header
    try:
        result = process_transfer(
            db,
            sender_account=account,
            protection=protection,
            target_bank_name=body.target_bank_name,
            target_account_number=body.target_account_number,
            amount=body.amount,
            note=body.note,
            idempotency_key=idem,
        )
        db.commit()
    except InsufficientFundsError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        db.rollback()
        raise
    txn = result["transaction"]
    db.refresh(txn)
    return TransferResponse(
        transaction=_txn_out(txn),
        account_balance=account.balance,
        message=result["message"],
        disclaimer=result["disclaimer"],
        matched_evidence=_evidence_out(result["matched_evidence"]),
    )


# --------------------------------------------------------------------------
# 6. POST /api/transfers/{id}/cancel
# --------------------------------------------------------------------------
@app.post("/api/transfers/{id}/cancel", response_model=CancelResponse)
def cancel_transfer(id: str, db: Session = Depends(get_db)):
    _user, account, _protection = _demo_sender(db)
    txn = db.query(Transaction).filter_by(id=id).first()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan.")
    try:
        cancel_held_transaction(db, transaction=txn, sender_account=account)
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.refresh(txn)
    return CancelResponse(transaction=_txn_out(txn), account_balance=account.balance)


# --------------------------------------------------------------------------
# 7. POST /api/transfers/{id}/request-review
# --------------------------------------------------------------------------
@app.post("/api/transfers/{id}/request-review", response_model=RequestReviewResponse)
def request_review(id: str, body: RequestReviewRequest | None = None, db: Session = Depends(get_db)):
    _user, account, _protection = _demo_sender(db)
    txn = db.query(Transaction).filter_by(id=id).first()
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
    return RequestReviewResponse(transaction=_txn_out(txn), review=_review_out(db, review))


# --------------------------------------------------------------------------
# 8. GET /api/agent/synthetic-sources
# --------------------------------------------------------------------------
@app.get("/api/agent/synthetic-sources", response_model=SyntheticSourcesResponse)
def synthetic_sources():
    return SyntheticSourcesResponse(
        sources=[SyntheticSourceOut(**s) for s in SYNTHETIC_SOURCES],
        demo_accounts=[DemoAccountCardOut(**a) for a in DEMO_ACCOUNTS],
    )


# --------------------------------------------------------------------------
# 9. POST /api/agent/evaluate
# --------------------------------------------------------------------------
@app.post("/api/agent/evaluate", response_model=AgentEvaluateResponse)
def agent_evaluate(body: dict, db: Session = Depends(get_db)):
    account_number = body.get("account_number")
    doc_id = body.get("doc_id")
    if not account_number and not doc_id:
        raise HTTPException(status_code=400, detail="account_number atau doc_id wajib diisi.")
    try:
        result = run_agent_evaluate(db, account_number=account_number, doc_id=doc_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    evidence_out = None
    if result.get("evidence_id"):
        evidence_out = _evidence_out(db.query(EvidenceRecord).filter_by(id=result["evidence_id"]).first())
    review_out = None
    if result.get("review_id"):
        review = db.query(ReviewQueue).filter_by(id=result["review_id"]).first()
        if review is not None:
            review_out = _review_out(db, review)
    return AgentEvaluateResponse(
        run_mode=result["run_mode"],
        model_name=result["model_name"],
        account_number=result["account_number"],
        final_status=result["final_status"],
        summary=result["summary"],
        duration_ms=result["duration_ms"],
        tool_calls=[
            ToolCallOut(step=c["step"], tool_name=c["tool_name"], input=c.get("input") or {}, output=c.get("output") or {}, duration_ms=c.get("duration_ms", 0))
            for c in result["tool_calls"]
        ],
        evidence_record=evidence_out,
        review_item=review_out,
    )


# --------------------------------------------------------------------------
# 10. GET /api/evidence
# --------------------------------------------------------------------------
@app.get("/api/evidence", response_model=EvidenceListResponse)
def list_evidence(status: str | None = Query(default=None), account_number: str | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(EvidenceRecord)
    if status:
        q = q.filter_by(status=status)
    if account_number:
        q = q.filter_by(account_number=account_number)
    items = q.order_by(EvidenceRecord.created_at.desc()).all()
    return EvidenceListResponse(items=[_evidence_out(e) for e in items])


# --------------------------------------------------------------------------
# 11. PATCH /api/evidence/{id}  (REVIEWER/ADMIN)
# --------------------------------------------------------------------------
@app.patch("/api/evidence/{id}", response_model=EvidencePatchResponse)
def patch_evidence(id: str, body: EvidencePatchRequest, role: str = Depends(require_reviewer), db: Session = Depends(get_db)):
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
# 12. DELETE /api/evidence/{id}  (REVIEWER/ADMIN)
# --------------------------------------------------------------------------
@app.delete("/api/evidence/{id}", response_model=EvidenceDeleteResponse)
def delete_evidence(id: str, reason: str | None = Query(default=None), role: str = Depends(require_reviewer), db: Session = Depends(get_db)):
    item = db.query(EvidenceRecord).filter_by(id=id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Evidence tidak ditemukan.")
    account_number = item.account_number
    write_audit(
        db,
        actor_type="REVIEWER",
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
def list_reviews(status: str | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(ReviewQueue)
    if status:
        q = q.filter_by(status=status)
    items = q.order_by(ReviewQueue.created_at.desc()).all()
    return ReviewListResponse(items=[_review_out(db, r) for r in items])


# --------------------------------------------------------------------------
# 14. POST /api/reviews/{id}/resolve  (REVIEWER/ADMIN)
# --------------------------------------------------------------------------
@app.post("/api/reviews/{id}/resolve", response_model=ReviewResolveResponse)
def resolve_review(id: str, body: ReviewResolveRequest, role: str = Depends(require_reviewer), db: Session = Depends(get_db)):
    review = db.query(ReviewQueue).filter_by(id=id).first()
    if review is None:
        raise HTTPException(status_code=404, detail="Review tidak ditemukan.")
    now = utcnow()
    evidence = None
    if review.evidence_id:
        evidence = db.query(EvidenceRecord).filter_by(id=review.evidence_id).first()

    action = body.action.value
    agent_recheck = None
    try:
        if action == "APPROVE_STRONG":
            review.status = "APPROVED"
            if evidence is None and review.account_number:
                evidence = EvidenceRecord(
                    account_number=review.account_number,
                    bank_name="Bank Nusantara Simulasi",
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
        elif action == "REJECT":
            review.status = "REJECTED"
            if evidence is not None:
                evidence.status = "REJECTED"
                evidence.updated_at = now
        elif action == "REQUEST_RECHECK":
            review.status = "RECHECK_REQUESTED"
            review.reviewer_notes = body.reviewer_notes
            review.resolved_at = now
            review.updated_at = now
            db.flush()
            write_audit(
                db,
                actor_type="REVIEWER",
                action="REVIEW_RECHECK_REQUESTED",
                entity_type="review_queue",
                entity_id=review.id,
                account_number=review.account_number,
                details={"reviewer_notes": body.reviewer_notes},
            )
            # Run the agent re-evaluation for this account.
            recheck_result = run_agent_evaluate(db, account_number=review.account_number)
            db.flush()
            ev = None
            if recheck_result.get("evidence_id"):
                ev = db.query(EvidenceRecord).filter_by(id=recheck_result["evidence_id"]).first()
            rev = None
            if recheck_result.get("review_id"):
                rev_obj = db.query(ReviewQueue).filter_by(id=recheck_result["review_id"]).first()
                out_rev = _review_out(db, rev_obj) if rev_obj else None
            else:
                out_rev = None
            agent_recheck = AgentEvaluateResponse(
                run_mode=recheck_result["run_mode"],
                model_name=recheck_result["model_name"],
                account_number=recheck_result["account_number"],
                final_status=recheck_result["final_status"],
                summary=recheck_result["summary"],
                duration_ms=recheck_result["duration_ms"],
                tool_calls=[
                    ToolCallOut(step=c["step"], tool_name=c["tool_name"], input=c.get("input") or {}, output=c.get("output") or {}, duration_ms=c.get("duration_ms", 0))
                    for c in recheck_result["tool_calls"]
                ],
                evidence_record=_evidence_out(ev),
                review_item=out_rev,
            )
            evidence = db.query(EvidenceRecord).filter_by(id=review.evidence_id).first() if review.evidence_id else ev

        if action != "REQUEST_RECHECK":
            review.reviewer_notes = body.reviewer_notes
            review.resolved_at = now
            review.updated_at = now
        write_audit(
            db,
            actor_type="REVIEWER",
            action="REVIEW_RESOLVED",
            entity_type="review_queue",
            entity_id=review.id,
            account_number=review.account_number,
            details={"action": action, "reviewer_notes": body.reviewer_notes, "expires_days": body.expires_days},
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
