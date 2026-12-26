"""Ukur agen terhadap kunci jawaban di `answer_key.py`.

Jalankan dari folder backend/:
    python -m tests.evaluate_agent                 # Gemini asli (butuh GEMINI_API_KEY)
    python -m tests.evaluate_agent --mode local    # mode cadangan, sebagai pembanding
    python -m tests.evaluate_agent --holdout       # soal terpisah yang tidak dipakai menyetel
    python -m tests.evaluate_agent --trap          # 16 soal halaman menjebak, juga tidak dipakai menyetel

Yang paling penting adalah "salah tuduh": tujuan biasa yang diusulkan sebagai
penampung deposit. Kasus yang gagal memakai Gemini dilaporkan terpisah dan tidak
dihitung sebagai jawaban Gemini.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(tempfile.mkdtemp(prefix='rem_tangan_eval_'), 'eval.db')}"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from app import config  # noqa: E402
from app.agent import run_agent_evaluate  # noqa: E402
from app.db import SessionLocal, init_db_and_seed  # noqa: E402
from tests import holdout, trap_cases  # noqa: E402
from tests.answer_key import EXPECTED  # noqa: E402


def _run(destination: str) -> dict:
    """Tanpa commit: tiap kasus dimulai dari data awal yang sama."""
    db = SessionLocal()
    try:
        return run_agent_evaluate(db, account_number=destination)
    finally:
        db.rollback()
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["gemini", "local"], default="gemini")
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--only", nargs="*", choices=list(EXPECTED), help="uji sebagian tujuan saja")
    parser.add_argument("--holdout", action="store_true", help="pakai soal terpisah di holdout.py")
    parser.add_argument("--trap", action="store_true", help="pakai soal halaman menjebak di trap_cases.py")
    parser.add_argument("--json", help="simpan hasil mentah ke berkas ini")
    args = parser.parse_args()

    if args.mode == "local":
        config.GEMINI_API_KEY = config.GEMINI_API_KEY_FALLBACK = None
    elif not config.effective_gemini_api_key():
        print("GEMINI_API_KEY belum diisi. Pakai --mode local untuk mode cadangan.")
        return 2

    if args.holdout:
        holdout.install()
        cases = holdout.HOLDOUT
    elif args.trap:
        trap_cases.install()
        cases = {d: (expected, f"[{kind}] {why}") for d, (expected, kind, why) in trap_cases.CASES.items()}
    else:
        cases = {d: EXPECTED[d] for d in (args.only or EXPECTED)}
    init_db_and_seed()
    workers = args.workers if args.mode == "gemini" else 1
    started = time.perf_counter()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = dict(zip(cases, pool.map(_run, cases)))
    elapsed = time.perf_counter() - started
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(results, fh, ensure_ascii=False, indent=1, default=str)

    wanted_mode = "gemini" if args.mode == "gemini" else "local-demo"
    correct = false_accusation = missed = answered = 0
    print(f"{'tujuan':<13}{'seharusnya':<16}{'jawaban':<16}{'langkah':<9}{'detik':<7}catatan")
    for destination, (expected, why) in cases.items():
        r = results[destination]
        if r["run_mode"] != wanted_mode:
            print(f"{destination:<13}{expected:<16}{'GAGAL':<16}{'-':<9}{'-':<7}{r['fallback_reason']}")
            continue
        answered += 1
        ok = r["verdict"] == expected
        correct += ok
        false_accusation += r["verdict"] == "LIKELY_DEPOSIT" and expected != "LIKELY_DEPOSIT"
        missed += expected == "LIKELY_DEPOSIT" and r["verdict"] != "LIKELY_DEPOSIT"
        note = "" if ok else f"SALAH: {why}"
        print(
            f"{destination:<13}{expected:<16}{r['verdict']:<16}{len(r['tool_calls']):<9}"
            f"{r['duration_ms'] / 1000:<7.1f}{note}"
        )

    print()
    print(f"Mode         : {args.mode} ({config.GEMINI_MODEL if args.mode == 'gemini' else 'aturan kata kunci'})")
    print(f"Terjawab     : {answered}/{len(cases)}")
    print(f"Benar        : {correct}/{answered}")
    print(f"Salah tuduh  : {false_accusation}")
    print(f"Terlewat     : {missed}")
    if answered:
        times = [r["duration_ms"] / 1000 for r in results.values() if r["run_mode"] == wanted_mode]
        # Sudah termasuk menunggu giliran karena batas permintaan per menit.
        print(f"Waktu        : {elapsed:.0f} detik total, median {statistics.median(times):.1f} detik per tujuan")
    return 0 if answered == len(cases) else 1


if __name__ == "__main__":
    raise SystemExit(main())
