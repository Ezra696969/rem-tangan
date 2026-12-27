"""Klien tes yang sudah masuk. Aturan peran sendiri dites di test_auth.py."""
from fastapi.testclient import TestClient

from app.demo_users import DEMO_USERS

ADMIN_PATHS = ("/api/reviews", "/api/evidence", "/api/audit-logs", "/api/agent/evaluate")


def login(client, name: str) -> dict:
    """Masuk dengan akun contoh, lalu kembalikan header untuk permintaan berikutnya."""
    user = next(u for u in DEMO_USERS if u["name"].startswith(name))
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


class SignedInClient(TestClient):
    """Memakai Arif (admin) untuk jalur admin dan Budi (pengguna) untuk sisanya."""

    def __enter__(self):
        super().__enter__()
        self.budi, self.arif = login(self, "Budi"), login(self, "Arif")
        return self

    def request(self, method, url, **kwargs):
        headers = dict(kwargs.pop("headers", None) or {})
        if hasattr(self, "arif") and "Authorization" not in headers:
            headers |= self.arif if str(url).startswith(ADMIN_PATHS) else self.budi
        return super().request(method, url, headers=headers, **kwargs)
