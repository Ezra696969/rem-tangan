"""Tes agen AI. Gemini diganti tiruan, jadi tidak memakai internet atau kuota."""
import os
import sys
import tempfile
from types import SimpleNamespace

os.environ["DATABASE_URL"] = os.environ.get("DATABASE_URL") or (
    f"sqlite:///{os.path.join(tempfile.mkdtemp(prefix='rem_tangan_agent_'), 'test.db')}"
)
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_API_KEY_FALLBACK"] = ""
os.environ["GEMINI_MODEL"] = ""

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient
from google.genai import types

from app import agent, config
from app.agent_tools import Investigation, find_destinations, normalize_destination
from app.main import app
from app.synthetic_data import SYNTHETIC_SOURCES, TARGETS
from tests.answer_key import EXPECTED

REVIEWER = {"X-Demo-Role": "REVIEWER"}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def reset(client):
    assert client.post("/api/demo/reset-balance?reset_all=true").status_code == 200
    agent._request_times.clear()
    agent.last_ai_error = None


# --------------------------------------------------------------------------
# Gemini tiruan
# --------------------------------------------------------------------------
class FakeGemini:
    """Memutar daftar giliran. Tiap giliran: daftar (alat, isian), teks, atau Exception."""

    def __init__(self, turns):
        self.turns = list(turns)
        self.seen = []
        self.models = SimpleNamespace(generate_content=self._answer)

    def _answer(self, *, model, contents, config):
        self.seen.append(str(contents))
        turn = self.turns.pop(0)
        if isinstance(turn, Exception):
            raise turn
        if isinstance(turn, str):
            parts = [types.Part(text=turn)]
        else:
            parts = [types.Part(function_call=types.FunctionCall(name=n, args=a)) for n, a in turn]
        return SimpleNamespace(candidates=[SimpleNamespace(content=types.Content(role="model", parts=parts))])


@pytest.fixture
def gemini(monkeypatch):
    def install(*turns):
        fake = FakeGemini(turns)
        monkeypatch.setattr(config, "GEMINI_API_KEY", "kunci-tes")
        monkeypatch.setattr(agent, "_make_client", lambda: fake)
        return fake

    return install


def _cite(*pairs):
    return [{"doc_id": d, "quote": q} for d, q in pairs]


QRIS_CITES = _cite(
    ("HAL-03", "QRIS: Toko Berkah Jaya, NMID ID-SIM-2001"),
    ("HAL-05", "NMID : ID-SIM-2001"),
)
QRIS_TURNS = (
    [("search_pages", {"query": "ID-SIM-2001"}), ("check_past_decisions", {"destination": "ID-SIM-2001"})],
    [("read_page", {"doc_id": "HAL-03"}), ("read_page", {"doc_id": "HAL-05"})],
    [
        (
            "propose_destination",
            {
                "destination": "ID-SIM-2001",
                "holder_name": "Toko Berkah Jaya",
                "verdict": "LIKELY_DEPOSIT",
                "reasoning": "Merchant ini dipakai mengisi saldo di dua halaman judi.",
                "citations": QRIS_CITES,
            },
        )
    ],
)


def _evaluate(client, **body):
    r = client.post("/api/agent/evaluate", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _transfer_status(client, destination):
    r = client.post(
        "/api/transfers",
        json={"target_bank_name": "QRIS", "target_account_number": destination, "amount": 100_000},
    )
    assert r.status_code == 200, r.text
    return r.json()["transaction"]["status"]


def _resolve(client, review_id, action):
    r = client.post(
        f"/api/reviews/{review_id}/resolve",
        json={"action": action, "reviewer_notes": "sudah dicek", "expires_days": 30},
        headers=REVIEWER,
    )
    assert r.status_code == 200, r.text
    return r.json()


# --------------------------------------------------------------------------
# Keputusan ada di manusia
# --------------------------------------------------------------------------
def test_proposal_does_not_hold_until_human_approves(client, gemini):
    gemini(*QRIS_TURNS)
    body = _evaluate(client, account_number="ID-SIM-2001")
    assert body["run_mode"] == "gemini" and body["fallback_reason"] is None
    assert body["verdict"] == "LIKELY_DEPOSIT"
    assert body["final_status"] == "UNCERTAIN"
    assert body["review_item"]["reason_type"] == "AI_PROPOSAL"
    assert body["review_item"]["proposal"]["citations"][0]["page_text"]

    assert _transfer_status(client, "ID-SIM-2001") == "COMPLETED"
    queue = client.get("/api/reviews?status=OPEN").json()["items"]
    assert [r["account_number"] for r in queue].count("ID-SIM-2001") == 1  # transfer tidak menambah item dobel
    _resolve(client, body["review_item"]["id"], "APPROVE_STRONG")
    assert _transfer_status(client, "ID-SIM-2001") == "HELD"
    assert client.get("/api/evidence?account_number=ID-SIM-2001").json()["items"][0]["validated_by"] == "Peninjau"


def test_ai_cannot_overturn_rejection(client, gemini):
    gemini(*QRIS_TURNS)
    first = _evaluate(client, account_number="ID-SIM-2001")
    _resolve(client, first["review_item"]["id"], "REJECT")

    gemini(*QRIS_TURNS)
    again = _evaluate(client, account_number="ID-SIM-2001")
    assert again["final_status"] == "REJECTED"
    assert again["proposals"][0]["outcome"] == "ALREADY_DECIDED"
    assert again["review_item"] is None
    assert client.get("/api/reviews?status=OPEN").json()["items"][0]["account_number"] != "ID-SIM-2001"
    assert _transfer_status(client, "ID-SIM-2001") == "COMPLETED"


def test_new_evidence_reopens_review_but_keeps_decision(client, gemini):
    one_page = {
        "destination": "ID-SIM-2001",
        "verdict": "UNCLEAR",
        "reasoning": "Baru satu halaman.",
        "citations": QRIS_CITES[:1],
    }
    gemini([("read_page", {"doc_id": "HAL-03"})], [("propose_destination", one_page)])
    first = _evaluate(client, account_number="ID-SIM-2001")
    _resolve(client, first["review_item"]["id"], "REJECT")

    gemini(*QRIS_TURNS)
    again = _evaluate(client, account_number="ID-SIM-2001")
    assert again["proposals"][0]["outcome"] == "SENT_TO_REVIEW"
    assert again["review_item"]["status"] == "OPEN"
    assert again["final_status"] == "REJECTED"


def test_approved_evidence_is_untouched_by_agent(client):
    before = client.get("/api/evidence?account_number=8801-0003").json()["items"]
    body = _evaluate(client, account_number="8801-0003")
    assert body["proposals"][0]["outcome"] == "ALREADY_DECIDED"
    assert client.get("/api/evidence?account_number=8801-0003").json()["items"] == before


def test_recheck_without_new_proposal_stays_in_queue(client, gemini):
    review = next(r for r in client.get("/api/reviews?status=OPEN").json()["items"] if r["account_number"] == "8801-0002")
    gemini([("search_pages", {"query": "8801-0002"})], [("finish_without_proposal", {"reason": "Cuma omongan."})])
    out = _resolve(client, review["id"], "REQUEST_RECHECK")
    assert out["review"]["status"] == "OPEN"
    assert "Cuma omongan" in out["review"]["reviewer_notes"]


def test_recheck_with_proposal_returns_to_queue(client, gemini):
    review = next(r for r in client.get("/api/reviews?status=OPEN").json()["items"] if r["account_number"] == "8801-0002")
    out = _resolve(client, review["id"], "REQUEST_RECHECK")
    assert out["review"]["status"] == "RECHECK_REQUESTED"
    assert out["agent_recheck"]["review_item"]["status"] == "OPEN"


# --------------------------------------------------------------------------
# Jawaban AI dicek kode
# --------------------------------------------------------------------------
@pytest.mark.parametrize(
    "citations, expected",
    [
        (_cite(("HAL-03", "Transfer ke 8801-9999 a.n. Orang Lain")), "tidak ditemukan persis"),
        (_cite(("HAL-04", "Bank Nusantara Simulasi / 8801 0003")), "belum pernah dibaca"),
        (_cite(("HAL-99", "halaman yang tidak ada")), "belum pernah dibaca"),
        ([], "minimal satu kutipan"),
    ],
)
def test_bad_citations_are_rejected(citations, expected):
    inv = Investigation(None, target="8801-0003")
    inv.call("read_page", {"doc_id": "HAL-03"})
    out = inv.call(
        "propose_destination",
        {"destination": "8801-0003", "verdict": "LIKELY_DEPOSIT", "reasoning": "x", "citations": citations},
    )
    assert out["accepted"] is False
    assert expected in " ".join(out["errors"])
    assert not inv.proposals


def test_single_page_is_downgraded():
    inv = Investigation(None, target="ID-SIM-2006")
    inv.call("read_page", {"doc_id": "HAL-15"})
    out = inv.call(
        "propose_destination",
        {
            "destination": "ID-SIM-2006",
            "verdict": "LIKELY_DEPOSIT",
            "reasoning": "x",
            "citations": _cite(("HAL-15", "MITRA USAHA LANCAR, NMID ID-SIM-2006")),
        },
    )
    assert out["verdict"] == "UNCLEAR" and "Diturunkan" in out["downgrade_reason"]


def test_old_pages_do_not_count():
    inv = Investigation(None, target="8801-0004")
    for doc in ("HAL-09", "HAL-10"):
        inv.call("read_page", {"doc_id": doc})
    out = inv.call(
        "propose_destination",
        {
            "destination": "8801-0004",
            "verdict": "LIKELY_DEPOSIT",
            "reasoning": "x",
            "citations": _cite(
                ("HAL-09", "Bank Nusantara Simulasi 8801-0004 a.n. Ahmad Fauzi"),
                ("HAL-10", "Rekening 8801-0004 a.n. Ahmad Fauzi"),
            ),
        },
    )
    assert out["supporting_pages"] == ["HAL-10"] and out["verdict"] == "UNCLEAR"


def test_cannot_propose_other_destination():
    inv = Investigation(None, target="8801-0003")
    inv.call("read_page", {"doc_id": "HAL-03"})
    out = inv.call(
        "propose_destination",
        {"destination": "ID-SIM-2001", "verdict": "UNCLEAR", "reasoning": "x", "citations": QRIS_CITES[:1]},
    )
    assert out["accepted"] is False


def test_bad_tool_arguments_do_not_crash():
    inv = Investigation(None, target="8801-0003")
    assert "error" in inv.call("read_page", {"salah": 1})
    assert "error" in inv.call("alat_ngawur", {})


def test_agent_never_sees_answers(client, gemini):
    fake = gemini(*QRIS_TURNS)
    _evaluate(client, account_number="ID-SIM-2001")
    for word in ("scenario", "category", "BUKTI_KUAT", "NO_EVIDENCE", "expected"):
        assert word not in "".join(fake.seen)
    assert set(EXPECTED) == {t["destination"] for t in TARGETS}
    for page in SYNTHETIC_SOURCES:
        assert set(page) == {"doc_id", "title", "source_name", "published_at", "raw_text", "authorization_status"}


# --------------------------------------------------------------------------
# Kegagalan Gemini harus kelihatan
# --------------------------------------------------------------------------
def _error(code):
    exc = RuntimeError("isi mentah yang memuat kunci-tes")
    exc.code = code
    exc.details = {"quotaId": "GenerateRequestsPerDay"}
    return exc


@pytest.mark.parametrize("failure, expected", [(_error(429), "429"), (_error(403), "403"), (_error(503), "503"), (ValueError("x"), "ValueError")])
def test_failure_is_reported(client, gemini, failure, expected):
    gemini(failure)
    body = _evaluate(client, account_number="8801-0005")
    assert body["run_mode"] == "local-demo"
    assert expected in body["fallback_reason"] and "kunci-tes" not in body["fallback_reason"]
    assert client.get("/api/health").json()["ai_last_error"] == body["fallback_reason"]
    assert client.get("/api/audit-logs?action=FALLBACK_USED").json()["items"]


def test_missing_key_is_reported(client):
    assert _evaluate(client, account_number="8801-0001")["fallback_reason"] == agent.NO_KEY_REASON


def test_failed_run_leaves_no_half_finished_work(client, gemini):
    gemini(QRIS_TURNS[0], _error(503))
    body = _evaluate(client, account_number="ID-SIM-2001")
    assert body["run_mode"] == "local-demo"
    assert [c["step"] for c in body["tool_calls"]] == list(range(1, len(body["tool_calls"]) + 1))


def test_gemini_is_reminded_once_then_fails(client, gemini):
    gemini("Sepertinya judi.", *QRIS_TURNS)
    assert _evaluate(client, account_number="ID-SIM-2001")["run_mode"] == "gemini"
    gemini("Sepertinya judi.", "Iya judi.")
    assert "kesimpulan" in _evaluate(client, account_number="ID-SIM-2001")["fallback_reason"]


def test_rate_limit_queue(monkeypatch):
    monkeypatch.setattr(config, "GEMINI_RPM", 2)
    now = [1000.0]
    monkeypatch.setattr(agent.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(agent.time, "sleep", lambda s: now.__setitem__(0, now[0] + s))
    for _ in range(3):
        agent._wait_for_slot(deadline=2000.0)
    assert now[0] >= 1060
    with pytest.raises(agent.GeminiUnavailable):
        agent._wait_for_slot(deadline=now[0] + 1) or agent._wait_for_slot(deadline=now[0] + 1)


# --------------------------------------------------------------------------
# Halaman dan data
# --------------------------------------------------------------------------
def test_page_with_two_destinations_makes_two_proposals(client):
    body = _evaluate(client, doc_id="HAL-03")
    assert {p["destination"] for p in body["proposals"]} == {"8801-0003", "ID-SIM-2001"}


def test_unknown_page_is_404(client):
    assert client.post("/api/agent/evaluate", json={"doc_id": "HAL-404"}).status_code == 404


def test_destination_formats():
    assert find_destinations("8801 0003, 8801.0005 dan id-sim-2001") == ["8801-0003", "8801-0005", "ID-SIM-2001"]
    assert normalize_destination("88010003") == "8801-0003"
    assert find_destinations("telepon 081234567890, 2026-12-26") == []


def test_seed_quotes_match_pages():
    from app.agent_tools import _squash
    from app.synthetic_data import DEMO_EVIDENCE_SEED, SYNTHETIC_BY_DOC_ID

    for spec in DEMO_EVIDENCE_SEED:
        for c in spec["proposal"]["citations"]:
            assert _squash(c["quote"]) in _squash(SYNTHETIC_BY_DOC_ID[c["doc_id"]]["raw_text"])


def test_sources_shape(client):
    body = client.get("/api/agent/synthetic-sources").json()
    assert len(body["sources"]) == len(SYNTHETIC_SOURCES) and len(body["targets"]) == 13
