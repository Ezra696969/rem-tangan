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

Setelah ditahan (HELD), uang tidak pernah terkirim sendiri. Pengguna yang memilih:
  - tetap kirim, hanya setelah jedanya habis  -> COMPLETED, saldo dipotong sekali
  - batalkan                                  -> CANCELLED
  - minta peninjauan                          -> UNDER_REVIEW, hanya bisa dibatalkan
Keputusan peninjau mengembalikan transfer itu ke HELD. Kalau buktinya ditolak,
jedanya langsung dianggap habis.
"""
from __future__ import annotations

import math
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


def _take_balance(db, account: Account, amount: int) -> None:
    """Potong saldo dalam satu perintah, hanya kalau saldonya cukup."""
    result = db.execute(
        update(Account)
        .where(Account.id == account.id, Account.balance >= amount)
        .values(balance=Account.balance - amount, updated_at=utcnow())
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise InsufficientFundsError("Saldo tidak mencukupi. Uangmu tidak berkurang.")
    db.refresh(account)


def _change_status(db, transaction: Transaction, *, allowed: tuple[str, ...], status: str, **values) -> bool:
    """Ubah status hanya kalau di basis data statusnya masih salah satu dari `allowed`.

    Dicek dan diubah dalam satu perintah, supaya dua klik atau dua layar yang
    datang bersamaan tidak bisa sama-sama berhasil.
    """
    result = db.execute(
        update(Transaction)
        .where(Transaction.id == transaction.id, Transaction.status.in_(allowed))
        .values(status=status, updated_at=utcnow(), **values)
        .execution_options(synchronize_session=False)
    )
    db.refresh(transaction)
    return result.rowcount == 1


def _ensure_open_review(db, *, evidence_id, transaction_id, account_number, reason_type):
    """Return an existing OPEN review for this evidence/account, or create one.

    Usulan AI yang masih menunggu ikut dipakai, supaya satu tujuan tidak muncul dobel.
    """
    q = db.query(ReviewQueue).filter(
        ReviewQueue.status == "OPEN",
        ReviewQueue.account_number == account_number,
        ReviewQueue.reason_type != "USER_DISPUTE",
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


def find_idempotent(db, idempotency_key: str | None):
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
    replay = find_idempotent(db, idempotency_key)
    if replay is not None:
        matched = None
        if replay.matched_evidence_id:
            matched = db.query(EvidenceRecord).filter_by(id=replay.matched_evidence_id).first()
        return {
            "transaction": replay,
            "account_balance": sender_account.balance,
            "message": "Transaksi ini sudah tercatat sebelumnya. Saldo tidak dipotong lagi.",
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
    message = "Uang sudah terkirim."
    disclaimer: str | None = NORMAL_DISCLAIMER
    decrement = True

    if not protection_enabled or evidence is None or not evidence_enabled:
        decision = "NORMAL"
        status = "COMPLETED"
        matched = None
        message = "Uang sudah terkirim. Tidak ada bukti soal tujuan ini, tapi itu bukan jaminan aman."
        disclaimer = NORMAL_DISCLAIMER
        decrement = True
    elif evidence.status == "STRONG_EVIDENCE" and to_utc(evidence.expires_at) is not None and to_utc(evidence.expires_at) > now:  # type: ignore[operator]
        decision = "BUKTI_KUAT"
        status = "HELD"
        delay = int(protection.delay_seconds) if protection else 15
        hold_until = now + timedelta(seconds=delay)
        message = (
            "Uang belum berpindah karena ada bukti kuat soal tujuan ini. Setelah jeda "
            "habis, kamu bisa tetap mengirim. Kamu juga bisa membatalkan atau minta peninjauan."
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
            "Uang sudah terkirim. Bukti soal tujuan ini sudah kedaluwarsa, jadi tidak "
            "dipakai dan masuk antrean untuk dicek ulang."
        )
        disclaimer = None
        decrement = True
    else:  # UNCERTAIN / REJECTED
        decision = "BELUM_PASTI"
        status = "COMPLETED"
        message = (
            "Uang sudah terkirim. Bukti soal tujuan ini belum pasti, jadi tidak ditahan "
            "dan masuk antrean peninjauan."
        )
        disclaimer = None
        decrement = True

    if decrement:
        _take_balance(db, sender_account, amount)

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
                "suggestion": "Bukti soal tujuan ini sudah kedaluwarsa. Periksa ulang.",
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


_STATUS_TEXT = {
    "COMPLETED": "sudah terkirim",
    "CANCELLED": "sudah dibatalkan",
    "UNDER_REVIEW": "sedang ditinjau",
    "HELD": "masih ditahan",
}


def _already(transaction: Transaction, action: str) -> str:
    return f"Transaksi ini {_STATUS_TEXT[transaction.status]}, jadi tidak bisa {action}."


def resume_held_transaction(db, *, transaction: Transaction, sender_account: Account) -> Transaction:
    """HELD -> COMPLETED atas permintaan pengguna, hanya setelah jedanya habis."""
    hold_until = to_utc(transaction.hold_until)
    if transaction.status == "HELD" and hold_until is not None:
        left = math.ceil((hold_until - utcnow()).total_seconds())
        if left > 0:
            raise ValueError(f"Jedanya belum habis. Tunggu {left} detik lagi.")
    # Statusnya direbut dulu, baru saldo dipotong. Klik kedua berhenti di sini.
    if not _change_status(db, transaction, allowed=("HELD",), status="COMPLETED"):
        raise ValueError(_already(transaction, "dilanjutkan"))
    _take_balance(db, sender_account, transaction.amount)
    write_audit(
        db,
        actor_type="USER",
        actor_id=sender_account.user_id,
        action="TRANSACTION_RESUMED",
        entity_type="transaction",
        entity_id=transaction.id,
        account_number=transaction.target_account_number,
        details={"amount": transaction.amount, "balance_after": sender_account.balance},
    )
    return transaction


def return_disputed_transaction(db, *, review: ReviewQueue, evidence_is_strong: bool) -> Transaction | None:
    """Kembalikan transfer yang ditinjau ke HELD sesuai keputusan peninjau.

    Bukti ditolak: jedanya dianggap habis, pengguna bisa langsung melanjutkan.
    Bukti tetap kuat: jeda semula tetap berlaku.
    Transfer yang keburu dibatalkan tidak dihidupkan lagi.
    """
    if review.reason_type != "USER_DISPUTE" or not review.transaction_id:
        return None
    transaction = db.query(Transaction).filter_by(id=review.transaction_id).first()
    if transaction is None:
        return None
    values = {} if evidence_is_strong else {"hold_until": utcnow()}
    _change_status(db, transaction, allowed=("UNDER_REVIEW",), status="HELD", **values)
    return transaction


def cancel_held_transaction(db, *, transaction: Transaction, sender_account: Account) -> Transaction:
    """HELD/UNDER_REVIEW -> CANCELLED. Balance is strictly unchanged."""
    if not _change_status(db, transaction, allowed=("HELD", "UNDER_REVIEW"), status="CANCELLED"):
        raise ValueError(_already(transaction, "dibatalkan"))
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
    """Create USER_DISPUTE review and move transaction to UNDER_REVIEW. Balance unchanged.

    Hanya untuk transfer yang sedang ditahan. Kalau transfer yang sudah terkirim
    boleh masuk sini, uangnya bisa terpotong dua kali saat dilanjutkan.
    """
    if not _change_status(db, transaction, allowed=("HELD",), status="UNDER_REVIEW"):
        raise ValueError(_already(transaction, "ditinjau"))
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
