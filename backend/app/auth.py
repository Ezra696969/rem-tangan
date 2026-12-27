"""Masuk, keluar, dan pengecekan peran. Peran selalu dibaca dari basis data, bukan dari kiriman browser."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.db import User, UserCredential, UserSession, get_db, to_utc, utcnow

SESSION_HOURS = 12
ADMIN_ROLES = ("REVIEWER", "ADMIN")


def hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()
    return f"{salt}${digest}"


# Dipakai saat emailnya tidak dikenal, supaya lama jawabannya sama dengan email yang terdaftar.
_DUMMY_HASH = hash_password(secrets.token_hex(8))


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def log_in(db: Session, email: str, password: str) -> tuple[str, User] | None:
    """Kembalikan (token, pengguna), atau None kalau email atau kata sandinya salah."""
    user = db.query(User).filter_by(email=email.strip().lower()).first()
    credential = db.query(UserCredential).filter_by(user_id=user.id).first() if user else None
    stored = credential.password_hash if credential else _DUMMY_HASH
    matches = hmac.compare_digest(hash_password(password, stored.split("$")[0]), stored)
    if user is None or credential is None or not matches:
        return None
    now = utcnow()
    db.query(UserSession).filter(UserSession.expires_at <= now).delete(synchronize_session=False)
    token = secrets.token_urlsafe(32)
    db.add(UserSession(token_hash=_token_hash(token), user_id=user.id, expires_at=now + timedelta(hours=SESSION_HOURS)))
    return token, user


def bearer_token(authorization: str | None = Header(default=None)) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=401, detail="Masuk dulu untuk melanjutkan.")
    return token


def log_out(db: Session, token: str) -> None:
    db.query(UserSession).filter_by(token_hash=_token_hash(token)).delete(synchronize_session=False)


def current_user(token: str = Depends(bearer_token), db: Session = Depends(get_db)) -> User:
    session = db.query(UserSession).filter_by(token_hash=_token_hash(token)).first()
    user = None
    if session is not None and to_utc(session.expires_at) > utcnow():
        user = db.query(User).filter_by(id=session.user_id).first()
    if user is None:
        raise HTTPException(status_code=401, detail="Sesimu sudah habis. Masuk lagi.")
    return user


def require_customer(user: User = Depends(current_user)) -> User:
    if user.role != "END_USER":
        raise HTTPException(status_code=403, detail="Bagian ini hanya untuk pengguna.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Bagian ini hanya untuk admin.")
    return user
