"""Pytest suite for REM TANGAN engine + API (temp SQLite DB).

Covers: all 4 demo scenarios end-to-end, HELD -> CANCELLED balance
invariant, idempotency double-click, amount/frequency guardrail never
holding on NORMAL, expired-ignored, zero LLM calls in /api/transfers,
and 403 vs 200 role enforcement.
"""
import os
import sys
import tempfile

# Must set DATABASE_URL before importing app modules.
_TMP_DB = os.path.join(tempfile.mkdtemp(prefix="rem_tangan_test_"), "test.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB}"
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GEMINI_API_KEY_FALLBACK", None)

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def reset(client):
    r = client.post("/api/demo/reset-balance?reset_all=true")
    assert r.status_code == 200, r.text
    yield


def _balance(client):
    return client.get("/api/me/account").json()["account"]["balance"]


def _transfer(client, account, amount=250_000, **kw):
    payload = {
        "target_bank_name": "Bank Nusantara Simulasi",
        "target_account_number": account,
        "amount": amount,
        "note": "uji demo sintetis",
    }
    payload.update(kw)
    return client.post("/api/transfers", json=payload)


# --------------------------------------------------------------------------
# Health / account / protection
# --------------------------------------------------------------------------
def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["db_backend"] == "sqlite"
    assert body["ai_mode"] == "local-demo"
    assert body["model"] == "gemini-2.5-flash"


def test_me_account_seed(client):
    r = client.get("/api/me/account")
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["name"] == "Budi Santoso"
    assert body["account"]["account_number"] == "1001-9900-01"
    assert body["account"]["balance"] == 5_000_000
    assert body["protection"]["is_enabled"] is True
    assert body["protection"]["delay_seconds"] == 15
    assert body["protection"]["consent_accepted"] is True


def test_protection_requires_consent(client):
    r = client.put(
        "/api/me/protection",
        json={"is_enabled": True, "delay_seconds": 15, "consent_accepted": False},
    )
    assert r.status_code == 400


def test_protection_update_ok(client):
    r = client.put(
        "/api/me/protection",
        json={"is_enabled": True, "delay_seconds": 30, "consent_accepted": True},
    )
    assert r.status_code == 200
    assert r.json()["delay_seconds"] == 30


# --------------------------------------------------------------------------
# All 4 scenarios end-to-end
# --------------------------------------------------------------------------
def test_scenario_normal_8801_0001(client):
    before = _balance(client)
    r = _transfer(client, "8801-0001", 250_000)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["engine_decision"] == "NORMAL"
    assert body["transaction"]["status"] == "COMPLETED"
    assert body["disclaimer"] == "Status normal bukan jaminan keamanan absolut."
    assert body["matched_evidence"] is None
    assert body["account_balance"] == before - 250_000


def test_scenario_belum_pasti_8801_0002(client):
    before = _balance(client)
    r = _transfer(client, "8801-0002", 250_000)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["engine_decision"] == "BELUM_PASTI"
    assert body["transaction"]["status"] == "COMPLETED"  # NOT held
    assert body["account_balance"] == before - 250_000
    reviews = client.get("/api/reviews?status=OPEN").json()["items"]
    assert any(
        rv["account_number"] == "8801-0002" for rv in reviews
    ), "UNCERTAIN transfer must ensure an OPEN review exists"


def test_scenario_bukti_kuat_8801_0003_held_balance_unchanged(client):
    before = _balance(client)
    r = _transfer(client, "8801-0003", 250_000)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["engine_decision"] == "BUKTI_KUAT"
    assert body["transaction"]["status"] == "HELD"
    assert body["transaction"]["hold_until"] is not None
    assert body["matched_evidence"]["status"] == "STRONG_EVIDENCE"
    assert body["account_balance"] == before
    assert _balance(client) == before


def test_held_cancel_balance_invariant(client):
    before = _balance(client)
    r = _transfer(client, "8801-0003", 100_000)
    txn_id = r.json()["transaction"]["id"]
    assert _balance(client) == before
    c = client.post(f"/api/transfers/{txn_id}/cancel")
    assert c.status_code == 200, c.text
    assert c.json()["transaction"]["status"] == "CANCELLED"
    assert c.json()["account_balance"] == before
    assert _balance(client) == before


def test_scenario_expired_8801_0004(client):
    before = _balance(client)
    r = _transfer(client, "8801-0004", 250_000)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["engine_decision"] == "EXPIRED_IGNORED"
    assert body["transaction"]["status"] == "COMPLETED"  # NOT held
    assert body["account_balance"] == before - 250_000
    logs = client.get("/api/audit-logs?action=EXPIRED_EVIDENCE_IGNORED_SUGGEST_RECHECK").json()["items"]
    assert len(logs) >= 1


# --------------------------------------------------------------------------
# Idempotency double-click
# --------------------------------------------------------------------------
def test_idempotency_double_click(client):
    before = _balance(client)
    payload = {
        "target_bank_name": "Bank Nusantara Simulasi",
        "target_account_number": "8801-0001",
        "amount": 100_000,
        "note": "double click",
        "idempotency_key": "test-idem-001",
    }
    r1 = client.post("/api/transfers", json=payload)
    r2 = client.post("/api/transfers", json=payload)
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["transaction"]["id"] == r2.json()["transaction"]["id"]
    assert _balance(client) == before - 100_000  # decremented exactly once


def test_idempotency_via_header(client):
    before = _balance(client)
    payload = {
        "target_bank_name": "Bank Nusantara Simulasi",
        "target_account_number": "8801-0001",
        "amount": 50_000,
        "note": "header key",
    }
    headers = {"Idempotency-Key": "test-idem-header-001"}
    r1 = client.post("/api/transfers", json=payload, headers=headers)
    r2 = client.post("/api/transfers", json=payload, headers=headers)
    assert r1.json()["transaction"]["id"] == r2.json()["transaction"]["id"]
    assert _balance(client) == before - 50_000


# --------------------------------------------------------------------------
# Guardrail: amount / frequency NEVER holds on NORMAL
# --------------------------------------------------------------------------
def test_guardrail_large_amount_never_holds_on_normal(client):
    before = _balance(client)
    r = _transfer(client, "8801-0001", 4_900_000)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["engine_decision"] == "NORMAL"
    assert body["transaction"]["status"] == "COMPLETED"
    assert body["account_balance"] == before - 4_900_000


def test_guardrail_frequency_never_holds_on_normal(client):
    for _ in range(5):
        r = _transfer(client, "8801-0001", 10_000)
        assert r.json()["transaction"]["status"] == "COMPLETED"
        assert r.json()["transaction"]["engine_decision"] == "NORMAL"


# --------------------------------------------------------------------------
# Zero LLM calls in /api/transfers
# --------------------------------------------------------------------------
def test_zero_llm_calls_in_transfers(client, monkeypatch):
    import app.main as main_module

    calls = {"n": 0}

    def _boom(*a, **kw):
        calls["n"] += 1
        raise AssertionError("Agent/LLM must not be called from /api/transfers")

    monkeypatch.setattr(main_module, "run_agent_evaluate", _boom)
    for acct in ("8801-0001", "8801-0002", "8801-0003", "8801-0004"):
        r = _transfer(client, acct, 10_000)
        assert r.status_code == 200, r.text
    assert calls["n"] == 0

    # Static guard: engine module must not reference any LLM client.
    engine_path = os.path.join(os.path.dirname(__file__), "..", "app", "engine.py")
    with open(engine_path, encoding="utf-8") as fh:
        src = fh.read()
    assert "genai" not in src and "Gemini" not in src and "generate_content" not in src


# --------------------------------------------------------------------------
# Request-review flow
# --------------------------------------------------------------------------
def test_request_review_sets_under_review_balance_unchanged(client):
    r = _transfer(client, "8801-0003", 75_000)  # HELD, balance untouched
    txn_id = r.json()["transaction"]["id"]
    before = _balance(client)
    rr = client.post(f"/api/transfers/{txn_id}/request-review", json={"reason": "saya ragu"})
    assert rr.status_code == 200, rr.text
    assert rr.json()["transaction"]["status"] == "UNDER_REVIEW"
    assert rr.json()["review"]["reason_type"] == "USER_DISPUTE"
    assert _balance(client) == before
    # UNDER_REVIEW can still be cancelled with balance unchanged.
    c = client.post(f"/api/transfers/{txn_id}/cancel")
    assert c.json()["transaction"]["status"] == "CANCELLED"
    assert _balance(client) == before


# --------------------------------------------------------------------------
# Role enforcement: 403 vs 200
# --------------------------------------------------------------------------
def test_role_enforcement_403_vs_200(client):
    ev = client.get("/api/evidence?account_number=8801-0002").json()["items"][0]
    ev_id = ev["id"]

    # END_USER (default and explicit) -> 403 on reviewer writes
    assert client.patch(
        f"/api/evidence/{ev_id}",
        json={"status": "STRONG_EVIDENCE", "reason": "coba ubah"},
        headers={"X-Demo-Role": "END_USER"},
    ).status_code == 403
    assert client.patch(
        f"/api/evidence/{ev_id}",
        json={"status": "STRONG_EVIDENCE", "reason": "coba ubah"},
    ).status_code == 403  # default role is END_USER
    assert client.delete(f"/api/evidence/{ev_id}", headers={"X-Demo-Role": "END_USER"}).status_code == 403

    reviews = client.get("/api/reviews?status=OPEN").json()["items"]
    assert reviews, "seed must contain OPEN reviews"
    rid = reviews[0]["id"]
    assert client.post(
        f"/api/reviews/{rid}/resolve",
        json={"action": "APPROVE_STRONG", "reviewer_notes": "ok", "expires_days": 30},
        headers={"X-Demo-Role": "END_USER"},
    ).status_code == 403

    # REVIEWER -> 200
    ok = client.patch(
        f"/api/evidence/{ev_id}",
        json={"status": "UNCERTAIN", "extracted_summary": "tetap UNCERTAIN setelah review", "reason": "ditinjau reviewer"},
        headers={"X-Demo-Role": "REVIEWER"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["item"]["extracted_summary"] == "tetap UNCERTAIN setelah review"

    ok2 = client.post(
        f"/api/reviews/{rid}/resolve",
        json={"action": "APPROVE_STRONG", "reviewer_notes": "bukti kuat valid", "expires_days": 30},
        headers={"X-Demo-Role": "ADMIN"},
    )
    assert ok2.status_code == 200, ok2.text
    assert ok2.json()["review"]["status"] == "APPROVED"

    # Reads stay open for END_USER (transparent demo).
    assert client.get("/api/evidence").status_code == 200
    assert client.get("/api/reviews").status_code == 200
    assert client.get("/api/audit-logs").status_code == 200


# --------------------------------------------------------------------------
# Agent endpoints
# --------------------------------------------------------------------------
def test_agent_evaluate_strong_and_audit(client):
    r = client.post("/api/agent/evaluate", json={"account_number": "8801-0003"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["run_mode"] == "local-demo"
    assert body["final_status"] == "STRONG_EVIDENCE"
    tool_names = [c["tool_name"] for c in body["tool_calls"]]
    assert tool_names[0] == "get_authorized_evidence"
    assert "extract_evidence" in tool_names and "check_evidence_quality" in tool_names
    logs = client.get("/api/audit-logs?actor_type=AI_AGENT").json()["items"]
    assert len(logs) >= len(tool_names)


def test_agent_evaluate_incomplete_retries_and_never_strong(client):
    r = client.post("/api/agent/evaluate", json={"account_number": "8801-0002"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["final_status"] == "UNCERTAIN"
    tool_names = [c["tool_name"] for c in body["tool_calls"]]
    assert tool_names.count("get_authorized_evidence") == 2  # autonomous retry
    assert body["review_item"] is not None
    assert body["evidence_record"] is not None
    assert body["evidence_record"]["status"] == "UNCERTAIN"


def test_agent_evaluate_normal_no_evidence_record(client):
    r = client.post("/api/agent/evaluate", json={"account_number": "8801-0001"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["final_status"] == "NORMAL"
    assert body["evidence_record"] is None


def test_agent_evaluate_expired(client):
    r = client.post("/api/agent/evaluate", json={"account_number": "8801-0004"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["final_status"] == "EXPIRED"
    assert body["review_item"] is not None


def test_synthetic_sources_shape(client):
    r = client.get("/api/agent/synthetic-sources")
    assert r.status_code == 200
    body = r.json()
    assert len(body["sources"]) == 18
    assert len({s["doc_id"] for s in body["sources"]}) == 18
    assert {s["category"] for s in body["sources"]} == {
        "valid", "incomplete", "conflict", "expired", "normal",
    }
    assert len(body["demo_accounts"]) == 4
    assert all(s["authorization_status"] == "AUTHORIZED_SYNTHETIC" for s in body["sources"])


def test_insufficient_funds_rejected(client):
    r = _transfer(client, "8801-0001", 9_999_999)
    assert r.status_code == 400
