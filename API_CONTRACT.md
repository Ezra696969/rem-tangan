# REM TANGAN — Shared API Contract (Backend FastAPI ↔ Frontend Next.js)

Base URL: `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8000`)

## Role Simulation Header (MVP Demo Governance)
To demonstrate User vs Reviewer role separation cleanly without blocking judges behind a login wall:
- Optional header: `X-Demo-Role: END_USER | REVIEWER | ADMIN` (default `END_USER`).
- Reviewer/governance write endpoints (`PATCH /api/evidence/{id}`, `DELETE /api/evidence/{id}`, `POST /api/reviews/{id}/resolve`) accept `REVIEWER` or `ADMIN` (return HTTP `403` if `X-Demo-Role: END_USER`).
- All read endpoints (`GET`) are accessible for transparent judging/demo.

## Demo Accounts & Synthetic Targets
- Sender account (fictional): `1001-9900-01` (`Budi Santoso`, Bank Nusantara Simulasi, initial balance `5000000` IDR)
- Demo target accounts (exact from PRD Section 8):
  1. `8801-0001` — **NORMAL** (no evidence record; transfer completes immediately with note *"bukan jaminan keamanan"*)
  2. `8801-0002` — **BELUM PASTI** (`UNCERTAIN`; incomplete/conflicting docs -> NOT auto-held, goes to `review_queue`)
  3. `8801-0003` — **BUKTI KUAT** (`STRONG_EVIDENCE`, valid future `expires_at` -> transaction `HELD`, balance untouched until cancelled/reviewed)
  4. `8801-0004` — **KEDALUWARSA** (`EXPIRED`, past `expires_at` -> NOT held, triggers recheck queue)

## Exact Enums
- `Role`: `END_USER` | `REVIEWER` | `ADMIN`
- `EvidenceStatus`: `STRONG_EVIDENCE` | `UNCERTAIN` | `EXPIRED` | `REJECTED`
- `ReviewReasonType`: `INCOMPLETE` | `CONFLICT` | `EXPIRED` | `USER_DISPUTE`
- `ReviewStatus`: `OPEN` | `APPROVED` | `REJECTED` | `RECHECK_REQUESTED`
- `EngineDecision`: `NORMAL` | `BELUM_PASTI` | `BUKTI_KUAT` | `EXPIRED_IGNORED`
- `TransactionStatus`: `COMPLETED` | `HELD` | `CANCELLED` | `UNDER_REVIEW`
- `ActorType`: `USER` | `AI_AGENT` | `ENGINE` | `REVIEWER`

## Endpoints (JSON snake_case)

### 1. `GET /api/health`
Returns `{ "status": "ok", "db_backend": "sqlite"|"postgres", "ai_mode": "gemini"|"local-demo", "model": "gemini-2.5-flash" }`

### 2. `GET /api/me/account`
Returns:
```json
{
  "user": { "id": "str", "name": "str", "email": "str", "role": "END_USER" },
  "account": { "id": "str", "bank_name": "str", "account_number": "1001-9900-01", "balance": 5000000, "currency": "IDR", "updated_at": "iso" },
  "protection": { "id": "str", "is_enabled": true, "delay_seconds": 15, "consent_accepted": true, "consent_accepted_at": "iso|null", "review_policy_version": "v1.0", "updated_at": "iso" },
  "transactions": [ /* Transaction[] newest first */ ],
  "capabilities": { "db_backend": "sqlite|postgres", "ai_mode": "gemini|local-demo", "model": "str" }
}
```

### 3. `PUT /api/me/protection`
Body: `{ "is_enabled": bool, "delay_seconds": int, "consent_accepted": bool }`
- If `is_enabled === true` and `consent_accepted !== true` -> HTTP `400`.
Returns updated `protection` object. Writes `audit_logs` (`USER`).

### 4. `POST /api/demo/reset-balance`
Resets demo sender balance to `5000000` (and optional `?reset_all=true` re-seeds all 4 demo accounts/evidences/clears extra txns). Returns `{ "account": Account, "message": "str" }`.

### 5. `POST /api/transfers`
Headers: optional `Idempotency-Key`
Body: `{ "target_bank_name": "str", "target_account_number": "str", "amount": int (>0), "note": "str|null", "idempotency_key": "str|null" }`
- Runs **synchronously, deterministically, ZERO LLM calls** inside an ACID DB transaction.
- Returns:
```json
{
  "transaction": {
    "id": "str", "sender_account_id": "str", "target_account_number": "str", "target_bank_name": "str",
    "amount": 250000, "note": "str|null", "engine_decision": "NORMAL|BELUM_PASTI|BUKTI_KUAT|EXPIRED_IGNORED",
    "matched_evidence_id": "str|null", "status": "COMPLETED|HELD|CANCELLED|UNDER_REVIEW",
    "hold_until": "iso|null", "created_at": "iso", "updated_at": "iso"
  },
  "account_balance": 5000000,
  "message": "str",
  "disclaimer": "str|null",
  "matched_evidence": { /* EvidenceRecord | null */ }
}
```

### 6. `POST /api/transfers/{id}/cancel`
Only allowed when status is `HELD` (or `UNDER_REVIEW`). Sets status to `CANCELLED`, guarantees balance unchanged, logs to `audit_logs`. Returns `{ "transaction": Transaction, "account_balance": int }`.

### 7. `POST /api/transfers/{id}/request-review`
Body: `{ "reason": "str|null" }`
Creates a `review_queue` entry with `reason_type: "USER_DISPUTE"`, updates transaction status to `UNDER_REVIEW` (balance stays untouched). Returns `{ "transaction": Transaction, "review": ReviewItem }`.

### 8. `GET /api/agent/synthetic-sources`
Returns `{ "sources": SyntheticSource[], "demo_accounts": DemoAccountCard[] }`.
Each `SyntheticSource`: `{ "doc_id": "str", "source_name": "str", "published_at": "iso", "target_account_hint": "str", "bank_hint": "str", "category": "valid|incomplete|conflict|expired|normal", "label": "str", "raw_text": "str", "authorization_status": "AUTHORIZED_SYNTHETIC" }`.

### 9. `POST /api/agent/evaluate`
Body: `{ "account_number": "str|null", "doc_id": "str|null" }`
Runs **AI Evidence Agent** (Gemini Function Calling if `GEMINI_API_KEY` is set, otherwise transparent local 5-tool state machine).
Returns:
```json
{
  "run_mode": "gemini|local-demo",
  "model_name": "str",
  "account_number": "str",
  "final_status": "STRONG_EVIDENCE|UNCERTAIN|EXPIRED|NORMAL",
  "summary": "str",
  "duration_ms": 420,
  "tool_calls": [
    { "step": 1, "tool_name": "get_authorized_evidence", "input": {}, "output": {}, "duration_ms": 15 }
  ],
  "evidence_record": { /* EvidenceRecord | null */ },
  "review_item": { /* ReviewItem | null */ }
}
```

### 10. `GET /api/evidence`
Query: optional `status`, `account_number`. Returns `{ "items": EvidenceRecord[] }`.

### 11. `PATCH /api/evidence/{id}` (requires `X-Demo-Role: REVIEWER` or `ADMIN`)
Body: `{ "status": "EvidenceStatus|null", "extracted_summary": "str|null", "expires_at": "iso|null", "reason": "str (min 3)" }`
Returns `{ "item": EvidenceRecord }`.

### 12. `DELETE /api/evidence/{id}` (requires `X-Demo-Role: REVIEWER` or `ADMIN`)
Query or header reason optional. Deletes evidence record & logs deletion in `audit_logs`. Returns `{ "ok": true, "deleted_id": "str" }`.

### 13. `GET /api/reviews`
Query: optional `status` (`OPEN` | `APPROVED` | `REJECTED` | `RECHECK_REQUESTED`). Returns `{ "items": ReviewItem[] }` (each enriched with `evidence_record` if linked).

### 14. `POST /api/reviews/{id}/resolve` (requires `X-Demo-Role: REVIEWER` or `ADMIN`)
Body: `{ "action": "APPROVE_STRONG|REJECT|REQUEST_RECHECK", "reviewer_notes": "str", "expires_days": int (default 30) }`
Returns `{ "review": ReviewItem, "evidence_record": EvidenceRecord|null, "agent_recheck": AgentEvaluateResponse|null }`.

### 15. `GET /api/audit-logs`
Query: optional `actor_type`, `action`, `account_number`, `limit` (default 100). Returns `{ "items": AuditLog[] }`.
