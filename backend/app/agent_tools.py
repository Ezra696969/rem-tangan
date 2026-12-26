"""Alat yang boleh dipakai agen, dan pengecekan atas jawabannya.

Satu objek `Investigation` mewakili satu penyelidikan. Semua hasil ditampung di
memori dulu. Basis data baru ditulis setelah penyelidikan selesai (lihat
`agent.py`), supaya transfer pengguna tidak ikut menunggu jawaban Gemini.

Aturan yang dijaga kode, bukan AI:
  1. AI hanya boleh mengutip halaman yang benar-benar sudah dibacanya.
  2. Kutipan harus ada persis di halaman itu.
  3. "Kemungkinan besar penampung" butuh minimal dua halaman berbeda yang masih
     baru dan memuat nomor tujuan. Kalau kurang, diturunkan jadi "belum jelas".
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime
from typing import Any

from app.db import AgentProposal, EvidenceRecord, to_utc, utcnow
from app.synthetic_data import SYNTHETIC_BY_DOC_ID, SYNTHETIC_SOURCES, TARGET_BY_DESTINATION

LIKELY = "LIKELY_DEPOSIT"
UNCLEAR = "UNCLEAR"
NO_EVIDENCE = "NO_EVIDENCE"

MIN_SUPPORTING_PAGES = 2
MAX_PAGE_AGE_DAYS = 180
MIN_QUOTE_LENGTH = 8

# Status yang hanya bisa ditetapkan manusia.
HUMAN_DECIDED = ("STRONG_EVIDENCE", "REJECTED")

_BANK_RE = re.compile(r"(?<!\d)(\d{4})[ .\-]?(\d{4})(?!\d)")
_QRIS_RE = re.compile(r"\bID[ \-]?SIM[ \-]?(\d{4})(?!\d)", re.IGNORECASE)


# --------------------------------------------------------------------------
# Pembantu teks
# --------------------------------------------------------------------------
def find_destinations(text: str) -> list[str]:
    """Semua nomor rekening / ID merchant di teks, dalam bentuk baku."""
    found = [f"{a}-{b}" for a, b in _BANK_RE.findall(text or "")]
    found += [f"ID-SIM-{n}" for n in _QRIS_RE.findall(text or "")]
    return list(dict.fromkeys(found))


def normalize_destination(text: str | None) -> str | None:
    """'8801 0003' -> '8801-0003'. None kalau bukan tepat satu tujuan."""
    found = find_destinations(text or "")
    return found[0] if len(found) == 1 else None


def destination_type(destination: str) -> str:
    return "QRIS_MERCHANT" if destination.startswith("ID-SIM-") else "BANK_ACCOUNT"


def _squash(text: str) -> str:
    return " ".join((text or "").casefold().split())


def page_age_days(page: dict) -> int:
    published = to_utc(datetime.fromisoformat(page["published_at"]))
    return max(0, (utcnow() - published).days)  # type: ignore[operator]


def latest_record(db, destination: str) -> EvidenceRecord | None:
    return (
        db.query(EvidenceRecord)
        .filter_by(account_number=destination)
        .order_by(EvidenceRecord.created_at.desc())
        .first()
    )


def previously_cited_docs(db, destination: str) -> set[str]:
    docs: set[str] = set()
    for row in db.query(AgentProposal).filter_by(destination=destination).all():
        docs.update(c["doc_id"] for c in json.loads(row.citations or "[]"))
    return docs


# --------------------------------------------------------------------------
# Penyelidikan
# --------------------------------------------------------------------------
class Investigation:
    def __init__(self, db, *, target: str | None = None, start_doc: str | None = None):
        self.db = db
        self.target = target
        self.start_doc = start_doc
        self.steps: list[dict] = []
        self.read_docs: set[str] = set()
        self.searched = False
        self.proposals: dict[str, dict] = {}
        self.no_evidence_reason: str | None = None

    @property
    def concluded(self) -> bool:
        return bool(self.proposals) or self.no_evidence_reason is not None

    def call(self, name: str, args: dict[str, Any]) -> dict:
        """Jalankan satu alat dan catat input, output, serta lamanya."""
        started = time.perf_counter()
        tool = _TOOLS.get(name)
        if tool is None:
            output: dict = {"error": f"Alat {name} tidak ada."}
        else:
            try:
                output = tool(self, **args)
            except TypeError:
                output = {"error": "Isian alat tidak sesuai. Periksa lagi nama dan jenis isiannya."}
        self.steps.append(
            {
                "step": len(self.steps) + 1,
                "tool_name": name,
                "input": args,
                "output": output,
                "duration_ms": int((time.perf_counter() - started) * 1000),
            }
        )
        return output

    # -- 1 -----------------------------------------------------------------
    def search_pages(self, query: str) -> dict:
        self.searched = True
        wanted = normalize_destination(query)
        words = _squash(query).split()
        results = []
        for page in SYNTHETIC_SOURCES:
            text = f"{page['title']}\n{page['raw_text']}"
            if wanted:
                hit = wanted in find_destinations(text)
            else:
                hit = bool(words) and all(w in text.casefold() for w in words)
            if hit:
                results.append(
                    {
                        "doc_id": page["doc_id"],
                        "title": page["title"],
                        "age_days": page_age_days(page),
                        "snippet": " ".join(page["raw_text"].split())[:120],
                    }
                )
        return {"query": query, "count": len(results), "results": results}

    # -- 2 -----------------------------------------------------------------
    def read_page(self, doc_id: str) -> dict:
        page = SYNTHETIC_BY_DOC_ID.get(doc_id)
        if page is None:
            return {"error": f"Halaman {doc_id} tidak ditemukan."}
        self.read_docs.add(doc_id)
        return {
            "doc_id": doc_id,
            "title": page["title"],
            "age_days": page_age_days(page),
            "content": page["raw_text"],
        }

    # -- 3 -----------------------------------------------------------------
    def check_past_decisions(self, destination: str) -> dict:
        dest = normalize_destination(destination)
        if dest is None:
            return {"error": "Tulis satu nomor rekening atau satu ID merchant."}
        record = latest_record(self.db, dest)
        if record is None:
            return {"destination": dest, "found": False}
        return {
            "destination": dest,
            "found": True,
            "status": record.status,
            "decided_by_human": record.status in HUMAN_DECIDED,
            "note": record.extracted_summary,
            "pages_already_reviewed": sorted(previously_cited_docs(self.db, dest)),
        }

    # -- 4 -----------------------------------------------------------------
    def propose_destination(
        self,
        destination: str,
        verdict: str,
        reasoning: str,
        citations: list[dict],
        holder_name: str = "",
    ) -> dict:
        dest = normalize_destination(destination)
        errors: list[str] = []
        if dest is None:
            errors.append("destination harus satu nomor rekening atau satu ID merchant.")
        elif self.target and dest != self.target:
            errors.append(f"Penyelidikan ini hanya untuk {self.target}.")
        if verdict not in (LIKELY, UNCLEAR):
            errors.append(f"verdict harus {LIKELY} atau {UNCLEAR}.")
        if not (reasoning or "").strip():
            errors.append("reasoning wajib diisi.")

        checked: list[dict] = []
        for item in citations or []:
            doc_id = str((item or {}).get("doc_id", ""))
            quote = str((item or {}).get("quote", "")).strip()
            page = SYNTHETIC_BY_DOC_ID.get(doc_id)
            if page is None or doc_id not in self.read_docs:
                errors.append(f"{doc_id or 'Halaman tanpa ID'} belum pernah dibaca, jadi tidak boleh dikutip.")
            elif len(quote) < MIN_QUOTE_LENGTH or _squash(quote) not in _squash(page["raw_text"]):
                errors.append(f"Kutipan dari {doc_id} tidak ditemukan persis di halamannya.")
            else:
                checked.append({"doc_id": doc_id, "quote": quote})
        if not checked and not errors:
            errors.append("Sertakan minimal satu kutipan.")
        if dest and checked and not any(
            dest in find_destinations(SYNTHETIC_BY_DOC_ID[c["doc_id"]]["raw_text"]) for c in checked
        ):
            errors.append(f"Tidak satu pun halaman yang dikutip memuat {dest}.")
        if errors:
            return {"accepted": False, "errors": errors}

        supporting = {
            c["doc_id"]
            for c in checked
            if dest in find_destinations(c["quote"])
            and page_age_days(SYNTHETIC_BY_DOC_ID[c["doc_id"]]) <= MAX_PAGE_AGE_DAYS
        }
        downgrade = None
        if verdict == LIKELY and len(supporting) < MIN_SUPPORTING_PAGES:
            verdict = UNCLEAR
            downgrade = (
                f"Diturunkan sistem: baru {len(supporting)} halaman baru yang memuat tujuan ini, "
                f"minimal {MIN_SUPPORTING_PAGES}."
            )
        known = TARGET_BY_DESTINATION.get(dest, {})  # type: ignore[arg-type]
        self.proposals[dest] = {  # type: ignore[index]
            "destination": dest,
            "destination_type": destination_type(dest),  # type: ignore[arg-type]
            "holder_name": (holder_name or known.get("name") or "").strip() or None,
            "verdict": verdict,
            "reasoning": reasoning.strip(),
            "citations": checked,
            "downgrade_reason": downgrade,
        }
        return {
            "accepted": True,
            "destination": dest,
            "verdict": verdict,
            "supporting_pages": sorted(supporting),
            "downgrade_reason": downgrade,
            "next": "Menunggu keputusan peninjau. Transfer belum ditahan.",
        }

    # -- 5 -----------------------------------------------------------------
    def finish_without_proposal(self, reason: str) -> dict:
        if not self.searched and not self.read_docs:
            return {"accepted": False, "errors": ["Cari atau baca halaman dulu sebelum menyimpulkan."]}
        if not (reason or "").strip():
            return {"accepted": False, "errors": ["reason wajib diisi."]}
        self.no_evidence_reason = reason.strip()
        return {"accepted": True, "verdict": NO_EVIDENCE}


_TOOLS = {
    "search_pages": Investigation.search_pages,
    "read_page": Investigation.read_page,
    "check_past_decisions": Investigation.check_past_decisions,
    "propose_destination": Investigation.propose_destination,
    "finish_without_proposal": Investigation.finish_without_proposal,
}


# --------------------------------------------------------------------------
# Penjelasan alat untuk Gemini
# --------------------------------------------------------------------------
def _schema(properties: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": properties, "required": required}


TOOL_DECLARATIONS: list[dict] = [
    {
        "name": "search_pages",
        "description": "Cari halaman tersimpan yang memuat nomor rekening, ID merchant, nama, atau merek tertentu.",
        "parameters_json_schema": _schema(
            {"query": {"type": "string", "description": "Satu nomor, ID merchant, nama, atau merek."}}, ["query"]
        ),
    },
    {
        "name": "read_page",
        "description": "Baca isi lengkap satu halaman. Halaman harus dibaca sebelum boleh dikutip.",
        "parameters_json_schema": _schema({"doc_id": {"type": "string"}}, ["doc_id"]),
    },
    {
        "name": "check_past_decisions",
        "description": "Lihat apakah peninjau manusia sudah pernah memutuskan tujuan ini, dan halaman apa yang sudah diperiksa.",
        "parameters_json_schema": _schema({"destination": {"type": "string"}}, ["destination"]),
    },
    {
        "name": "propose_destination",
        "description": "Usulkan satu tujuan uang ke peninjau manusia. Ini hanya usulan dan tidak menahan transfer.",
        "parameters_json_schema": _schema(
            {
                "destination": {"type": "string", "description": "Nomor rekening atau ID merchant (NMID)."},
                "holder_name": {"type": "string", "description": "Nama pemilik rekening atau merchant."},
                "verdict": {"type": "string", "enum": [LIKELY, UNCLEAR]},
                "reasoning": {"type": "string", "description": "Alasan singkat dalam bahasa Indonesia sederhana, 1-3 kalimat."},
                "citations": {
                    "type": "array",
                    "items": _schema(
                        {
                            "doc_id": {"type": "string"},
                            "quote": {"type": "string", "description": "Salinan persis dari halaman, usahakan memuat nomor tujuan."},
                        },
                        ["doc_id", "quote"],
                    ),
                },
            },
            ["destination", "verdict", "reasoning", "citations"],
        ),
    },
    {
        "name": "finish_without_proposal",
        "description": "Akhiri penyelidikan karena tidak ada bukti bahwa tujuan ini menampung deposit judi.",
        "parameters_json_schema": _schema({"reason": {"type": "string"}}, ["reason"]),
    },
]
