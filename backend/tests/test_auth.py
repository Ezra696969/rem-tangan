"""Tes masuk, keluar, dan pemisahan pengguna dengan admin."""
import os
import sys
import tempfile

os.environ["DATABASE_URL"] = os.environ.get("DATABASE_URL") or (
    f"sqlite:///{os.path.join(tempfile.mkdtemp(prefix='rem_tangan_auth_'), 'test.db')}"
)
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_API_KEY_FALLBACK"] = ""
os.environ["GEMINI_MODEL"] = ""

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.db import SessionLocal, UserCredential, UserSession, utcnow
from app.demo_users import DEMO_USERS
from app.main import app
from tests.accounts import login

ADMIN_ONLY = [
    ("GET", "/api/reviews", None),
    ("GET", "/api/audit-logs", None),
    ("POST", "/api/agent/evaluate", {"account_number": "ID-SIM-2001"}),
    ("POST", "/api/reviews/review-8801-0002/resolve", {"action": "REJECT", "reviewer_notes": "coba", "expires_days": 30}),
    ("PATCH", "/api/evidence/apa-saja", {"status": "REJECTED", "reason": "coba ubah"}),
    ("DELETE", "/api/evidence/apa-saja", None),
]
CUSTOMER_ONLY = [
    ("GET", "/api/me/account", None),
    ("PUT", "/api/me/protection", {"is_enabled": False, "delay_seconds": 15, "consent_accepted": False}),
    ("POST", "/api/transfers", {"target_bank_name": "B", "target_account_number": "8801-0001", "amount": 1000}),
    ("POST", "/api/transfers/apa-saja/cancel", None),
    ("POST", "/api/transfers/apa-saja/resume", None),
    ("POST", "/api/transfers/apa-saja/request-review", None),
    ("POST", "/api/demo/reset-balance", None),
]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def who(client):
    return {name: login(client, name) for name in ("Budi", "Rani", "Arif")}


@pytest.fixture(autouse=True)
def reset(client, who):
    assert client.post("/api/demo/reset-balance?reset_all=true", headers=who["Arif"]).status_code == 200


def _pay(client, headers, target="8801-0003", amount=100_000):
    body = {"target_bank_name": "Bank Nusantara Simulasi", "target_account_number": target, "amount": amount}
    r = client.post("/api/transfers", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["transaction"]


def _me(client, headers):
    return client.get("/api/me/account", headers=headers).json()


def test_every_listed_demo_account_can_log_in(client):
    listed = client.get("/api/auth/demo-accounts").json()
    assert {u["role"] for u in listed} == {"END_USER", "ADMIN"}
    for u in listed:
        r = client.post("/api/auth/login", json={"email": f" {u['email'].upper()} ", "password": u["password"]})
        assert r.status_code == 200, r.text
        assert r.json()["user"]["role"] == u["role"]


def test_wrong_login_gives_same_answer(client):
    wrong_password = client.post("/api/auth/login", json={"email": DEMO_USERS[0]["email"], "password": "salah"})
    unknown_email = client.post("/api/auth/login", json={"email": "tidak.ada@example.test", "password": "salah"})
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


def test_passwords_and_tokens_are_not_stored_as_is(client, who):
    token = who["Budi"]["Authorization"].split()[1]
    with SessionLocal() as db:
        stored = [c.password_hash for c in db.query(UserCredential)] + [s.token_hash for s in db.query(UserSession)]
    assert not any(secret in s for s in stored for secret in [token, *(u["password"] for u in DEMO_USERS)])


@pytest.mark.parametrize("method,path,body", ADMIN_ONLY + CUSTOMER_ONLY + [("GET", "/api/evidence", None), ("GET", "/api/agent/synthetic-sources", None)])
def test_everything_needs_login(client, method, path, body):
    # Header peran dari versi lama tidak boleh jadi jalan pintas.
    for headers in ({}, {"X-Demo-Role": "ADMIN"}, {"Authorization": "Bearer ngawur"}):
        assert client.request(method, path, json=body, headers=headers).status_code == 401


@pytest.mark.parametrize("method,path,body", ADMIN_ONLY)
def test_customer_cannot_do_admin_work(client, who, method, path, body):
    headers = {**who["Budi"], "X-Demo-Role": "ADMIN"}
    assert client.request(method, path, json=body, headers=headers).status_code == 403


@pytest.mark.parametrize("method,path,body", CUSTOMER_ONLY)
def test_admin_cannot_move_customer_money(client, who, method, path, body):
    assert client.request(method, path, json=body, headers=who["Arif"]).status_code == 403


def test_logout_and_expiry_end_the_session(client):
    headers = login(client, "Budi")
    assert client.post("/api/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/me/account", headers=headers).status_code == 401

    headers = login(client, "Rani")
    with SessionLocal() as db:
        newest = db.query(UserSession).order_by(UserSession.created_at.desc()).first()
        newest.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/me/account", headers=headers).status_code == 401


def test_customers_have_separate_money_and_history(client, who):
    before = _me(client, who["Rani"])
    assert before["user"]["name"] == "Rani Puspita"
    assert len(before["transactions"]) == 3
    _pay(client, who["Budi"], "8801-0001", 250_000)
    assert _me(client, who["Budi"])["account"]["balance"] == 4_750_000
    assert _me(client, who["Rani"]) == before


def test_protection_choice_is_per_customer(client, who):
    assert _pay(client, who["Budi"])["status"] == "HELD"
    assert _pay(client, who["Rani"])["status"] == "COMPLETED"  # perlindungannya mati


def test_customer_cannot_touch_someone_elses_transfer(client, who):
    held = _pay(client, who["Budi"])["id"]
    for action in ("cancel", "resume", "request-review"):
        assert client.post(f"/api/transfers/{held}/{action}", headers=who["Rani"]).status_code == 404
    assert client.post(f"/api/transfers/{held}/cancel", headers=who["Budi"]).status_code == 200


def test_customer_only_sees_evidence_about_own_transfer(client, who):
    def seen():
        return [e["account_number"] for e in client.get("/api/evidence", headers=who["Budi"]).json()["items"]]

    assert seen() == []
    _pay(client, who["Budi"])
    assert seen() == ["8801-0003"]


def test_admin_sees_the_disputed_transfer(client, who):
    held = _pay(client, who["Budi"])["id"]
    client.post(f"/api/transfers/{held}/request-review", json={"reason": "toko langganan"}, headers=who["Budi"])
    items = client.get("/api/reviews?status=OPEN", headers=who["Arif"]).json()["items"]
    dispute = next(i for i in items if i["reason_type"] == "USER_DISPUTE")
    assert dispute["transaction"]["amount"] == 100_000
    assert dispute["transaction"]["status"] == "UNDER_REVIEW"


def test_audit_log_names_the_admin(client, who):
    review_id = client.get("/api/reviews?status=OPEN", headers=who["Arif"]).json()["items"][0]["id"]
    client.post(f"/api/reviews/{review_id}/resolve", json={"action": "REJECT", "reviewer_notes": "belum cukup", "expires_days": 30}, headers=who["Arif"])
    log = client.get("/api/audit-logs?action=REVIEW_RESOLVED", headers=who["Arif"]).json()["items"][0]
    assert log["actor_id"] == "user-arif-003"


def test_admin_can_correct_and_delete_evidence(client, who):
    def find():
        return client.get("/api/evidence?account_number=8801-0002", headers=who["Arif"]).json()["items"]

    path = f"/api/evidence/{find()[0]['id']}"
    r = client.patch(path, json={"extracted_summary": "sudah dikoreksi", "reason": "salah baca"}, headers=who["Arif"])
    assert r.status_code == 200, r.text
    assert find()[0]["extracted_summary"] == "sudah dikoreksi"
    assert client.delete(path, headers=who["Arif"]).status_code == 200
    assert find() == []
