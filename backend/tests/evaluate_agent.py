"""Evaluate the AI Evidence Agent over all 18 labeled synthetic documents.

Run from the backend/ directory:
    python tests/evaluate_agent.py

Prints extraction accuracy, False Positive Rate, False Negative Rate and
Tool Selection Accuracy. Uses an isolated temp SQLite DB and the local
(agent tool) state machine — no network / LLM key required.
"""
import os
import sys
import tempfile

_TMP_DB = os.path.join(tempfile.mkdtemp(prefix="rem_tangan_eval_"), "eval.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB}"
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GEMINI_API_KEY_FALLBACK", None)

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.agent import run_agent_evaluate  # noqa: E402
from app.db import SessionLocal, init_db_and_seed  # noqa: E402
from app.synthetic_data import SYNTHETIC_SOURCES, expected_status_for_label  # noqa: E402


def expected_tools_for(category: str) -> list[str]:
    if category == "normal":
        return ["get_authorized_evidence", "extract_evidence", "check_evidence_quality"]
    if category == "valid":
        return [
            "get_authorized_evidence",
            "extract_evidence",
            "check_evidence_quality",
            "update_evidence_record",
        ]
    if category == "incomplete":
        return [
            "get_authorized_evidence",
            "get_authorized_evidence",  # autonomous retry
            "extract_evidence",
            "check_evidence_quality",
            "request_human_review",
            "update_evidence_record",
        ]
    # conflict / expired
    return [
        "get_authorized_evidence",
        "extract_evidence",
        "check_evidence_quality",
        "request_human_review",
        "update_evidence_record",
    ]


def main() -> int:
    init_db_and_seed()
    db = SessionLocal()

    total = 0
    extraction_ok = 0
    tool_ok = 0
    tp = fp = tn = fn = 0

    print("=" * 100)
    print("REM TANGAN — AI Evidence Agent evaluation over 18 synthetic docs")
    print("=" * 100)
    print(f"{'doc_id':<10} {'category':<11} {'expected':<17} {'predicted':<17} {'tools_ok':<9} account_ok")
    print("-" * 100)

    failures = []
    try:
        for doc in SYNTHETIC_SOURCES:
            result = run_agent_evaluate(db, doc_id=doc["doc_id"])
            db.commit()
            total += 1
            expected = expected_status_for_label(doc["label"])
            predicted = result["final_status"]
            extracted = result.get("_extracted") or {}
            account_ok = extracted.get("account_number") == doc["target_account_hint"]
            status_ok = predicted == expected
            if account_ok and status_ok:
                extraction_ok += 1
            else:
                failures.append((doc["doc_id"], expected, predicted, account_ok))

            actual_tools = [c["tool_name"] for c in result["tool_calls"]]
            tools_match = actual_tools == expected_tools_for(doc["category"])
            if tools_match:
                tool_ok += 1

            pred_strong = predicted == "STRONG_EVIDENCE"
            exp_strong = expected == "STRONG_EVIDENCE"
            if pred_strong and exp_strong:
                tp += 1
            elif pred_strong and not exp_strong:
                fp += 1
            elif not pred_strong and exp_strong:
                fn += 1
            else:
                tn += 1

            print(
                f"{doc['doc_id']:<10} {doc['category']:<11} {expected:<17} {predicted:<17} "
                f"{str(tools_match):<9} {account_ok}"
            )
    finally:
        db.close()

    extraction_accuracy = extraction_ok / total if total else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0
    fnr = fn / (fn + tp) if (fn + tp) else 0.0
    tool_accuracy = tool_ok / total if total else 0.0

    print("-" * 100)
    print(f"Documents evaluated       : {total}")
    print(f"Extraction accuracy       : {extraction_accuracy:.2%}  ({extraction_ok}/{total})")
    print(f"False Positive Rate (FPR) : {fpr:.2%}  (FP={fp}, TN={tn})")
    print(f"False Negative Rate (FNR) : {fnr:.2%}  (FN={fn}, TP={tp})")
    print(f"Tool Selection Accuracy   : {tool_accuracy:.2%}  ({tool_ok}/{total})")
    if failures:
        print("Extraction failures:")
        for doc_id, exp, pred, acct_ok in failures:
            print(f"  - {doc_id}: expected={exp} predicted={pred} account_ok={acct_ok}")
    print("=" * 100)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
