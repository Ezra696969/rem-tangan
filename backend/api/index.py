"""Vercel serverless entrypoint untuk REM TANGAN FastAPI backend."""
from __future__ import annotations

import sys
import threading
from pathlib import Path

# Pastikan folder backend/ berada di sys.path saat dijalankan oleh @vercel/python.
_ROOT = str(Path(__file__).resolve().parent.parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from app.db import init_db_and_seed  # noqa: E402
from app.main import app  # noqa: E402

_init_lock = threading.Lock()
_initialized = False


def _ensure_initialized() -> None:
    global _initialized
    if _initialized:
        return
    with _init_lock:
        if _initialized:
            return
        init_db_and_seed()
        _initialized = True


@app.middleware("http")
async def _vercel_lazy_init(request, call_next):
    # Menjamin tabel & akun demo sudah ada meski adapter serverless tidak memanggil lifespan.
    if request.method != "OPTIONS":
        _ensure_initialized()
    return await call_next(request)
