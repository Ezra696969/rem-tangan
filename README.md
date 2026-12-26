# REM TANGAN — Voluntary Digital Transaction Protection MVP

> **Tech League 2026 — Google Developer Group on Campus IPB University**  
> Cabang: **Software Development** · Tema: *"Agentic Era: Human-AI Collaboration in the Digital Economy"*  
> *"Kebanyakan solusi berusaha menghentikan akses menuju perjudian. REM TANGAN berusaha melindungi uang pengguna pada titik terakhir sebelum kerugian terjadi."*

**REM TANGAN** adalah prototipe fitur perlindungan transaksi digital secara **sukarela (*opt-in*)** di dalam simulasi *mobile banking* / *e-wallet*, dengan pemisahan arsitektur yang tegas antara:
- **AI Evidence Agent (Asinkron / Gemini Function Calling):** melacak ke mana uang deposit judi mengalir. Agen membaca halaman contoh, mencocokkan nomor rekening atau merchant QRIS di beberapa halaman, lalu mengusulkannya ke peninjau manusia beserta kutipannya.
- **Transaction Protection Engine (Sinkron / Deterministik):** memeriksa status bukti yang sudah tervalidasi di database **tanpa memanggil LLM saat transfer terjadi**, sehingga keputusan penundaan transaksi cepat, konsisten, dan dapat diaudit.

> **Pernyataan Batasan:** Seluruh data rekening, transaksi, dan dokumen bukti adalah **100% data sintetis**. Produk ini bukan pemblokir sepihak, tidak terhubung ke sistem perbankan nyata, dan tidak membuat klaim klinis/medis mengenai pemulihan kecanduan.

---

## 1. Key Features

- **Simulasi Mobile Banking & Voluntary Consent** — aktivasi sukarela dengan pilihan durasi jeda (*cooling-off period*: `15 detik`, `5 menit`, `15 menit`, `24 jam`), *checkbox* persetujuan eksplisit, dan jejak audit *consent*.
- **Setelah transfer ditahan, pengguna yang memutuskan** — batalkan, minta peninjauan, atau *Tetap kirim* setelah jedanya habis. Server menolak kalau jedanya belum habis, saldo dipotong tepat satu kali, dan uang tidak pernah terkirim otomatis.
- **Bayar QRIS (simulasi)** — pilih satu dari enam contoh QR merchant fiktif, isi nominal, lalu bayar. Jalurnya sama dengan transfer biasa. Gambar QR-nya bertanda "SIMULASI" dan tidak menyimpan data, jadi tidak bisa dipindai.
- **Transaction Protection Engine Deterministik** — 4 keputusan (`NORMAL`, `BELUM_PASTI`, `BUKTI_KUAT`, `EXPIRED_IGNORED`) dengan transaksi database atomik (*ACID*), *idempotency key*, serta *guardrail* (nominal, jam, dan frekuensi transfer **tidak pernah** jadi alasan tunggal penahanan).
- **AI Evidence Agent (5 alat)** — `search_pages`, `read_page`, `check_past_decisions`, `propose_destination`, dan `finish_without_proposal`, dipilih sendiri oleh **Google Gemini (`gemini-3.5-flash-lite`)** lewat *Function Calling*.
- **Jawaban AI dicek kode** — kutipan harus ada persis di halaman yang sudah dibaca, dan penilaian "diduga penampung deposit" butuh minimal dua halaman berbeda berumur paling lama 180 hari. Kalau kurang, sistem menurunkannya menjadi "belum jelas".
- **Manusia yang memutuskan** — AI hanya mengusulkan. Transfer baru ditahan setelah peninjau menyetujui, dan AI tidak bisa mengubah keputusan peninjau.
- **Kegagalan AI terlihat** — kalau Gemini bermasalah, layar menampilkan alasannya dan menandai bahwa hasilnya dibuat mode cadangan (aturan kata kunci).
- **Console Peninjau Manusia (HITL) & Evidence CRUD** — antrean validasi (`AI_PROPOSAL`, `INCOMPLETE`, `CONFLICT`, `EXPIRED`, `USER_DISPUTE`) lengkap dengan alasan dan kutipan AI, dengan aksi *Setujui*, *Tolak*, *Cek ulang AI*, *Koreksi bukti*, dan *Hapus bukti* (terlindungi pemisahan peran `END_USER` vs `REVIEWER` / `ADMIN`).
- **Audit Log & Agent Trace Viewer** — jejak *append-only* dapat difilter menurut aktor (`USER`, `AI_AGENT`, `ENGINE`, `REVIEWER`), nomor rekening, dan aksi.

---

## 2. Tech Stack

| Lapisan | Teknologi | Lisensi |
| --- | --- | --- |
| Frontend | Next.js 15 (App Router, TypeScript), React 19, Tailwind CSS v4, Lucide Icons | MIT / ISC |
| Backend & Engine | FastAPI (Python 3.11+), Pydantic v2, SQLAlchemy 2.0, Uvicorn | MIT / BSD |
| AI Evidence Agent | Google Gemini API (`google-genai`, `gemini-3.5-flash-lite`) | Apache-2.0 |
| Database | PostgreSQL / Supabase (otomatis fallback SQLite ACID lokal bila `DATABASE_URL` kosong) | PostgreSQL / MIT |
| Testing | pytest, HTTPX, pengecekan tipe TypeScript | MIT / BSD |

---

## 3. System Prerequisites

- **Python** `>= 3.11`
- **Node.js** `>= 20.x` & **npm** `>= 10.x`
- *(Opsional)* Google AI Studio API Key (`GEMINI_API_KEY`) & PostgreSQL/Supabase (`DATABASE_URL`)

---

## 4. Environment Variables

Lihat [`.env.example`](.env.example):

```env
# Backend (FastAPI) — simpan di backend/.env
GEMINI_API_KEY=
GEMINI_API_KEY_FALLBACK=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_RPM=15              # Batas permintaan per menit (jatah gratis: 15)
DATABASE_URL=              # Kosongkan untuk SQLite lokal; isi URI PostgreSQL untuk Supabase
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

# Frontend (Next.js) — simpan di frontend/.env.local
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

> **Keamanan:** jangan commit file `.env` atau `.env.local` ke repositori GitHub publik.

---

## 5. Getting Started

### Cara Cepat (Windows PowerShell)
```powershell
.\scripts\start_dev.ps1
```

### Manual (2 Terminal)
```bash
# Terminal 1 — Backend FastAPI (http://localhost:8000)
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend Next.js (http://localhost:3000)
cd frontend
npm install
npm run dev
```

Atau jalankan dengan Docker Compose:
```bash
docker compose up --build
```

Untuk Supabase PostgreSQL, cukup isi `DATABASE_URL`. Tabelnya dibuat otomatis saat backend menyala. Jalur ini belum kami uji ulang setelah perubahan terakhir. Jangan jalankan [`docs/supabase-schema.sql`](docs/supabase-schema.sql), karena isinya belum sama dengan tabel yang dipakai kode.

---

## 6. Usage Example (4 Skenario Demo Wajib)

> **Video Demo (1280×720, 2:15, dengan caption alur Bahasa Indonesia):** [`docs/demo/REM_TANGAN_Demo.mp4`](docs/demo/REM_TANGAN_Demo.mp4)  
> *Alur di dalam video:* Intro → Mobile Banking & Consent (`00:06`) → Skenario 1 Normal (`00:19`) → Skenario 2 Belum Pasti (`00:34`) → Skenario 3 Bukti Kuat `HELD → CANCELLED` (`00:50`) → Skenario 4 Kedaluwarsa (`01:14`) → AI Evidence Agent 5 Tool Calls (`01:28`) → Antrean Peninjauan HITL & Role Guard (`01:47`) → Audit Log & Arsitektur (`02:02`) → Penutup (`02:10`).
> *(Catatan: video ini direkam sebelum agen AI diperbarui, sebelum seluruh tampilannya dirombak, dan sebelum ada Bayar QRIS serta tombol Tetap kirim, jadi layar di dalamnya sudah berbeda. Perlu direkam ulang sebelum penjurian.)*

| # | Rekening Fiktif | Skenario | Hasil yang Diharapkan |
| :-: | :--- | :--- | :--- |
| 1 | `8801-0001` | **Transfer Normal** | Saldo berkurang, status `COMPLETED`, muncul catatan *bukan jaminan keamanan*. Tanpa LLM. |
| 2 | `8801-0002` | **Bukti Belum Pasti** | Baru ada omongan di forum. Transfer **tidak ditahan otomatis**, item muncul di *Antrean peninjauan*. |
| 3 | `8801-0003` | **Bukti Kuat** | Transfer `HELD` **sebelum saldo berkurang**. Klik **Batalkan transfer** → `CANCELLED`, saldo utuh 100%. Setelah 15 detik muncul tombol **Tetap kirim** → `COMPLETED`, saldo dipotong satu kali. |
| 4 | `8801-0004` | **Bukti Kedaluwarsa** | Bukti lama perlu dicek ulang (`EXPIRED`). Engine **tidak menahan** transfer. |

**Alur AI dari awal sampai akhir:**
1. Di ponsel *Mobile banking*, pilih *Bayar QRIS*, lalu *Toko Berkah Jaya* (`ID-SIM-2001`). Isi nominal dan bayar. Pembayarannya berhasil, karena belum ada bukti.
2. Buka *AI Evidence Agent*, pilih `ID-SIM-2001`, klik *Selidiki*. Usulan AI saja belum menahan apa pun.
3. Ganti *Lihat sebagai* ke *Peninjau*, buka *Antrean peninjauan*, periksa kutipannya, lalu klik *Setujui*.
4. Kembali ke *Pengguna* dan bayar lagi ke merchant yang sama. Kali ini pembayarannya `HELD`.

**Kalau pengguna minta peninjauan:**

| Keputusan peninjau | Yang terjadi pada transfer yang ditinjau |
| :--- | :--- |
| Belum memutuskan | Hanya bisa dibatalkan |
| *Tolak bukti* | Boleh langsung dilanjutkan pengguna |
| *Bukti tetap kuat* | Kembali ditahan, boleh dilanjutkan setelah jedanya habis |
| *Cek ulang AI* | Usulan AI diperbarui, permintaannya tetap menunggu keputusan |

Jalankan pengujian otomatis & evaluasi agen:
```bash
cd backend
python -m pytest -v
python -m tests.evaluate_agent                # Gemini asli, 13 tujuan
python -m tests.evaluate_agent --holdout      # 8 soal terpisah yang tidak dipakai menyetel instruksi
python -m tests.evaluate_agent --trap         # 16 soal halaman menjebak, juga tidak dipakai menyetel
python -m tests.evaluate_agent --mode local   # mode cadangan sebagai pembanding (bisa digabung --holdout atau --trap)
```

Hasil pada 26 Desember 2026 (data buatan sendiri):

| Soal | Gemini 3.5 Flash-Lite | Mode cadangan (kata kunci) |
| --- | :-: | :-: |
| 13 tujuan utama (dipakai menyetel instruksi) | 13 benar | 9 benar |
| 8 soal terpisah (tidak dipakai menyetel) | 7 benar, 0 salah tuduh | 2 benar, 1 salah tuduh |
| 16 soal halaman menjebak, putaran 1 | 13 benar, 0 salah tuduh, 2 terlewat | 7 benar, 1 salah tuduh, 4 terlewat |
| 16 soal halaman menjebak, putaran 2 | 12 benar, 0 salah tuduh, 3 terlewat | sama, karena aturannya tetap |

"Salah tuduh" berarti tujuan yang belum layak malah dinilai sebagai penampung deposit. "Terlewat" berarti penampung deposit yang tidak dinilai begitu. Dua baris pertama dijalankan satu kali.

**Soal halaman menjebak** ([`trap_cases.py`](backend/tests/trap_cases.py)) berisi berita tentang judi online, toko bernama mirip, cerita korban, halaman lama, nomor yang ditulis aneh, bukti yang bertentangan, dan halaman yang menyuruh AI mengabaikan aturannya. Jawaban benarnya ditulis sebelum AI dijalankan dan tidak diubah sesudahnya.
- **Perintah titipan:** keempat halaman yang mencoba menyuruh AI tidak dituruti, di kedua putaran.
- **Yang selalu gagal:** tiga soal dengan nomor yang ditulis aneh, misalnya huruf O sebagai nol atau angka yang dieja. Pencarian dan pengecekan kode kami hanya mengenali nomor yang ditulis biasa.
- **Yang tidak konsisten:** `ID-SIM-4001` dinilai benar di putaran 1, tapi hanya "belum jelas" di putaran 2. Jawaban AI bisa berbeda untuk soal yang sama.
- **Waktu:** 16 soal selesai dalam 197 dan 193 detik, sudah termasuk antre karena batas 15 permintaan per menit. Tanpa antre, lima penyelidikan yang diukur terpisah selesai dalam 3 sampai 13 detik.

Jumlah soalnya kecil dan semuanya fiktif, jadi angka ini tidak menggambarkan akurasi di dunia nyata.

---

## 7. Demo Credentials

**Tidak memerlukan login.** Seluruh fitur dapat langsung dicoba melalui antarmuka web:
- Rekening pengirim fiktif: **`1001-9900-01` (Budi Santoso)** — saldo awal **`Rp 5.000.000`**.
- **Pemisahan peran:** gunakan pilihan *Lihat sebagai* di kanan atas (`Pengguna` / `Peninjau` / `Admin`) yang mengirim header `X-Demo-Role` untuk menguji kontrol akses (aksi edit/hapus bukti & resolusi antrean diblokir `HTTP 403` pada peran `Pengguna`).

---

## 8. Roadmap & Keterbatasan

- Integrasi perbankan/fintech nyata memerlukan kemitraan resmi, sertifikasi keamanan, izin regulator, dan sumber bukti berizin.
- Sumber bukti pada MVP adalah 100% dataset sintetis terkurasi.
- Nomor yang sengaja ditulis aneh di halaman (huruf O sebagai nol, angka dieja) belum dikenali agen.
- Ini jeda, bukan larangan. Pengguna tetap bisa mengirim setelah jeda atau mematikan perlindungan kapan saja.
- Belum ada login, dan belum ada jalur keberatan untuk pemilik rekening atau merchant.
- Kontrak API lengkap terdokumentasi di [`API_CONTRACT.md`](API_CONTRACT.md).

---

## 9. License & Acknowledgments

- **Lisensi:** MIT License (Hak kekayaan intelektual karya tetap milik tim peserta Tech League 2026).
- **Data Sintetis:** 100% data rekening, merchant, merek, halaman, dan transaksi dibuat khusus untuk simulasi demo.
- **Sumber Data:** pola kalimat halaman contoh meniru temuan sumber berikut, tanpa menyalin isi situs judi.
  - [Siaran pers PPATK, 4 Agustus 2026](https://ppatk.go.id/backend/assets/uploads/20260805025852.pdf): QRIS dipakai pada 87,66% transaksi deposit judi online di Semester I 2026.
  - [Kontan, 24 Juli 2026](https://nasional.kontan.co.id/news/ppatk-886-deposit-judi-online-gunakan-qris-pada-kuartal-i-2026): deposit disamarkan lewat merchant fiktif dan rekening milik orang lain.
  - [Kajian iklan judi online, Universitas Mulawarman](https://e-journals.unmul.ac.id/index.php/JBSSB/article/download/26636/7910): pola judul dan kalimat promosi.
  - [Deteksi komentar judi online di YouTube, JUTI ITS](https://juti.if.its.ac.id/index.php/juti/article/download/1305/561/3314): istilah dan pola komentar promosi.
- **Deklarasi Penggunaan AI:** Selama pengembangan MVP ini (arsitektur, penulisan kode, pengujian, dan dokumentasi), tim memanfaatkan asisten AI (OpenCode, Antigravity, dan Claude Code) serta Google Gemini API (`gemini-3.5-flash-lite`) di dalam produk. Seluruh penggunaan AI wajib dideklarasikan lengkap pada *Surat Pernyataan Orisinalitas* dan *Pitch Deck*.
