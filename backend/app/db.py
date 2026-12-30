"""SQLAlchemy 2.0 models, engine/session, audit helper and demo seed.

Compatible with both SQLite and PostgreSQL. All datetimes are normalized to
timezone-aware UTC on read/write so naive (SQLite) vs aware (PostgreSQL)
comparisons never crash.
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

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

_engine_kwargs: dict[str, Any] = {"connect_args": _connect_args, "future": True}
if not config.DATABASE_URL.startswith("sqlite"):
    _engine_kwargs["pool_pre_ping"] = True
    # Di serverless (Vercel) + Supabase PgBouncer transaction pooler, NullPool
    # mencegah koneksi menggantung antar pemanggilan fungsi.
    if os.getenv("VERCEL"):
        _engine_kwargs["poolclass"] = NullPool

engine = create_engine(config.DATABASE_URL, **_engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def _id() -> str:
    return str(uuid.uuid4())


# --------------------------------------------------------------------------
# Models (10 tables)
# --------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=_id)
    name = Column(String(255), nullable=False)
    email = Column(String(255), nullable=False, unique=True, index=True)
    role = Column(String(32), nullable=False, default="END_USER")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class UserCredential(Base):
    """Dipisah dari users, supaya basis data lama tidak perlu diubah kolomnya."""

    __tablename__ = "user_credentials"

    user_id = Column(String(36), ForeignKey("users.id"), primary_key=True)
    password_hash = Column(String(255), nullable=False)


class UserSession(Base):
    """Hanya sidik token yang disimpan. Isi tabel ini tidak bisa dipakai untuk masuk."""

    __tablename__ = "user_sessions"

    token_hash = Column(String(64), primary_key=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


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


def _seed_users(db, now: datetime) -> None:
    """Buat akun contoh yang belum ada. Saldo hanya diisi saat pertama dibuat."""
    from app.auth import hash_password
    from app.demo_users import BANK, DEMO_USERS

    for spec in DEMO_USERS:
        if db.query(User).filter_by(id=spec["id"]).first() is None:
            db.add(User(id=spec["id"], name=spec["name"], email=spec["email"], role=spec["role"]))
            db.flush()
        if db.query(UserCredential).filter_by(user_id=spec["id"]).first() is None:
            db.add(UserCredential(user_id=spec["id"], password_hash=hash_password(spec["password"])))
        account, protection = spec["account"], spec["protection"]
        if account and db.query(Account).filter_by(id=account["id"]).first() is None:
            db.add(
                Account(
                    id=account["id"],
                    user_id=spec["id"],
                    bank_name=BANK,
                    account_number=account["number"],
                    balance=account["balance"],
                    currency="IDR",
                )
            )
            db.flush()
            _seed_history(db, spec, now)
        if protection and db.query(ProtectionSetting).filter_by(user_id=spec["id"]).first() is None:
            db.add(ProtectionSetting(id=protection["id"], user_id=spec["id"], **_protection_defaults(protection, now)))
        db.flush()


def _protection_defaults(protection: dict, now: datetime) -> dict:
    enabled = protection["enabled"]
    return {
        "is_enabled": enabled,
        "delay_seconds": 15,
        "consent_accepted": enabled,
        "consent_accepted_at": now if enabled else None,
        "review_policy_version": "v1.0",
    }


def _seed_history(db, spec: dict, now: datetime) -> None:
    for h in spec["history"]:
        at = now - timedelta(days=h["days_ago"])
        db.add(
            Transaction(
                id=h["id"],
                sender_account_id=spec["account"]["id"],
                target_account_number=h["target"],
                target_bank_name=h["bank"],
                amount=h["amount"],
                note=h["note"],
                engine_decision="NORMAL",
                status="COMPLETED",
                created_at=at,
                updated_at=at,
            )
        )


def init_db_and_seed() -> None:
    """Create all tables (idempotent) and seed the fictional demo users.

    Safe to call repeatedly: existing demo rows are never duplicated and
    balances are only set on first creation.
    """
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        now = utcnow()
        _seed_users(db, now)
        _seed_evidence_and_reviews(db, now)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def reset_all_demo(db) -> None:
    """Full demo reset: balances, protection, evidence, reviews, transactions. Logins stay."""
    from app.demo_users import DEMO_USERS

    now = utcnow()
    # Delete children first (portable, no reliance on ON DELETE CASCADE).
    db.query(AgentProposal).delete(synchronize_session=False)
    db.query(ReviewQueue).delete(synchronize_session=False)
    db.query(Transaction).delete(synchronize_session=False)
    db.query(EvidenceRecord).delete(synchronize_session=False)

    for spec in DEMO_USERS:
        if spec["account"]:
            db.query(Account).filter_by(id=spec["account"]["id"]).update(
                {"balance": spec["account"]["balance"], "updated_at": now}, synchronize_session="fetch"
            )
            _seed_history(db, spec, now)
        if spec["protection"]:
            db.query(ProtectionSetting).filter_by(user_id=spec["id"]).update(
                {**_protection_defaults(spec["protection"], now), "updated_at": now}, synchronize_session="fetch"
            )

    _seed_evidence_and_reviews(db, now)
    db.flush()
