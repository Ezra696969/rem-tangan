"""Pytest suite for REM TANGAN engine + API (temp SQLite DB).

Covers: all 4 demo scenarios end-to-end, HELD -> CANCELLED balance
invariant, idempotency double-click, amount/frequency guardrail never
holding on NORMAL, expired-ignored, zero LLM calls in /api/transfers,
and 403 vs 200 role enforcement.
"""
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

# Must set DATABASE_URL before importing app modules.
_TMP_DB = os.path.join(tempfile.mkdtemp(prefix="rem_tangan_test_"), "test.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB}"
# Dikosongkan, bukan dihapus: kalau dihapus, kunci asli di backend/.env ikut terbaca.
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_API_KEY_FALLBACK"] = ""
os.environ["GEMINI_MODEL"] = ""

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient

from app.db import DEMO_ACCOUNT_ID, Account, SessionLocal, Transaction, utcnow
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
    assert body["model"] == "gemini-3.5-flash-lite"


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


def test_simultaneous_identical_transfers_are_sent_once(client):
    """Dua klik yang tiba bersamaan dapat transaksi yang sama, bukan pesan error."""
    before = _balance(client)
    # Nominalnya lebih dari setengah saldo, jadi saldo juga tidak cukup untuk dua kali.
    amount = before // 2 + 1
    body = {"target_bank_name": "Bank Nusantara Simulasi", "target_account_number": "8801-0001",
            "amount": amount, "idempotency_key": "test-idem-bersamaan"}
    with ThreadPoolExecutor(max_workers=8) as pool:
        answers = list(pool.map(lambda _: client.post("/api/transfers", json=body), range(8)))
    assert [r.status_code for r in answers] == [200] * 8
    assert len({r.json()["transaction"]["id"] for r in answers}) == 1
    assert _balance(client) == before - amount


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


# Tes agen ada di test_agent.py.


def test_insufficient_funds_rejected(client):
    r = _transfer(client, "8801-0001", 9_999_999)
    assert r.status_code == 400


# --------------------------------------------------------------------------
# Setelah transfer ditahan: tetap kirim, tinjau, batalkan
# --------------------------------------------------------------------------
REVIEWER = {"X-Demo-Role": "REVIEWER"}


def _hold(client, account="8801-0003", amount=200_000):
    txn = _transfer(client, account, amount).json()["transaction"]
    assert txn["status"] == "HELD"
    return txn["id"]


def _end_pause(txn_id):
    """Majukan akhir jeda ke masa lalu, supaya tes tidak perlu menunggu."""
    with SessionLocal() as db:
        db.query(Transaction).filter_by(id=txn_id).update({"hold_until": utcnow() - timedelta(seconds=1)})
        db.commit()


def _set_balance(amount):
    with SessionLocal() as db:
        db.query(Account).filter_by(id=DEMO_ACCOUNT_ID).update({"balance": amount})
        db.commit()


def _txn(client, txn_id):
    return next(t for t in client.get("/api/me/account").json()["transactions"] if t["id"] == txn_id)


def _resume(client, txn_id):
    return client.post(f"/api/transfers/{txn_id}/resume")


def _ask_review(client, txn_id):
    r = client.post(f"/api/transfers/{txn_id}/request-review", json={"reason": "ini toko langganan saya"})
    assert r.status_code == 200, r.text
    return r.json()["review"]["id"]


def _decide(client, review_id, action, notes="alasan peninjau"):
    return client.post(f"/api/reviews/{review_id}/resolve", json={"action": action, "reviewer_notes": notes}, headers=REVIEWER)


def test_resume_refused_before_pause_ends(client):
    txn_id = _hold(client)
    r = _resume(client, txn_id)
    assert r.status_code == 400
    assert "Jedanya belum habis" in r.json()["detail"]
    assert _txn(client, txn_id)["status"] == "HELD"
    assert _balance(client) == 5_000_000


def test_resume_after_pause_takes_balance_once(client):
    txn_id = _hold(client)
    _end_pause(txn_id)
    # Jeda habis saja tidak mengirim apa pun.
    assert _txn(client, txn_id)["status"] == "HELD"
    assert _balance(client) == 5_000_000

    first, second = _resume(client, txn_id), _resume(client, txn_id)
    assert first.status_code == 200, first.text
    assert first.json()["transaction"]["status"] == "COMPLETED"
    assert first.json()["account_balance"] == 4_800_000
    assert second.status_code == 400
    assert "sudah terkirim" in second.json()["detail"]
    assert _balance(client) == 4_800_000

    logs = client.get("/api/audit-logs?action=TRANSACTION_RESUMED").json()["items"]
    mine = [log for log in logs if log["entity_id"] == txn_id]
    assert len(mine) == 1
    assert mine[0]["actor_type"] == "USER"
    assert mine[0]["details"] == {"amount": 200_000, "balance_after": 4_800_000}


def test_simultaneous_clicks_take_balance_once(client):
    txn_id = _hold(client)
    _end_pause(txn_id)
    with ThreadPoolExecutor(max_workers=8) as pool:
        codes = sorted(r.status_code for r in pool.map(lambda _: _resume(client, txn_id), range(8)))
    assert codes == [200] + [400] * 7
    assert _balance(client) == 4_800_000


def test_simultaneous_resume_and_cancel_have_one_winner(client):
    for _ in range(5):
        before = _balance(client)
        txn_id = _hold(client)
        _end_pause(txn_id)
        with ThreadPoolExecutor(max_workers=2) as pool:
            resumed = pool.submit(_resume, client, txn_id)
            cancelled = pool.submit(client.post, f"/api/transfers/{txn_id}/cancel")
        assert sorted([resumed.result().status_code, cancelled.result().status_code]) == [200, 400]
        won = resumed.result().status_code == 200
        assert _txn(client, txn_id)["status"] == ("COMPLETED" if won else "CANCELLED")
        assert _balance(client) == before - (200_000 if won else 0)


def test_resume_with_insufficient_balance_stays_held(client):
    txn_id = _hold(client)
    _end_pause(txn_id)
    _set_balance(199_999)
    r = _resume(client, txn_id)
    assert r.status_code == 400
    assert "Saldo tidak mencukupi" in r.json()["detail"]
    assert _txn(client, txn_id)["status"] == "HELD"
    assert _balance(client) == 199_999
    # Setelah saldonya cukup, transfer yang sama masih bisa dilanjutkan.
    _set_balance(200_000)
    assert _resume(client, txn_id).status_code == 200
    assert _balance(client) == 0


def test_cancelled_transfer_is_final(client):
    txn_id = _hold(client)
    _end_pause(txn_id)
    assert client.post(f"/api/transfers/{txn_id}/cancel").status_code == 200
    assert _resume(client, txn_id).status_code == 400
    assert client.post(f"/api/transfers/{txn_id}/request-review", json={}).status_code == 400
    assert _txn(client, txn_id)["status"] == "CANCELLED"
    assert _balance(client) == 5_000_000


def test_sent_transfer_is_final(client):
    """Kalau transfer terkirim bisa ditinjau lagi, uangnya bisa terpotong dua kali."""
    normal = _transfer(client, "8801-0001", 100_000).json()["transaction"]["id"]
    resumed = _hold(client)
    _end_pause(resumed)
    assert _resume(client, resumed).status_code == 200
    for txn_id in (normal, resumed):
        assert client.post(f"/api/transfers/{txn_id}/request-review", json={}).status_code == 400
        assert client.post(f"/api/transfers/{txn_id}/cancel").status_code == 400
        assert _resume(client, txn_id).status_code == 400
        assert _txn(client, txn_id)["status"] == "COMPLETED"
    assert _balance(client) == 5_000_000 - 100_000 - 200_000


def test_under_review_can_only_be_cancelled(client):
    txn_id = _hold(client)
    _ask_review(client, txn_id)
    _end_pause(txn_id)
    r = _resume(client, txn_id)
    assert r.status_code == 400
    assert "sedang ditinjau" in r.json()["detail"]
    assert client.post(f"/api/transfers/{txn_id}/request-review", json={}).status_code == 400
    assert _txn(client, txn_id)["review_status"] == "OPEN"
    assert client.post(f"/api/transfers/{txn_id}/cancel").status_code == 200
    assert _balance(client) == 5_000_000


def test_rejected_evidence_releases_disputed_transfer(client):
    txn_id = _hold(client)
    other = _hold(client)  # tidak minta ditinjau, jadi jedanya tetap berjalan
    assert _decide(client, _ask_review(client, txn_id), "REJECT", "halamannya ternyata berita").status_code == 200

    txn = _txn(client, txn_id)
    assert txn["status"] == "HELD"  # belum terkirim sampai pengguna menekan tombol
    assert (txn["review_status"], txn["review_notes"]) == ("REJECTED", "halamannya ternyata berita")
    assert _balance(client) == 5_000_000
    assert _resume(client, other).status_code == 400
    assert _resume(client, txn_id).status_code == 200  # jeda 15 detik belum habis, tapi sudah dilepas
    assert _balance(client) == 4_800_000


def test_confirmed_evidence_returns_transfer_to_hold(client):
    txn_id = _hold(client)
    until = _txn(client, txn_id)["hold_until"]
    assert _decide(client, _ask_review(client, txn_id), "APPROVE_STRONG", "ada di dua halaman").status_code == 200

    txn = _txn(client, txn_id)
    assert (txn["status"], txn["hold_until"]) == ("HELD", until)
    assert (txn["review_status"], txn["review_notes"]) == ("APPROVED", "ada di dua halaman")
    assert "Jedanya belum habis" in _resume(client, txn_id).json()["detail"]
    _end_pause(txn_id)
    assert _resume(client, txn_id).status_code == 200
    assert _balance(client) == 4_800_000


@pytest.mark.parametrize("action", ["REJECT", "APPROVE_STRONG"])
def test_decision_does_not_revive_cancelled_transfer(client, action):
    txn_id = _hold(client)
    review_id = _ask_review(client, txn_id)
    client.post(f"/api/transfers/{txn_id}/cancel")
    assert _decide(client, review_id, action).status_code == 200
    assert _txn(client, txn_id)["status"] == "CANCELLED"
    assert _resume(client, txn_id).status_code == 400


def test_review_is_decided_once(client):
    txn_id = _hold(client)
    review_id = _ask_review(client, txn_id)
    assert _decide(client, review_id, "APPROVE_STRONG").status_code == 200
    assert _decide(client, review_id, "REJECT").status_code == 400
    assert _txn(client, txn_id)["review_status"] == "APPROVED"


def test_recheck_keeps_disputed_transfer_waiting_for_human(client):
    txn_id = _hold(client)
    review_id = _ask_review(client, txn_id)
    r = _decide(client, review_id, "REQUEST_RECHECK", "tolong cek lagi")
    assert r.status_code == 200, r.text
    assert r.json()["review"]["status"] == "OPEN"
    # Hasil cek ulang menempel di permintaan yang sama, bukan item kedua.
    open_items = [i for i in client.get("/api/reviews?status=OPEN").json()["items"] if i["account_number"] == "8801-0003"]
    assert [i["id"] for i in open_items] == [review_id]
    assert open_items[0]["proposal"]["run_mode"] == "local-demo"
    assert _txn(client, txn_id)["status"] == "UNDER_REVIEW"
    assert _decide(client, review_id, "REJECT").status_code == 200
    assert _resume(client, txn_id).status_code == 200


def test_transfers_still_work_while_ai_rechecks(client, monkeypatch):
    """Cek ulang bisa makan dua menit. Selama itu basis data tidak boleh terkunci."""
    import app.main as main_module

    real, during = main_module.run_agent_evaluate, []

    def slow_agent(*args, **kwargs):
        during.append(_transfer(client, "8801-0001", 10_000).status_code)
        return real(*args, **kwargs)

    monkeypatch.setattr(main_module, "run_agent_evaluate", slow_agent)
    review_id = client.get("/api/reviews?status=OPEN").json()["items"][0]["id"]
    assert _decide(client, review_id, "REQUEST_RECHECK").status_code == 200
    assert during == [200]


def test_resume_unknown_transfer_is_404(client):
    assert _resume(client, "tidak-ada").status_code == 404


# --------------------------------------------------------------------------
# Bayar QRIS memakai jalur transfer yang sama
# --------------------------------------------------------------------------
def test_qris_payment_uses_same_hold_rules(client):
    def pay():
        return _transfer(client, "ID-SIM-2001", 50_000, target_bank_name="QRIS").json()

    first = pay()["transaction"]
    assert (first["status"], first["merchant_name"]) == ("COMPLETED", "Toko Berkah Jaya")

    result = client.post("/api/agent/evaluate", json={"account_number": "ID-SIM-2001"}).json()
    assert result["review_item"]["status"] == "OPEN"
    assert pay()["transaction"]["status"] == "COMPLETED"  # usulan AI saja tidak menahan apa pun

    assert _decide(client, result["review_item"]["id"], "APPROVE_STRONG").status_code == 200
    held = pay()
    assert held["transaction"]["status"] == "HELD"
    assert held["matched_evidence"]["bank_name"] == "QRIS (simulasi)"
    assert _balance(client) == 5_000_000 - 100_000

    _end_pause(held["transaction"]["id"])
    assert _resume(client, held["transaction"]["id"]).status_code == 200
    log = client.get("/api/audit-logs?action=TRANSACTION_RESUMED").json()["items"][0]
    assert (log["account_number"], log["merchant_name"]) == ("ID-SIM-2001", "Toko Berkah Jaya")


def test_merchant_name_is_only_for_merchants(client):
    assert _transfer(client, "8801-0001", 10_000).json()["transaction"]["merchant_name"] is None


@pytest.mark.parametrize("written", ["8801 0003", "88010003", " 8801-0003 "])
def test_same_destination_written_differently_is_still_held(client, written):
    txn = _transfer(client, written, 10_000).json()["transaction"]
    assert (txn["status"], txn["target_account_number"]) == ("HELD", "8801-0003")
