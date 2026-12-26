"""SQLAlchemy 2.0 models, engine/session, audit helper and demo seed.

Compatible with both SQLite and PostgreSQL. All datetimes are normalized to
timezone-aware UTC on read/write so naive (SQLite) vs aware (PostgreSQL)
comparisons never crash.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app import config


def utcnow() -> datetime:
    """Timezone-aware current UTC time."""
    return datetime.now(timezone.utc)


def to_utc(value: datetime | None) -> datetime | None:
    """Normalize a possibly-naive datetime to aware UTC."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


# --------------------------------------------------------------------------
# Engine / session
# --------------------------------------------------------------------------
_connect_args: dict[str, Any] = {}
if config.DATABASE_URL.startswith("sqlite"):
    _connect_args = {"check_same_thread": False}

engine = create_engine(config.DATABASE_URL, connect_args=_connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def _id() -> str:
    return str(uuid.uuid4())


# --------------------------------------------------------------------------
# Models (8 tables)
# --------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=_id)
    name = Column(String(255), nullable=False)
    email = Column(String(255), nullable=False, unique=True, index=True)
    role = Column(String(32), nullable=False, default="END_USER")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class Account(Base):
    __tablename__ = "accounts"

    id = Column(String(36), primary_key=True, default=_id)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    bank_name = Column(String(255), nullable=False)
    account_number = Column(String(64), nullable=False, unique=True, index=True)
    balance = Column(Integer, nullable=False, default=0)
    currency = Column(String(8), nullable=False, default="IDR")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class ProtectionSetting(Base):
    __tablename__ = "protection_settings"

    id = Column(String(36), primary_key=True, default=_id)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, unique=True, index=True)
    is_enabled = Column(Boolean, nullable=False, default=True)
    delay_seconds = Column(Integer, nullable=False, default=15)
    consent_accepted = Column(Boolean, nullable=False, default=False)
    consent_accepted_at = Column(DateTime(timezone=True), nullable=True)
    review_policy_version = Column(String(32), nullable=False, default="v1.0")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id = Column(String(36), primary_key=True, default=_id)
    account_number = Column(String(64), nullable=False, index=True)
    bank_name = Column(String(255), nullable=True)
    status = Column(String(64), nullable=False, index=True)
    extracted_summary = Column(Text, nullable=True)
    raw_text = Column(Text, nullable=True)
    source_doc_id = Column(String(128), nullable=True)
    source_name = Column(String(512), nullable=True)
    authorization_status = Column(String(64), nullable=True, default="AUTHORIZED_SYNTHETIC")
    expires_at = Column(DateTime(timezone=True), nullable=True)
    is_enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class ReviewQueue(Base):
    __tablename__ = "review_queue"

    id = Column(String(36), primary_key=True, default=_id)
    evidence_id = Column(String(36), ForeignKey("evidence_records.id", ondelete="SET NULL"), nullable=True, index=True)
    transaction_id = Column(String(36), ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True, index=True)
    account_number = Column(String(64), nullable=True, index=True)
    reason_type = Column(String(64), nullable=False)
    status = Column(String(64), nullable=False, default="OPEN", index=True)
    reviewer_notes = Column(Text, nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class AgentProposal(Base):
    """Usulan AI untuk peninjau. Hanya ditambah, tidak pernah diubah."""

    __tablename__ = "agent_proposals"

    id = Column(String(36), primary_key=True, default=_id)
    destination = Column(String(64), nullable=False, index=True)
    destination_type = Column(String(32), nullable=False)
    holder_name = Column(String(255), nullable=True)
    verdict = Column(String(32), nullable=False)
    reasoning = Column(Text, nullable=False)
    citations = Column(Text, nullable=False, default="[]")  # JSON: [{doc_id, quote}]
    downgrade_reason = Column(Text, nullable=True)
    run_mode = Column(String(32), nullable=False)
    evidence_id = Column(String(36), ForeignKey("evidence_records.id", ondelete="SET NULL"), nullable=True)
    review_id = Column(String(36), ForeignKey("review_queue.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(String(36), primary_key=True, default=_id)
    sender_account_id = Column(String(36), ForeignKey("accounts.id"), nullable=False, index=True)
    target_account_number = Column(String(64), nullable=False, index=True)
    target_bank_name = Column(String(255), nullable=False)
    amount = Column(Integer, nullable=False)
    note = Column(Text, nullable=True)
    engine_decision = Column(String(64), nullable=False)
    matched_evidence_id = Column(String(36), ForeignKey("evidence_records.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(64), nullable=False, index=True)
    hold_until = Column(DateTime(timezone=True), nullable=True)
    idempotency_key = Column(String(255), nullable=True, unique=True, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=_id)
    actor_type = Column(String(32), nullable=False, index=True)
    actor_id = Column(String(36), nullable=True)
    action = Column(String(255), nullable=False, index=True)
    entity_type = Column(String(128), nullable=True)
    entity_id = Column(String(36), nullable=True)
    account_number = Column(String(64), nullable=True, index=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# Fix FK ordering issue: ReviewQueue references transactions table created later.
# SQLAlchemy resolves FK by name at DDL time; with create_all ordering follows
# dependency sorting, so this is fine on both SQLite and PostgreSQL.


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def write_audit(
    db,
    actor_type: str,
    action: str,
    actor_id: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    account_number: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    log = AuditLog(
        actor_type=actor_type,
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        account_number=account_number,
        details=json.dumps(details, ensure_ascii=False, default=str) if details is not None else None,
    )
    db.add(log)
    db.flush()
    return log


def parse_details(raw: str | None) -> Any:
    if raw is None:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return raw


DEMO_USER_ID = "user-budi-001"
DEMO_ACCOUNT_ID = "acct-sender-001"
DEMO_PROTECTION_ID = "prot-budi-001"
SENDER_ACCOUNT_NUMBER = "1001-9900-01"
SENDER_BALANCE = 5_000_000


def _seed_evidence_and_reviews(db, now: datetime) -> None:
    """Idempotently create the 3 demo evidence records + their OPEN reviews."""
    from app.synthetic_data import DEMO_EVIDENCE_SEED, SYNTHETIC_BY_DOC_ID

    for spec in DEMO_EVIDENCE_SEED:
        existing = db.query(EvidenceRecord).filter_by(account_number=spec["account_number"]).first()
        page = SYNTHETIC_BY_DOC_ID[spec["source_doc_id"]]
        is_new = existing is None
        if existing is None:
            existing = EvidenceRecord(
                id=spec["id"],
                account_number=spec["account_number"],
                bank_name=spec.get("bank_name"),
                status=spec["status"],
                extracted_summary=spec.get("extracted_summary"),
                raw_text=page["raw_text"],
                source_doc_id=spec.get("source_doc_id"),
                source_name=page["source_name"],
                authorization_status="AUTHORIZED_SYNTHETIC",
                expires_at=spec.get("expires_at")(),
                is_enabled=True,
            )
            db.add(existing)
            db.flush()
        review_id = None
        if spec.get("review_reason_type"):
            review_id = f"review-{spec['account_number']}"
            exists = db.query(ReviewQueue).filter_by(id=review_id).first()
            if exists is None:
                db.add(
                    ReviewQueue(
                        id=review_id,
                        evidence_id=existing.id,
                        transaction_id=None,
                        account_number=spec["account_number"],
                        reason_type=spec["review_reason_type"],
                        status="OPEN",
                    )
                )
                db.flush()
        if is_new:
            proposal = spec["proposal"]
            db.add(
                AgentProposal(
                    destination=spec["account_number"],
                    destination_type="BANK_ACCOUNT",
                    holder_name=proposal["holder_name"],
                    verdict=proposal["verdict"],
                    reasoning=spec["extracted_summary"],
                    citations=json.dumps(proposal["citations"], ensure_ascii=False),
                    run_mode="seed",
                    evidence_id=existing.id,
                    review_id=review_id,
                )
            )


def init_db_and_seed() -> None:
    """Create all tables (idempotent) and seed the fictional demo user/sender.

    Safe to call repeatedly: existing demo rows are never duplicated and the
    sender balance is only set on first creation.
    """
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        now = utcnow()
        user = db.query(User).filter_by(id=DEMO_USER_ID).first()
        if user is None:
            user = User(
                id=DEMO_USER_ID,
                name="Budi Santoso",
                email="budi.santoso@example.test",
                role="END_USER",
            )
            db.add(user)
            db.flush()

        account = db.query(Account).filter_by(id=DEMO_ACCOUNT_ID).first()
        if account is None:
            account = Account(
                id=DEMO_ACCOUNT_ID,
                user_id=user.id,
                bank_name="Bank Nusantara Simulasi",
                account_number=SENDER_ACCOUNT_NUMBER,
                balance=SENDER_BALANCE,
                currency="IDR",
            )
            db.add(account)
            db.flush()

        protection = db.query(ProtectionSetting).filter_by(user_id=user.id).first()
        if protection is None:
            protection = ProtectionSetting(
                id=DEMO_PROTECTION_ID,
                user_id=user.id,
                is_enabled=True,
                delay_seconds=15,
                consent_accepted=True,
                consent_accepted_at=now,
                review_policy_version="v1.0",
            )
            db.add(protection)
            db.flush()

        _seed_evidence_and_reviews(db, now)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def reset_all_demo(db) -> None:
    """Full demo reset: balance, protection, evidence, reviews, transactions."""
    now = utcnow()
    # Delete children first (portable, no reliance on ON DELETE CASCADE).
    db.query(AgentProposal).delete(synchronize_session=False)
    db.query(ReviewQueue).delete(synchronize_session=False)
    db.query(Transaction).delete(synchronize_session=False)
    db.query(EvidenceRecord).delete(synchronize_session=False)

    account = db.query(Account).filter_by(id=DEMO_ACCOUNT_ID).first()
    if account is not None:
        account.balance = SENDER_BALANCE
        account.updated_at = now

    protection = (
        db.query(ProtectionSetting).filter_by(user_id=DEMO_USER_ID).first()
    )
    if protection is not None:
        protection.is_enabled = True
        protection.delay_seconds = 15
        protection.consent_accepted = True
        protection.consent_accepted_at = now
        protection.review_policy_version = "v1.0"
        protection.updated_at = now

    _seed_evidence_and_reviews(db, now)
    db.flush()
