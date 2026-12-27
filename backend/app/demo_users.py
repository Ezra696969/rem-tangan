"""Akun contoh untuk demo. Semua nama, email, nomor, dan kata sandi di sini fiktif.

Kata sandinya sengaja terbuka karena ditampilkan di halaman masuk, supaya juri bisa
langsung mencoba. Jangan pernah menaruh akun sungguhan di berkas ini.
"""
from __future__ import annotations

BANK = "Bank Nusantara Simulasi"

DEMO_USERS: list[dict] = [
    {
        "id": "user-budi-001",
        "name": "Budi Santoso",
        "email": "budi.santoso@example.test",
        "password": "budi-demo-2026",
        "role": "END_USER",
        "note": "Perlindungan menyala",
        "account": {"id": "acct-sender-001", "number": "1001-9900-01", "balance": 5_000_000},
        "protection": {"id": "prot-budi-001", "enabled": True},
        "history": [],
    },
    {
        "id": "user-rani-002",
        "name": "Rani Puspita",
        "email": "rani.puspita@example.test",
        "password": "rani-demo-2026",
        "role": "END_USER",
        "note": "Perlindungan mati",
        "account": {"id": "acct-sender-002", "number": "1001-9900-02", "balance": 2_750_000},
        "protection": {"id": "prot-rani-002", "enabled": False},
        # Transfer lama supaya riwayatnya tidak kosong. Saldo di atas sudah memperhitungkannya.
        "history": [
            {"id": "txn-rani-1", "target": "8801-0001", "bank": BANK, "amount": 185_000, "note": "Katering rapat RT", "days_ago": 6},
            {"id": "txn-rani-2", "target": "ID-SIM-2003", "bank": "QRIS (simulasi)", "amount": 42_000, "note": "Kopi", "days_ago": 3},
            {"id": "txn-rani-3", "target": "8801-0007", "bank": BANK, "amount": 300_000, "note": "Patungan kado", "days_ago": 1},
        ],
    },
    {
        "id": "user-arif-003",
        "name": "Arif Nugroho",
        "email": "arif.nugroho@example.test",
        "password": "arif-demo-2026",
        "role": "ADMIN",
        "note": "Memeriksa bukti dan memutuskan",
        "account": None,
        "protection": None,
        "history": [],
    },
]
