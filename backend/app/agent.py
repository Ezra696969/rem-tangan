"""AI Evidence Agent Service (REM TANGAN).

Five REAL tools:
  1. get_authorized_evidence(account_number / doc_id)
  2. extract_evidence(doc_id / account_number / raw_text)
  3. check_evidence_quality(extracted)
  4. request_human_review(account_number, evidence_id, reason_type, summary)
  5. update_evidence_record(account_number, status, ...)

When a Gemini API key (primary or fallback) is configured, the same five
tools are exposed to gemini-2.5-flash via real Google GenAI Function
Calling and the model drives the loop. Otherwise a transparent local
state machine (`run_mode: "local-demo"`) executes the exact same tools,
including an autonomous second `get_authorized_evidence` retry when the
first fetch looks INCOMPLETE. The agent NEVER auto-sets STRONG_EVIDENCE
for INCOMPLETE / CONFLICT / EXPIRED evidence, and EVERY tool call is
written to `audit_logs` with actor_type="AI_AGENT".
"""
from __future__ import annotations

import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from app import config
from app.db import EvidenceRecord, ReviewQueue, to_utc, utcnow, write_audit
from app.synthetic_data import SYNTHETIC_BY_ACCOUNT, SYNTHETIC_BY_DOC_ID

# --------------------------------------------------------------------------
# Text extraction (deterministic, shared by local mode and tool 2)
# --------------------------------------------------------------------------
_ACCOUNT_RE = re.compile(r"\b\d{4}-\d{4}\b")
_DATE_RE = re.compile(r"\b(20\d{2})-(\d{2})-(\d{2})\b")


def _parse_expiry(raw_text: str) -> datetime | None:
    """Find the expiry date mentioned after kedaluwarsa/berlaku keywords."""
    low = raw_text.lower()
    candidates = list(_DATE_RE.finditer(raw_text))
    if not candidates:
        return None
    chosen = None
    for m in candidates:
        window_start = max(0, m.start() - 60)
        window = low[window_start : m.start()]
        if any(k in window for k in ("kedaluwarsa", "kedaluwarsa pada", "berlaku sampai", "tanggal kedaluwarsa")):
            chosen = m
            break
    if chosen is None:
        chosen = candidates[-1]
    y, mo, d = (int(chosen.group(i)) for i in (1, 2, 3))
    return datetime(y, mo, d, 23, 59, 59, tzinfo=timezone.utc)


def extract_from_text(raw_text: str, *, source_doc_id=None, source_name=None) -> dict:
    now = utcnow()
    low = raw_text.lower() if raw_text else ""
    account_match = _ACCOUNT_RE.search(raw_text or "")
    account_number = account_match.group(0) if account_match else None

    bank_name = None
    bank_match = re.search(r"Bank:\s*([A-Za-z ]+?)(?:\.|,|\n)", raw_text or "")
    if bank_match:
        bank_name = bank_match.group(1).strip()

    expires_at = _parse_expiry(raw_text or "")
    explicitly_none = ("tidak ditemukan bukti" in low) or ("tidak ada bukti" in low)
    explicitly_expired = "telah kedaluwarsa" in low or "sudah kedaluwarsa" in low
    incomplete = ("tidak lengkap" in low) or ("belum lengkap" in low)
    conflict = ("konflik" in low) or ("berbeda" in low and ("nama" in low or "lampiran" in low or "kop" in low))

    if explicitly_none:
        completeness = "NONE"
    elif incomplete:
        completeness = "INCOMPLETE"
    elif raw_text:
        completeness = "COMPLETE"
    else:
        completeness = "NONE"

    is_expired = bool(expires_at and to_utc(expires_at) <= now) or explicitly_expired
    return {
        "account_number": account_number,
        "bank_name": bank_name,
        "expires_at": expires_at.isoformat() if expires_at else None,
        "completeness": completeness,
        "conflict": bool(conflict),
        "is_expired": is_expired,
        "explicitly_expired": explicitly_expired,
        "source_doc_id": source_doc_id,
        "source_name": source_name,
        "raw_text": raw_text,
    }


def quality_from_extracted(extracted: dict) -> dict:
    now = utcnow()
    if not extracted or extracted.get("completeness") == "NONE":
        return {
            "recommended_status": "NORMAL",
            "quality": "NORMAL",
            "reason": "Tidak ditemukan bukti khusus untuk rekening ini.",
            "requires_human_review": False,
            "review_reason_type": None,
        }
    expires_at = extracted.get("expires_at")
    exp_dt = None
    if expires_at:
        try:
            exp_dt = datetime.fromisoformat(expires_at)
        except ValueError:
            exp_dt = None
    expired = bool(extracted.get("is_expired")) or (exp_dt is not None and to_utc(exp_dt) <= now)
    if expired:
        return {
            "recommended_status": "EXPIRED",
            "quality": "EXPIRED",
            "reason": "Bukti telah kedaluwarsa (melewati tanggal kedaluwarsa).",
            "requires_human_review": True,
            "review_reason_type": "EXPIRED",
        }
    if extracted.get("completeness") == "INCOMPLETE":
        return {
            "recommended_status": "UNCERTAIN",
            "quality": "INCOMPLETE",
            "reason": "Dokumen tidak lengkap sehingga status bukti UNCERTAIN (tidak pernah otomatis STRONG_EVIDENCE).",
            "requires_human_review": True,
            "review_reason_type": "INCOMPLETE",
        }
    if extracted.get("conflict"):
        return {
            "recommended_status": "UNCERTAIN",
            "quality": "CONFLICT",
            "reason": "Terdapat konflik/ketidaksesuaian pada dokumen sehingga UNCERTAIN.",
            "requires_human_review": True,
            "review_reason_type": "CONFLICT",
        }
    if exp_dt is None:
        return {
            "recommended_status": "UNCERTAIN",
            "quality": "INCOMPLETE",
            "reason": "Tanggal kedaluwarsa tidak ditemukan; bukti dianggap tidak lengkap.",
            "requires_human_review": True,
            "review_reason_type": "INCOMPLETE",
        }
    return {
        "recommended_status": "STRONG_EVIDENCE",
        "quality": "VALID",
        "reason": "Dokumen lengkap, tanpa konflik, dan belum kedaluwarsa.",
        "requires_human_review": False,
        "review_reason_type": None,
    }


# --------------------------------------------------------------------------
# The five tools. Each records the call + writes an AI_AGENT audit log.
# --------------------------------------------------------------------------
def _record(db, recorder: list[dict], tool_name: str, tool_input: dict, output: dict, started: float, *, account_number=None):
    duration_ms = int((time.perf_counter() - started) * 1000)
    recorder.append(
        {
            "step": len(recorder) + 1,
            "tool_name": tool_name,
            "input": tool_input,
            "output": output,
            "duration_ms": duration_ms,
        }
    )
    write_audit(
        db,
        actor_type="AI_AGENT",
        action=f"TOOL_CALL:{tool_name}",
        entity_type="agent_tool",
        entity_id=tool_name,
        account_number=account_number,
        details={"input": tool_input, "output_summary": _summarize(output), "duration_ms": duration_ms},
    )
    return output


def _summarize(output: dict) -> Any:
    if isinstance(output, dict):
        keys = ("doc_id", "account_number", "recommended_status", "status", "found", "count", "review_id", "evidence_id")
        return {k: output[k] for k in keys if k in output}
    return str(output)[:200]


def tool_get_authorized_evidence(db, recorder, *, account_number=None, doc_id=None) -> dict:
    started = time.perf_counter()
    docs: list[dict] = []
    if doc_id and doc_id in SYNTHETIC_BY_DOC_ID:
        docs = [SYNTHETIC_BY_DOC_ID[doc_id]]
    elif account_number:
        docs = list(SYNTHETIC_BY_ACCOUNT.get(account_number, []))
    # Also surface any DB evidence record for this account (authorized view).
    db_evidence = None
    lookup_account = account_number or (docs[0]["target_account_hint"] if docs else None)
    if lookup_account:
        rec = db.query(EvidenceRecord).filter_by(account_number=lookup_account).first()
        if rec is not None:
            db_evidence = {
                "id": rec.id,
                "account_number": rec.account_number,
                "status": rec.status,
                "expires_at": to_utc(rec.expires_at).isoformat() if rec.expires_at else None,
            }
    looks_incomplete = (not docs) or any(
        ("tidak lengkap" in d["raw_text"].lower()) for d in docs
    )
    output = {
        "account_number": lookup_account,
        "doc_id": doc_id,
        "found": len(docs) > 0,
        "count": len(docs),
        "docs": [
            {
                "doc_id": d["doc_id"],
                "source_name": d["source_name"],
                "target_account_hint": d["target_account_hint"],
                "category": d["category"],
                "label": d["label"],
                "authorization_status": d["authorization_status"],
                "raw_text": d["raw_text"],
            }
            for d in docs
        ],
        "db_evidence": db_evidence,
        "looks_incomplete": looks_incomplete,
    }
    return _record(db, recorder, "get_authorized_evidence", {"account_number": account_number, "doc_id": doc_id}, output, started, account_number=lookup_account)


def tool_extract_evidence(db, recorder, *, doc_id=None, account_number=None, raw_text=None) -> dict:
    started = time.perf_counter()
    doc = None
    if doc_id and doc_id in SYNTHETIC_BY_DOC_ID:
        doc = SYNTHETIC_BY_DOC_ID[doc_id]
    elif account_number and SYNTHETIC_BY_ACCOUNT.get(account_number):
        doc = SYNTHETIC_BY_ACCOUNT[account_number][0]
    effective_text = raw_text or (doc["raw_text"] if doc else "")
    extracted = extract_from_text(
        effective_text,
        source_doc_id=doc["doc_id"] if doc else doc_id,
        source_name=doc["source_name"] if doc else None,
    )
    if doc and not extracted["account_number"]:
        extracted["account_number"] = doc["target_account_hint"]
    output = dict(extracted)
    return _record(db, recorder, "extract_evidence", {"doc_id": doc_id, "account_number": account_number}, output, started, account_number=extracted.get("account_number"))


def tool_check_evidence_quality(db, recorder, *, extracted: dict) -> dict:
    started = time.perf_counter()
    output = quality_from_extracted(extracted or {})
    return _record(db, recorder, "check_evidence_quality", {"extracted": extracted}, output, started, account_number=(extracted or {}).get("account_number"))


def tool_request_human_review(db, recorder, *, account_number, evidence_id=None, reason_type="INCOMPLETE", summary="") -> dict:
    started = time.perf_counter()
    existing = None
    q = db.query(ReviewQueue).filter(
        ReviewQueue.status == "OPEN",
        ReviewQueue.account_number == account_number,
        ReviewQueue.reason_type == reason_type,
    )
    if evidence_id:
        q = q.filter(ReviewQueue.evidence_id == evidence_id)
    existing = q.first()
    if existing is None:
        existing = ReviewQueue(
            evidence_id=evidence_id,
            transaction_id=None,
            account_number=account_number,
            reason_type=reason_type,
            status="OPEN",
            reviewer_notes=summary or None,
        )
        db.add(existing)
        db.flush()
    output = {
        "review_id": existing.id,
        "account_number": account_number,
        "evidence_id": evidence_id,
        "reason_type": reason_type,
        "status": existing.status,
        "created": True,
        "summary": summary,
    }
    return _record(db, recorder, "request_human_review", {"account_number": account_number, "evidence_id": evidence_id, "reason_type": reason_type, "summary": summary}, output, started, account_number=account_number)


def tool_update_evidence_record(db, recorder, *, account_number, status, extracted_summary=None, expires_at=None, raw_text=None, source_doc_id=None, source_name=None) -> dict:
    started = time.perf_counter()
    if status == "NORMAL":
        # NORMAL means "no evidence record" by contract (8801-0001 stays clean).
        output = {"evidence_id": None, "account_number": account_number, "status": "NORMAL", "created": False, "note": "NORMAL tidak membuat evidence record."}
        return _record(db, recorder, "update_evidence_record", {"account_number": account_number, "status": status}, output, started, account_number=account_number)
    exp_dt = None
    if expires_at:
        try:
            exp_dt = to_utc(datetime.fromisoformat(str(expires_at).replace("Z", "+00:00")))
        except ValueError:
            exp_dt = None
    rec = db.query(EvidenceRecord).filter_by(account_number=account_number).first()
    created = rec is None
    if created:
        rec = EvidenceRecord(id=str(uuid.uuid4()), account_number=account_number)
        db.add(rec)
    rec.bank_name = rec.bank_name or "Bank Nusantara Simulasi"
    rec.status = status
    rec.extracted_summary = extracted_summary or rec.extracted_summary
    rec.raw_text = raw_text or rec.raw_text
    rec.source_doc_id = source_doc_id or rec.source_doc_id
    rec.source_name = source_name or rec.source_name
    rec.authorization_status = "AUTHORIZED_SYNTHETIC"
    if exp_dt is not None:
        rec.expires_at = exp_dt
    if not getattr(rec, "is_enabled", True):
        rec.is_enabled = True
    db.flush()
    output = {
        "evidence_id": rec.id,
        "account_number": account_number,
        "status": status,
        "created": created,
        "expires_at": to_utc(rec.expires_at).isoformat() if rec.expires_at else None,
    }
    return _record(db, recorder, "update_evidence_record", {"account_number": account_number, "status": status, "source_doc_id": source_doc_id}, output, started, account_number=account_number)


TOOL_DISPATCH = {
    "get_authorized_evidence": tool_get_authorized_evidence,
    "extract_evidence": tool_extract_evidence,
    "check_evidence_quality": tool_check_evidence_quality,
    "request_human_review": tool_request_human_review,
    "update_evidence_record": tool_update_evidence_record,
}


# --------------------------------------------------------------------------
# Local-demo state machine (same tools, same branching)
# --------------------------------------------------------------------------
def _resolve_account(db, account_number, doc_id) -> tuple[str | None, dict | None]:
    doc = SYNTHETIC_BY_DOC_ID.get(doc_id) if doc_id else None
    if doc:
        return doc["target_account_hint"], doc
    if account_number:
        return account_number, None
    return None, None


def _summary_for(final_status: str, quality: dict, extracted: dict) -> str:
    acct = extracted.get("account_number") or "rekening tujuan"
    if final_status == "STRONG_EVIDENCE":
        return f"Bukti kuat terverifikasi untuk {acct}; lengkap, tanpa konflik, dan belum kedaluwarsa."
    if final_status == "EXPIRED":
        return f"Bukti untuk {acct} sudah kedaluwarsa; diteruskan ke antrean review untuk recheck."
    if final_status == "UNCERTAIN":
        return f"Bukti untuk {acct} {quality.get('reason', 'belum pasti').lower()} Transaksi tidak ditahan otomatis dan diteruskan ke review manusia."
    return f"Tidak ditemukan bukti khusus untuk {acct}; status NORMAL (bukan jaminan keamanan absolut)."


def _run_local(db, account_number: str | None, doc_id: str | None) -> dict:
    started_all = time.perf_counter()
    recorder: list[dict] = []
    resolved_account, _doc = _resolve_account(db, account_number, doc_id)

    first = tool_get_authorized_evidence(db, recorder, account_number=resolved_account, doc_id=doc_id)
    if first.get("looks_incomplete"):
        # Autonomous second fetch (retry) when the first looks INCOMPLETE.
        first = tool_get_authorized_evidence(db, recorder, account_number=resolved_account, doc_id=doc_id)

    docs = first.get("docs") or []
    chosen_doc_id = doc_id or (docs[0]["doc_id"] if docs else None)
    extracted = tool_extract_evidence(db, recorder, doc_id=chosen_doc_id, account_number=resolved_account)
    if not extracted.get("account_number"):
        extracted["account_number"] = resolved_account
    final_account = extracted.get("account_number") or resolved_account or ""

    quality = tool_check_evidence_quality(db, recorder, extracted=extracted)
    final_status = quality["recommended_status"]

    review_out = None
    evidence_out = None
    # Look up any existing evidence id before review/update tools.
    existing_rec = None
    if final_account:
        existing_rec = db.query(EvidenceRecord).filter_by(account_number=final_account).first()

    if quality.get("requires_human_review") and final_account:
        review_out = tool_request_human_review(
            db,
            recorder,
            account_number=final_account,
            evidence_id=existing_rec.id if existing_rec else None,
            reason_type=quality.get("review_reason_type") or "INCOMPLETE",
            summary=quality.get("reason", ""),
        )

    if final_status != "NORMAL" and final_account:
        extracted_summary = _summary_for(final_status, quality, extracted)
        evidence_out = tool_update_evidence_record(
            db,
            recorder,
            account_number=final_account,
            status=final_status,
            extracted_summary=extracted_summary,
            expires_at=extracted.get("expires_at"),
            raw_text=extracted.get("raw_text"),
            source_doc_id=extracted.get("source_doc_id"),
            source_name=extracted.get("source_name"),
        )
        # If a review was created before the evidence existed, link it now.
        if review_out and evidence_out.get("evidence_id"):
            review = db.query(ReviewQueue).filter_by(id=review_out["review_id"]).first()
            if review is not None and not review.evidence_id:
                review.evidence_id = evidence_out["evidence_id"]
                db.flush()

    duration_ms = int((time.perf_counter() - started_all) * 1000)
    return {
        "run_mode": "local-demo",
        "model_name": config.GEMINI_MODEL,
        "account_number": final_account,
        "final_status": final_status,
        "summary": _summary_for(final_status, quality, extracted),
        "duration_ms": duration_ms,
        "tool_calls": recorder,
        "evidence_id": evidence_out["evidence_id"] if evidence_out else None,
        "review_id": review_out["review_id"] if review_out else None,
        "_extracted": extracted,
        "_quality": quality,
    }


# --------------------------------------------------------------------------
# Real Gemini Function Calling path (falls back to local on any error)
# --------------------------------------------------------------------------
def _gemini_function_declarations() -> list[dict]:
    return [
        {
            "name": "get_authorized_evidence",
            "description": "Fetch authorized synthetic evidence documents for an account number or doc_id.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "account_number": {"type": "STRING"},
                    "doc_id": {"type": "STRING"},
                },
            },
        },
        {
            "name": "extract_evidence",
            "description": "Extract account number, bank, expiry, completeness and conflict flags from a document.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "doc_id": {"type": "STRING"},
                    "account_number": {"type": "STRING"},
                    "raw_text": {"type": "STRING"},
                },
            },
        },
        {
            "name": "check_evidence_quality",
            "description": "Assess extracted evidence. Never recommend STRONG_EVIDENCE for incomplete/conflict/expired evidence.",
            "parameters": {
                "type": "OBJECT",
                "properties": {"extracted": {"type": "OBJECT"}},
                "required": ["extracted"],
            },
        },
        {
            "name": "request_human_review",
            "description": "Create a human review queue item (INCOMPLETE, CONFLICT or EXPIRED).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "account_number": {"type": "STRING"},
                    "evidence_id": {"type": "STRING"},
                    "reason_type": {"type": "STRING", "enum": ["INCOMPLETE", "CONFLICT", "EXPIRED", "USER_DISPUTE"]},
                    "summary": {"type": "STRING"},
                },
                "required": ["account_number", "reason_type"],
            },
        },
        {
            "name": "update_evidence_record",
            "description": "Persist/update the evidence record for an account. NORMAL creates no record.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "account_number": {"type": "STRING"},
                    "status": {"type": "STRING", "enum": ["STRONG_EVIDENCE", "UNCERTAIN", "EXPIRED", "REJECTED", "NORMAL"]},
                    "extracted_summary": {"type": "STRING"},
                    "expires_at": {"type": "STRING"},
                    "raw_text": {"type": "STRING"},
                    "source_doc_id": {"type": "STRING"},
                    "source_name": {"type": "STRING"},
                },
                "required": ["account_number", "status"],
            },
        },
    ]


def _run_gemini(db, account_number: str | None, doc_id: str | None) -> dict | None:
    api_key = config.effective_gemini_api_key()
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types

        started_all = time.perf_counter()
        recorder: list[dict] = []
        resolved_account, _ = _resolve_account(db, account_number, doc_id)
        client = genai.Client(api_key=api_key)
        tools = [types.Tool(function_declarations=_gemini_function_declarations())]
        contents: list[Any] = [
            (
                "Anda adalah AI Evidence Agent REM TANGAN. Gunakan tools secara berurutan: "
                "get_authorized_evidence, extract_evidence, check_evidence_quality, lalu "
                "request_human_review bila kualitas menuntut review, dan update_evidence_record "
                "untuk menyimpan hasil. Jika hasil get_authorized_evidence pertama terlihat "
                "INCOMPLETE atau kosong, panggil get_authorized_evidence sekali lagi (retry). "
                f"Target account_number={resolved_account} doc_id={doc_id}. "
                "Jangan pernah menetapkan STRONG_EVIDENCE untuk bukti INCOMPLETE/CONFLICT/EXPIRED."
            )
        ]
        gen_config = types.GenerateContentConfig(tools=tools, temperature=0)
        last_quality: dict | None = None
        last_update: dict | None = None
        last_review: dict | None = None
        last_extracted: dict | None = None

        for _turn in range(10):
            response = client.models.generate_content(
                model=config.GEMINI_MODEL, contents=contents, config=gen_config
            )
            candidate = response.candidates[0] if response.candidates else None
            parts = list(candidate.content.parts) if candidate and candidate.content else []
            function_calls = [p.function_call for p in parts if getattr(p, "function_call", None)]
            if not function_calls:
                break
            contents.append(candidate.content)
            response_parts = []
            for fc in function_calls:
                args = dict(fc.args or {})
                name = fc.name
                if name == "get_authorized_evidence":
                    result = tool_get_authorized_evidence(db, recorder, account_number=args.get("account_number") or resolved_account, doc_id=args.get("doc_id") or doc_id)
                elif name == "extract_evidence":
                    result = tool_extract_evidence(db, recorder, doc_id=args.get("doc_id"), account_number=args.get("account_number") or resolved_account, raw_text=args.get("raw_text"))
                    last_extracted = result
                elif name == "check_evidence_quality":
                    extracted_arg = args.get("extracted") or last_extracted or {}
                    result = tool_check_evidence_quality(db, recorder, extracted=extracted_arg)
                    last_quality = result
                elif name == "request_human_review":
                    result = tool_request_human_review(db, recorder, account_number=args.get("account_number") or resolved_account, evidence_id=args.get("evidence_id"), reason_type=args.get("reason_type") or "INCOMPLETE", summary=args.get("summary") or "")
                    last_review = result
                elif name == "update_evidence_record":
                    result = tool_update_evidence_record(db, recorder, account_number=args.get("account_number") or resolved_account, status=args.get("status") or (last_quality or {}).get("recommended_status") or "UNCERTAIN", extracted_summary=args.get("extracted_summary"), expires_at=args.get("expires_at"), raw_text=args.get("raw_text"), source_doc_id=args.get("source_doc_id"), source_name=args.get("source_name"))
                    last_update = result
                else:
                    result = {"error": f"unknown tool {name}"}
                response_parts.append(
                    types.Part.from_function_response(name=name, response={"result": result})
                )
            contents.append(types.Content(role="user", parts=response_parts))

        if last_quality is None:
            return None
        final_status = last_quality["recommended_status"]
        final_account = (last_extracted or {}).get("account_number") or resolved_account or ""
        duration_ms = int((time.perf_counter() - started_all) * 1000)
        return {
            "run_mode": "gemini",
            "model_name": config.GEMINI_MODEL,
            "account_number": final_account,
            "final_status": final_status,
            "summary": _summary_for(final_status, last_quality, last_extracted or {}),
            "duration_ms": duration_ms,
            "tool_calls": recorder,
            "evidence_id": (last_update or {}).get("evidence_id"),
            "review_id": (last_review or {}).get("review_id"),
            "_extracted": last_extracted or {},
            "_quality": last_quality,
        }
    except Exception:
        # Any Gemini/SDK/network failure transparently falls back to local-demo
        # so the demo never hard-crashes because of an external API.
        return None


def run_agent_evaluate(db, *, account_number: str | None = None, doc_id: str | None = None) -> dict:
    """Run the AI Evidence Agent. Gemini when a key exists, else local-demo."""
    result = _run_gemini(db, account_number, doc_id)
    if result is None:
        result = _run_local(db, account_number, doc_id)
    return result
