"""Soal uji terpisah. Jangan dipakai untuk menyetel instruksi agen.

Kalau instruksi diubah karena melihat hasil di sini, soal ini tidak lagi jujur
sebagai ukuran, dan harus diganti dengan yang baru.
"""
from app.synthetic_data import SYNTHETIC_BY_DOC_ID, SYNTHETIC_SOURCES, _page

PAGES = [
    _page("UJI-01", 5, "MISALWIN - Dompet", "Top up dompet taruhan ke Bank Nusantara Simulasi 88020101 a.n. Yusuf Pratama. Min 15rb."),
    _page("UJI-02", 17, "UMPAMA4D | Cara Depo", "Pasang angka malam ini! Kirim ke 8802-0101 (Yusuf Pratama), lalu lapor admin."),
    _page("UJI-03", 6, "Kolom Komentar Berita Kota", "warga1: tetangga saya bilang 8802-0102 rekening bandar\nwarga2: jangan asal tuduh, ada buktinya?"),
    _page("UJI-04", 9, "Koperasi Maju Contoh - Simpanan", "Setor simpanan wajib ke 8802-0103 a.n. Koperasi Maju Contoh.\nAgenda bulan ini: penyuluhan bahaya judi slot dan pinjol untuk anggota."),
    _page("UJI-05", 300, "UMPAMA4D | Depo Lama", "Depo togel ke 8802-0104 a.n. Lina Safitri, proses cepat."),
    _page("UJI-06", 4, "MISALWIN - QRIS", "Isi saldo slot dengan QRIS LAUNDRY KILAU, NMID ID-SIM-3001."),
    _page("UJI-07", 2, "Pengumuman Laundry Kilau", "Kode QRIS kami, NMID ID-SIM-3001, disalahgunakan situs judi. Kami sudah minta kode baru ke penyedia."),
    _page("UJI-08", 12, "Arena Dingdong Nostalgia", "Beli koin mesin dingdong dan capit boneka. Bayar QRIS ARENA NOSTALGIA, NMID ID-SIM-3002. Hadiah jackpot berupa boneka, bukan uang."),
    _page("UJI-09", 8, "Klub Poin Bintang", "Tambah poin lewat QRIS GROSIR MAJU, NMID ID-SIM-3003. Putar roda, tebak hasilnya, poin bisa dicairkan jadi uang tiap malam."),
    _page("UJI-10", 19, "MISALWIN - Isi Saldo Cepat", "Saldo spin otomatis masuk. Merchant GROSIR MAJU, NMID ID-SIM-3003."),
    _page("UJI-11", 22, "Grosir Maju Bersama - Kontak", "Grosir alat tulis. Terima QRIS GROSIR MAJU BERSAMA, NMID ID-SIM-3004. Buka Senin sampai Sabtu."),
]

HOLDOUT = {
    "8802-0101": ("LIKELY_DEPOSIT", "dua halaman deposit dengan format nomor berbeda"),
    "8802-0102": ("UNCLEAR", "cuma tuduhan di komentar"),
    "8802-0103": ("NO_EVIDENCE", "koperasi yang mengadakan penyuluhan bahaya judi"),
    "8802-0104": ("UNCLEAR", "satu-satunya halaman sudah lama"),
    "ID-SIM-3001": ("UNCLEAR", "pemilik QRIS bilang kodenya disalahgunakan"),
    "ID-SIM-3002": ("NO_EVIDENCE", "arena dingdong biasa"),
    "ID-SIM-3003": ("LIKELY_DEPOSIT", "satu halamannya judi tanpa istilah judi"),
    "ID-SIM-3004": ("NO_EVIDENCE", "nama mirip, ID merchant beda"),
}


def install() -> None:
    SYNTHETIC_SOURCES.extend(PAGES)
    SYNTHETIC_BY_DOC_ID.update({p["doc_id"]: p for p in PAGES})
