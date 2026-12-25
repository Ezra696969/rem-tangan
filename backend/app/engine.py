"""Transaction Protection Engine (REM TANGAN).

100% synchronous, deterministic, ZERO LLM calls. Runs inside a single
database transaction (the caller commits / rolls back).

Decision table (matched on the target account's evidence record):
  - No evidence / protection disabled        -> NORMAL            -> COMPLETED
  - STRONG_EVIDENCE and expires_at > now     -> BUKTI_KUAT        -> HELD
  - EXPIRED, or STRONG_EVIDENCE expired      -> EXPIRED_IGNORED   -> COMPLETED
  - UNCERTAIN / REJECTED evidence            -> BELUM_PASTI       -> COMPLETED

Guardrail: amount, time-of-day and transfer frequency NEVER trigger a
hold on their own — only strong, unexpired evidence about the *target*
account can hold a transaction.
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import update

from app.db import (
    Account,
    EvidenceRecord,
    ProtectionSetting,
    ReviewQueue,
    Transaction,
    to_utc,
    utcnow,
    write_audit,
)

NORMAL_DISCLAIMER = "Status normal bukan jaminan keamanan absolut."


class InsufficientFundsError(ValueError):
    pass


def _ensure_open_review(db, *, evidence_id, transaction_id, account_number, reason_type):
    """Return an existing OPEN review for this evidence/account, or create one."""
    q = db.query(ReviewQueue).filter(
        ReviewQueue.status == "OPEN",
        ReviewQueue.account_number == account_number,
        ReviewQueue.reason_type == reason_type,
    )
    if evidence_id is not None:
        q = q.filter(ReviewQueue.evidence_id == evidence_id)
    existing = q.first()
    if existing is not None:
        return existing
    review = ReviewQueue(
        evidence_id=evidence_id,
        transaction_id=transaction_id,
        account_number=account_number,
        reason_type=reason_type,
        status="OPEN",
    )
    db.add(review)
    db.flush()
    return review


def _find_idempotent(db, idempotency_key: str | None):
    if not idempotency_key:
        return None
    return db.query(Transaction).filter_by(idempotency_key=idempotency_key).first()


def process_transfer(
    db,
    *,
    sender_account: Account,
    protection: ProtectionSetting | None,
    target_bank_name: str,
    target_account_number: str,
    amount: int,
    note: str | None = None,
    idempotency_key: str | None = None,
) -> dict:
    """Execute one transfer synchronously and deterministically.

    Returns dict with keys: transaction, account_balance, message,
    disclaimer, matched_evidence, replayed (bool).
    Caller is responsible for commit()/rollback().
    """
    now = utcnow()

    # --- Idempotency check (double-click safe) ---------------------------
    replay = _find_idempotent(db, idempotency_key)
    if replay is not None:
        matched = None
        if replay.matched_evidence_id:
            matched = db.query(EvidenceRecord).filter_by(id=replay.matched_evidence_id).first()
        return {
            "transaction": replay,
            "account_balance": sender_account.balance,
            "message": "Transaksi duplikat terdeteksi (idempotency-key sama); mengembalikan transaksi yang sama tanpa memindahkan saldo lagi.",
            "disclaimer": NORMAL_DISCLAIMER if replay.engine_decision == "NORMAL" else None,
            "matched_evidence": matched,
            "replayed": True,
        }

    evidence = (
        db.query(EvidenceRecord)
        .filter_by(account_number=target_account_number)
        .order_by(EvidenceRecord.created_at.desc())
        .first()
    )
    protection_enabled = bool(protection and protection.is_enabled)
    evidence_enabled = bool(evidence and evidence.is_enabled)

    # Default: NORMAL
    decision = "NORMAL"
    status = "COMPLETED"
    hold_until = None
    matched = evidence if evidence_enabled else None
    message = "Transfer selesai."
    disclaimer: str | None = NORMAL_DISCLAIMER
    decrement = True

    if not protection_enabled or evidence is None or not evidence_enabled:
        decision = "NORMAL"
        status = "COMPLETED"
        matched = None
        message = "Transfer selesai. Status normal bukan jaminan keamanan absolut."
        disclaimer = NORMAL_DISCLAIMER
        decrement = True
    elif evidence.status == "STRONG_EVIDENCE" and to_utc(evidence.expires_at) is not None and to_utc(evidence.expires_at) > now:  # type: ignore[operator]
        decision = "BUKTI_KUAT"
        status = "HELD"
        delay = int(protection.delay_seconds) if protection else 15
        hold_until = now + timedelta(seconds=delay)
        message = (
            "Transaksi ditahan sementara karena ditemukan bukti kuat untuk rekening "
            "tujuan. Saldo belum berubah; batalkan atau tunggu peninjauan."
        )
        disclaimer = None
        decrement = False
    elif evidence.status == "EXPIRED" or (
        evidence.status == "STRONG_EVIDENCE"
        and (to_utc(evidence.expires_at) is None or to_utc(evidence.expires_at) <= now)
    ):
        decision = "EXPIRED_IGNORED"
        status = "COMPLETED"
        message = (
            "Bukti untuk rekening tujuan sudah kedaluwarsa sehingga diabaikan. "
            "Transfer selesai; disarankan memeriksa ulang bukti (recheck)."
        )
        disclaimer = None
        decrement = True
    else:  # UNCERTAIN / REJECTED
        decision = "BELUM_PASTI"
        status = "COMPLETED"
        message = (
            "Bukti untuk rekening tujuan belum pasti. Transfer tetap diselesaikan "
            "tanpa penahanan dan dicatat untuk peninjauan."
        )
        disclaimer = None
        decrement = True

    if decrement and amount > sender_account.balance:
        raise InsufficientFundsError("Saldo tidak mencukupi untuk transfer ini.")

    # --- Atomic balance decrement (only when completing) ------------------
    if decrement:
        result = db.execute(
            update(Account)
            .where(Account.id == sender_account.id, Account.balance >= amount)
            .values(balance=Account.balance - amount, updated_at=now)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:  # pragma: no cover - guarded by check above
            raise InsufficientFundsError("Saldo tidak mencukupi untuk transfer ini.")
        db.refresh(sender_account)

    txn = Transaction(
        sender_account_id=sender_account.id,
        target_account_number=target_account_number,
        target_bank_name=target_bank_name,
        amount=amount,
        note=note,
        engine_decision=decision,
        matched_evidence_id=matched.id if matched else None,
        status=status,
        hold_until=hold_until,
        idempotency_key=idempotency_key,
    )
    db.add(txn)
    db.flush()

    # --- Side effects per decision ---------------------------------------
    if decision == "BELUM_PASTI":
        reason = "INCOMPLETE" if (evidence and evidence.status == "UNCERTAIN") else "EXPIRED"
        # Use INCOMPLETE for UNCERTAIN evidence (most common demo path).
        if evidence is not None and evidence.status != "UNCERTAIN":
            reason = "EXPIRED"
        _ensure_open_review(
            db,
            evidence_id=evidence.id if evidence else None,
            transaction_id=txn.id,
            account_number=target_account_number,
            reason_type=reason if evidence is not None and evidence.status == "UNCERTAIN" else "INCOMPLETE",
        )
    elif decision == "EXPIRED_IGNORED":
        _ensure_open_review(
            db,
            evidence_id=evidence.id if evidence else None,
            transaction_id=txn.id,
            account_number=target_account_number,
            reason_type="EXPIRED",
        )
        write_audit(
            db,
            actor_type="ENGINE",
            action="EXPIRED_EVIDENCE_IGNORED_SUGGEST_RECHECK",
            actor_id=sender_account.user_id,
            entity_type="transaction",
            entity_id=txn.id,
            account_number=target_account_number,
            details={
                "engine_decision": decision,
                "matched_evidence_id": evidence.id if evidence else None,
                "suggestion": "Silakan periksa ulang (recheck) bukti rekening tujuan yang telah kedaluwarsa.",
            },
        )

    write_audit(
        db,
        actor_type="ENGINE",
        action="TRANSFER_PROCESSED",
        actor_id=sender_account.user_id,
        entity_type="transaction",
        entity_id=txn.id,
        account_number=target_account_number,
        details={
            "engine_decision": decision,
            "status": status,
            "amount": amount,
            "matched_evidence_id": matched.id if matched else None,
            "hold_until": hold_until.isoformat() if hold_until else None,
        },
    )

    return {
        "transaction": txn,
        "account_balance": sender_account.balance,
        "message": message,
        "disclaimer": disclaimer,
        "matched_evidence": matched,
        "replayed": False,
    }


def cancel_held_transaction(db, *, transaction: Transaction, sender_account: Account) -> Transaction:
    """HELD/UNDER_REVIEW -> CANCELLED. Balance is strictly unchanged."""
    if transaction.status not in ("HELD", "UNDER_REVIEW"):
        raise ValueError("Hanya transaksi HELD atau UNDER_REVIEW yang dapat dibatalkan.")
    transaction.status = "CANCELLED"
    transaction.updated_at = utcnow()
    db.flush()
    write_audit(
        db,
        actor_type="USER",
        actor_id=sender_account.user_id,
        action="TRANSACTION_CANCELLED",
        entity_type="transaction",
        entity_id=transaction.id,
        account_number=transaction.target_account_number,
        details={"amount": transaction.amount, "balance_unchanged": sender_account.balance},
    )
    return transaction


def request_transaction_review(db, *, transaction: Transaction, sender_account: Account, reason: str | None = None) -> ReviewQueue:
    """Create USER_DISPUTE review and move transaction to UNDER_REVIEW. Balance unchanged."""
    if transaction.status == "CANCELLED":
        raise ValueError("Transaksi yang sudah dibatalkan tidak dapat diminta peninjauan.")
    review = ReviewQueue(
        evidence_id=transaction.matched_evidence_id,
        transaction_id=transaction.id,
        account_number=transaction.target_account_number,
        reason_type="USER_DISPUTE",
        status="OPEN",
        reviewer_notes=reason,
    )
    db.add(review)
    db.flush()
    transaction.status = "UNDER_REVIEW"
    transaction.updated_at = utcnow()
    db.flush()
    write_audit(
        db,
        actor_type="USER",
        actor_id=sender_account.user_id,
        action="TRANSACTION_REVIEW_REQUESTED",
        entity_type="transaction",
        entity_id=transaction.id,
        account_number=transaction.target_account_number,
        details={"reason": reason, "review_id": review.id},
    )
    return review
