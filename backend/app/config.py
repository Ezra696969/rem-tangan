"""Application configuration loaded from environment / .env file."""
from __future__ import annotations

import os

try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:  # pragma: no cover - dotenv is a hard dependency normally
    pass


_raw_db_url: str = (os.getenv("DATABASE_URL") or "sqlite:///./rem_tangan.db").strip().strip('"').strip("'")
if _raw_db_url.startswith("postgres://"):
    _raw_db_url = "postgresql+psycopg2://" + _raw_db_url[len("postgres://") :]
elif _raw_db_url.startswith("postgresql://"):
    _raw_db_url = "postgresql+psycopg2://" + _raw_db_url[len("postgresql://") :]
DATABASE_URL: str = _raw_db_url
GEMINI_API_KEY: str | None = os.getenv("GEMINI_API_KEY") or None
GEMINI_API_KEY_FALLBACK: str | None = os.getenv("GEMINI_API_KEY_FALLBACK") or None
GEMINI_MODEL: str = os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite"
# Jatah gratis gemini-3.5-flash-lite: 15 permintaan per menit (dicek 26 Des 2026).
GEMINI_RPM: int = int(os.getenv("GEMINI_RPM") or 15)
CORS_ORIGINS: list[str] = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]


def effective_gemini_api_key() -> str | None:
    """Return primary Gemini key, falling back to the secondary key."""
    return GEMINI_API_KEY or GEMINI_API_KEY_FALLBACK


def ai_mode() -> str:
    return "gemini" if effective_gemini_api_key() else "local-demo"


def db_backend() -> str:
    return "postgres" if DATABASE_URL.startswith("postgres") else "sqlite"
