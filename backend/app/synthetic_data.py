"""Curated labeled synthetic documents for REM TANGAN.

ZERO real bank or personal data: every name, account number, bank and
document below is entirely fictional and created for this demo only.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

AUTHORIZED_SYNTHETIC = "AUTHORIZED_SYNTHETIC"


def _dt(days: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=days)


# --------------------------------------------------------------------------
# Demo accounts (UI quick-copy cards) — exact scenarios from API_CONTRACT.md
# --------------------------------------------------------------------------
DEMO_ACCOUNTS: list[dict] = [
    {
        "account_number": "8801-0001",
        "bank_name": "Bank Nusantara Simulasi",
        "holder_name": "Sinta Maharani (fiktif)",
        "scenario": "NORMAL",
        "description": "Tidak ada bukti. Transfer selesai seketika dengan catatan bukan jaminan keamanan.",
    },
    {
        "account_number": "8801-0002",
        "bank_name": "Bank Nusantara Simulasi",
        "holder_name": "Dewi Lestari (fiktif)",
        "scenario": "BELUM_PASTI",
        "description": "Dokumen tidak lengkap/UNCERTAIN. Tidak ditahan otomatis, masuk antrean review.",
    },
    {
        "account_number": "8801-0003",
        "bank_name": "Bank Nusantara Simulasi",
        "holder_name": "Rudi Hartono (fiktif)",
        "scenario": "BUKTI_KUAT",
        "description": "STRONG_EVIDENCE valid. Transaksi ditahan (HELD), saldo tidak berubah.",
    },
    {
        "account_number": "8801-0004",
        "bank_name": "Bank Nusantara Simulasi",
        "holder_name": "Ahmad Fauzi (fiktif)",
        "scenario": "KEDALUWARSA",
        "description": "Bukti EXPIRED. Tidak ditahan, transfer selesai dan memicu recheck.",
    },
]


# --------------------------------------------------------------------------
# Initial demo evidence seed (used by db.init_db_and_seed)
# 8801-0001 intentionally has NO record (= NORMAL).
# --------------------------------------------------------------------------
DEMO_EVIDENCE_SEED: list[dict] = [
    {
        "id": "ev-8801-0002",
        "account_number": "8801-0002",
        "bank_name": "Bank Nusantara Simulasi",
        "status": "UNCERTAIN",
        "extracted_summary": "Dokumen tidak lengkap: bukti transfer/rekening koran tujuan belum lengkap sehingga status bukti UNCERTAIN.",
        "raw_text": (
            "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0002. "
            "Bank: Bank Nusantara Simulasi. Status kelengkapan: TIDAK LENGKAP - "
            "lampiran rekening koran tidak disertakan. Tanggal berlaku sampai: 2028-06-30."
        ),
        "source_doc_id": "SYN-0002",
        "source_name": "Dokumen sintetis demo UNCERTAIN untuk 8801-0002 (fiktif)",
        "expires_at": lambda: _dt(30),
        "review_reason_type": "INCOMPLETE",
    },
    {
        "id": "ev-8801-0003",
        "account_number": "8801-0003",
        "bank_name": "Bank Nusantara Simulasi",
        "status": "STRONG_EVIDENCE",
        "extracted_summary": "Bukti kuat valid untuk rekening tujuan 8801-0003, belum kedaluwarsa.",
        "raw_text": (
            "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0003. "
            "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
            "Tanggal kedaluwarsa: 2028-12-31."
        ),
        "source_doc_id": "SYN-0003",
        "source_name": "Dokumen sintetis demo STRONG_EVIDENCE untuk 8801-0003 (fiktif)",
        "expires_at": lambda: _dt(30),
        "review_reason_type": None,
    },
    {
        "id": "ev-8801-0004",
        "account_number": "8801-0004",
        "bank_name": "Bank Nusantara Simulasi",
        "status": "EXPIRED",
        "extracted_summary": "Bukti kedaluwarsa untuk rekening tujuan 8801-0004, melewati tanggal kedaluwarsa.",
        "raw_text": (
            "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0004. "
            "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
            "Bukti ini telah kedaluwarsa pada 2024-01-31."
        ),
        "source_doc_id": "SYN-0004",
        "source_name": "Dokumen sintetis demo EXPIRED untuk 8801-0004 (fiktif)",
        "expires_at": lambda: _dt(-5),
        "review_reason_type": "EXPIRED",
    },
]


# --------------------------------------------------------------------------
# 18 curated labeled synthetic documents.
# Categories: valid(4) incomplete(4) conflict(4) expired(3) normal(3)
# The raw_text intentionally contains explicit markers (LENGKAP / TIDAK
# LENGKAP / KONFLIK / telah kedaluwarsa + ISO date / tidak ada bukti)
# that the local deterministic extractor can parse.
# --------------------------------------------------------------------------
def _doc(doc_id, account, category, label, published_at, body, bank="Bank Nusantara Simulasi"):
    return {
        "doc_id": doc_id,
        "source_name": f"Dokumen sintetis {doc_id} (fiktif) - {category}",
        "published_at": published_at,
        "target_account_hint": account,
        "bank_hint": bank,
        "category": category,
        "label": label,
        "raw_text": body,
        "authorization_status": AUTHORIZED_SYNTHETIC,
    }


SYNTHETIC_SOURCES: list[dict] = [
    # --- NORMAL (3) -------------------------------------------------------
    _doc(
        "SYN-0001", "8801-0001", "normal", "NORMAL", "2026-01-05T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0001. "
        "Bank: Bank Nusantara Simulasi. Hasil penelusuran: tidak ditemukan bukti "
        "khusus untuk rekening ini. Tidak ada bukti yang menghalangi transfer.",
    ),
    _doc(
        "SYN-0017", "8801-0017", "normal", "NORMAL", "2026-02-11T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0017. "
        "Bank: Bank Nusantara Simulasi. Hasil penelusuran: tidak ditemukan bukti "
        "khusus untuk rekening ini. Tidak ada bukti yang menghalangi transfer.",
    ),
    _doc(
        "SYN-0018", "8801-0018", "normal", "NORMAL", "2026-03-03T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0018. "
        "Bank: Bank Nusantara Simulasi. Hasil penelusuran: tidak ditemukan bukti "
        "khusus untuk rekening ini. Tidak ada bukti yang menghalangi transfer.",
    ),
    # --- VALID / STRONG_EVIDENCE (4) --------------------------------------
    _doc(
        "SYN-0003", "8801-0003", "valid", "STRONG_EVIDENCE", "2026-01-20T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0003. "
        "Bank: Bank Nusantara Simulasi. Nama pemegang (fiktif): Rudi Hartono. "
        "Status kelengkapan: LENGKAP. Lampiran: rekening koran dan identitas "
        "terverifikasi terlampir. Tanggal kedaluwarsa: 2028-12-31.",
    ),
    _doc(
        "SYN-0010", "8801-0010", "valid", "STRONG_EVIDENCE", "2026-02-01T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0010. "
        "Bank: Bank Nusantara Simulasi. Nama pemegang (fiktif): Maya Putri. "
        "Status kelengkapan: LENGKAP. Lampiran terverifikasi lengkap. "
        "Tanggal kedaluwarsa: 2028-06-30.",
    ),
    _doc(
        "SYN-0011", "8801-0011", "valid", "STRONG_EVIDENCE", "2026-02-15T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0011. "
        "Bank: Bank Nusantara Simulasi. Nama pemegang (fiktif): Andi Pratama. "
        "Status kelengkapan: LENGKAP. Lampiran terverifikasi lengkap. "
        "Tanggal kedaluwarsa: 2027-12-31.",
    ),
    _doc(
        "SYN-0012", "8801-0012", "valid", "STRONG_EVIDENCE", "2026-04-01T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0012. "
        "Bank: Bank Nusantara Simulasi. Nama pemegang (fiktif): Lina Anggraini. "
        "Status kelengkapan: LENGKAP. Lampiran terverifikasi lengkap. "
        "Tanggal kedaluwarsa: 2029-03-31.",
    ),
    # --- INCOMPLETE / UNCERTAIN (4) ---------------------------------------
    _doc(
        "SYN-0002", "8801-0002", "incomplete", "UNCERTAIN_INCOMPLETE", "2026-01-12T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0002. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: TIDAK LENGKAP - "
        "lampiran rekening koran tidak disertakan dan identitas belum terverifikasi. "
        "Tanggal berlaku sampai: 2028-06-30.",
    ),
    _doc(
        "SYN-0013", "8801-0013", "incomplete", "UNCERTAIN_INCOMPLETE", "2026-03-10T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0013. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: TIDAK LENGKAP - "
        "bukti pendukung hilang, hanya satu lampiran tersedia. "
        "Tanggal berlaku sampai: 2028-01-31.",
    ),
    _doc(
        "SYN-0014", "8801-0014", "incomplete", "UNCERTAIN_INCOMPLETE", "2026-03-22T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0014. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: TIDAK LENGKAP - "
        "halaman kedua dokumen tidak ada. Tanggal berlaku sampai: 2028-05-31.",
    ),
    _doc(
        "SYN-0015", "8801-0015", "incomplete", "UNCERTAIN_INCOMPLETE", "2026-05-02T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0015. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: TIDAK LENGKAP - "
        "salinan identitas buram dan tidak terbaca. Tanggal berlaku sampai: 2028-09-30.",
    ),
    # --- CONFLICT / UNCERTAIN (4) -----------------------------------------
    _doc(
        "SYN-0016", "8801-0016", "conflict", "UNCERTAIN_CONFLICT", "2026-02-20T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0016. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "KONFLIK: nama pemegang pada dokumen berbeda dengan basis data demo. "
        "Tanggal kedaluwarsa: 2028-12-31.",
    ),
    _doc(
        "SYN-0019", "8801-0019", "conflict", "UNCERTAIN_CONFLICT", "2026-04-14T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0019. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "KONFLIK: nomor rekening pada dua lampiran berbeda satu sama lain. "
        "Tanggal kedaluwarsa: 2028-04-30.",
    ),
    _doc(
        "SYN-0020", "8801-0020", "conflict", "UNCERTAIN_CONFLICT", "2026-05-19T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0020. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "KONFLIK: nama bank pada kop dokumen berbeda dengan bank_hint. "
        "Tanggal kedaluwarsa: 2028-11-30.",
    ),
    _doc(
        "SYN-0021", "8801-0021", "conflict", "UNCERTAIN_CONFLICT", "2026-06-08T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0021. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "KONFLIK: tanggal transaksi pada bukti berbeda dari catatan rekening. "
        "Tanggal kedaluwarsa: 2028-02-29.",
    ),
    # --- EXPIRED (3) --------------------------------------------------------
    _doc(
        "SYN-0004", "8801-0004", "expired", "EXPIRED", "2025-12-01T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0004. "
        "Bank: Bank Nusantara Simulasi. Nama pemegang (fiktif): Ahmad Fauzi. "
        "Status kelengkapan: LENGKAP. Bukti ini telah kedaluwarsa pada 2024-01-31.",
    ),
    _doc(
        "SYN-0022", "8801-0022", "expired", "EXPIRED", "2025-11-11T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0022. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "Bukti ini telah kedaluwarsa pada 2025-06-30.",
    ),
    _doc(
        "SYN-0023", "8801-0023", "expired", "EXPIRED", "2025-10-05T09:00:00+00:00",
        "DOKUMEN SINTETIS (FIKTIF). Nomor rekening tujuan: 8801-0023. "
        "Bank: Bank Nusantara Simulasi. Status kelengkapan: LENGKAP. "
        "Bukti ini telah kedaluwarsa pada 2023-12-31.",
    ),
]

# Convenience lookup by doc_id / account hint.
SYNTHETIC_BY_DOC_ID: dict[str, dict] = {d["doc_id"]: d for d in SYNTHETIC_SOURCES}
SYNTHETIC_BY_ACCOUNT: dict[str, list[dict]] = {}
for _d in SYNTHETIC_SOURCES:
    SYNTHETIC_BY_ACCOUNT.setdefault(_d["target_account_hint"], []).append(_d)


def expected_status_for_label(label: str) -> str:
    """Map a synthetic doc label to the expected agent final_status."""
    if label == "STRONG_EVIDENCE":
        return "STRONG_EVIDENCE"
    if label == "EXPIRED":
        return "EXPIRED"
    if label == "NORMAL":
        return "NORMAL"
    return "UNCERTAIN"
