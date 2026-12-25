# REM TANGAN — Voluntary Digital Transaction Protection MVP

> **Tech League 2026 — Google Developer Group on Campus IPB University**  
> Cabang: **Software Development** · Tema: *"Agentic Era: Human-AI Collaboration in the Digital Economy"*  
> *"Kebanyakan solusi berusaha menghentikan akses menuju perjudian. REM TANGAN berusaha melindungi uang pengguna pada titik terakhir sebelum kerugian terjadi."*

**REM TANGAN** adalah prototipe fitur perlindungan transaksi digital secara **sukarela (*opt-in*)** di dalam simulasi *mobile banking* / *e-wallet*, dengan pemisahan arsitektur yang tegas antara:
- **AI Evidence Agent (Asinkron / Gemini Function Calling):** mengambil dokumen bukti sintetis berizin, mengekstrak entitas rekening, mengecek kualitas/konflik/masa berlaku, dan mengajukan bukti meragukan ke peninjau manusia.
- **Transaction Protection Engine (Sinkron / Deterministik):** memeriksa status bukti yang sudah tervalidasi di database **tanpa memanggil LLM saat transfer terjadi**, sehingga keputusan penundaan transaksi cepat, konsisten, dan dapat diaudit.

> **Pernyataan Batasan:** Seluruh data rekening, transaksi, dan dokumen bukti adalah **100% data sintetis**. Produk ini bukan pemblokir sepihak, tidak terhubung ke sistem perbankan nyata, dan tidak membuat klaim klinis/medis mengenai pemulihan kecanduan.

---

## 1. Key Features

- **Simulasi Mobile Banking & Voluntary Consent** — aktivasi sukarela dengan pilihan durasi jeda (*cooling-off period*: `15 detik`, `5 menit`, `15 menit`, `24 jam`), *checkbox* persetujuan eksplisit, dan jejak audit *consent*.
- **Transaction Protection Engine Deterministik** — 4 keputusan (`NORMAL`, `BELUM_PASTI`, `BUKTI_KUAT`, `EXPIRED_IGNORED`) dengan transaksi database atomik (*ACID*), *idempotency key*, serta *guardrail* (nominal, jam, dan frekuensi transfer **tidak pernah** jadi alasan tunggal penahanan).
- **AI Evidence Agent (5 Tool Calling Nyata)** — `get_authorized_evidence`, `extract_evidence`, `check_evidence_quality`, `request_human_review`, dan `update_evidence_record` menggunakan **Google Gemini (`gemini-2.5-flash`)** *Function Calling* (plus fallback transparan lokal bila API key belum dipasang).
- **Console Peninjau Manusia (HITL) & Evidence CRUD** — antrean validasi (`INCOMPLETE`, `CONFLICT`, `EXPIRED`, `USER_DISPUTE`) dengan aksi *Setujui Bukti Kuat*, *Tolak*, *Minta Cek Ulang*, *Koreksi Bukti*, dan *Hapus Data Bukti* (terlindungi pemisahan peran `END_USER` vs `REVIEWER` / `ADMIN`).
- **Audit Log & Agent Trace Viewer** — jejak *append-only* dapat difilter menurut aktor (`USER`, `AI_AGENT`, `ENGINE`, `REVIEWER`), nomor rekening, dan aksi.

---

## 2. Tech Stack

| Lapisan | Teknologi | Lisensi |
| --- | --- | --- |
| Frontend | Next.js 15 (App Router, TypeScript), React 19, Tailwind CSS v4, Lucide Icons | MIT / ISC |
| Backend & Engine | FastAPI (Python 3.11+), Pydantic v2, SQLAlchemy 2.0, Uvicorn | MIT / BSD |
| AI Evidence Agent | Google Gemini API (`google-genai`, `gemini-2.5-flash`) | Apache-2.0 |
| Database | PostgreSQL / Supabase (otomatis fallback SQLite ACID lokal bila `DATABASE_URL` kosong) | PostgreSQL / MIT |
| Testing | pytest, HTTPX, Vitest/TypeScript check | MIT / BSD |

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
GEMINI_MODEL=gemini-2.5-flash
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

Untuk Supabase PostgreSQL, jalankan DDL pada [`docs/supabase-schema.sql`](docs/supabase-schema.sql) di SQL Editor Supabase lalu isi `DATABASE_URL`.

---

## 6. Usage Example (4 Skenario Demo Wajib)

> **Video Demo (1280×720, 2:15, dengan caption alur Bahasa Indonesia):** [`docs/demo/REM_TANGAN_Demo.mp4`](docs/demo/REM_TANGAN_Demo.mp4)  
> *Alur di dalam video:* Intro → Mobile Banking & Consent (`00:06`) → Skenario 1 Normal (`00:19`) → Skenario 2 Belum Pasti (`00:34`) → Skenario 3 Bukti Kuat `HELD → CANCELLED` (`00:50`) → Skenario 4 Kedaluwarsa (`01:14`) → AI Evidence Agent 5 Tool Calls (`01:28`) → Antrean Peninjauan HITL & Role Guard (`01:47`) → Audit Log & Arsitektur (`02:02`) → Penutup (`02:10`).
> *(Catatan: video ini direkam dalam mode lokal deterministik tanpa kunci Gemini asli; saat `GEMINI_API_KEY` dipasang di server produksi, rekam ulang versi live Gemini bila dibutuhkan untuk penjurian akhir).*

| # | Rekening Fiktif | Skenario | Hasil yang Diharapkan |
| :-: | :--- | :--- | :--- |
| 1 | `8801-0001` | **Transfer Normal** | Saldo berkurang, status `COMPLETED`, muncul catatan *bukan jaminan keamanan*. Tanpa LLM. |
| 2 | `8801-0002` | **Bukti Belum Pasti** | Agen memanggil `request_human_review`. Transfer **tidak ditahan otomatis**, item muncul di Reviewer Queue. |
| 3 | `8801-0003` | **Bukti Kuat** | Transfer `HELD` **sebelum saldo berkurang**. Klik **Batalkan Transaksi** → `CANCELLED`, saldo utuh 100%. |
| 4 | `8801-0004` | **Bukti Kedaluwarsa** | Agen meminta cek ulang (`EXPIRED`). Engine **tidak menahan** transfer. |

Jalankan pengujian otomatis & evaluasi dataset sintetis (18 kasus):
```bash
cd backend
python -m pytest -v
python -m tests.evaluate_agent
```

---

## 7. Demo Credentials

**Tidak memerlukan login.** Seluruh fitur dapat langsung dicoba melalui antarmuka web:
- Rekening pengirim fiktif: **`1001-9900-01` (Budi Santoso)** — saldo awal **`Rp 5.000.000`**.
- **Pemisahan peran:** gunakan tombol *Role Switcher* di header kanan atas (`End-User` / `Reviewer` / `Admin`) yang mengirim header `X-Demo-Role` untuk menguji kontrol akses (aksi edit/hapus bukti & resolusi antrean diblokir `HTTP 403` pada peran `End-User`).

---

## 8. Roadmap & Keterbatasan

- Integrasi perbankan/fintech nyata memerlukan kemitraan resmi, sertifikasi keamanan, izin regulator, dan sumber bukti berizin.
- Sumber bukti pada MVP adalah 100% dataset sintetis terkurasi.
- Kontrak API lengkap terdokumentasi di [`API_CONTRACT.md`](API_CONTRACT.md).

---

## 9. License & Acknowledgments

- **Lisensi:** MIT License (Hak kekayaan intelektual karya tetap milik tim peserta Tech League 2026).
- **Data Sintetis:** 100% data rekening, dokumen bukti, dan transaksi dibuat khusus untuk simulasi demo.
- **Deklarasi Penggunaan AI:** Selama pengembangan MVP ini (arsitektur, penulisan kode, pengujian, dan dokumentasi), tim memanfaatkan asisten AI (OpenCode & Antigravity) serta Google Gemini API (`gemini-2.5-flash`) di dalam produk. Seluruh penggunaan AI wajib dideklarasikan lengkap pada *Surat Pernyataan Orisinalitas* dan *Pitch Deck*.
