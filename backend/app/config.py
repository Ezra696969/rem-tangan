"""Application configuration loaded from environment / .env file."""
from __future__ import annotations

import os

try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:  # pragma: no cover - dotenv is a hard dependency normally
    pass


DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./rem_tangan.db")
GEMINI_API_KEY: str | None = os.getenv("GEMINI_API_KEY") or None
GEMINI_API_KEY_FALLBACK: str | None = os.getenv("GEMINI_API_KEY_FALLBACK") or None
GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
CORS_ORIGINS: list[str] = [
    origin.strip()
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
