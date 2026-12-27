# REM TANGAN — Shared API Contract (Backend FastAPI ↔ Frontend Next.js)

Base URL: `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8000`)

## Login & Roles
Every endpoint except `GET /api/health`, `GET /api/auth/demo-accounts`, and `POST /api/auth/login` needs `Authorization: Bearer <token>`. The role comes from the logged-in user in the database, never from the request.
- `401`: no token, unknown token, or expired session (12 hours).
- `403`: logged in, but the role may not do this.
- **Customer** (`END_USER`): `/api/me/*`, `/api/transfers*`, own balance reset, and evidence about their own transfers.
- **Admin** (`ADMIN` or `REVIEWER`): `/api/agent/evaluate`, `/api/evidence*`, `/api/reviews*`, `/api/audit-logs`.

### `GET /api/auth/demo-accounts`
Fictional accounts for the login page: `[{ "name", "email", "password", "role", "note" }]`. Source: `backend/app/demo_users.py`.

### `POST /api/auth/login`
Body: `{ "email": "str", "password": "str" }` -> `{ "token": "str", "user": { "id", "name", "email", "role" } }`. Wrong email and wrong password give the same `401`.

### `POST /api/auth/logout`
Ends the current session. Returns `204`.

## Demo Accounts & Synthetic Targets
- Sender accounts (fictional): `1001-9900-01` (`Budi Santoso`, `5000000` IDR, protection on) and `1001-9900-02` (`Rani Puspita`, `2750000` IDR, protection off)
- Demo target accounts (exact from PRD Section 8):
  1. `8801-0001` — **NORMAL** (no evidence record; transfer completes immediately with note *"bukan jaminan keamanan"*)
  2. `8801-0002` — **BELUM PASTI** (`UNCERTAIN`; incomplete/conflicting docs -> NOT auto-held, goes to `review_queue`)
  3. `8801-0003` — **BUKTI KUAT** (`STRONG_EVIDENCE`, valid future `expires_at` -> transaction `HELD`, balance untouched until cancelled/reviewed)
  4. `8801-0004` — **KEDALUWARSA** (`EXPIRED`, past `expires_at` -> NOT held, triggers recheck queue)
- Demo QRIS merchants: `ID-SIM-2001` to `ID-SIM-2006`. A QRIS payment is a normal transfer whose `target_account_number` is the merchant ID and whose `target_bank_name` is `QRIS (simulasi)`.

## Exact Enums
- `Role`: `END_USER` | `REVIEWER` | `ADMIN`
- `EvidenceStatus`: `STRONG_EVIDENCE` | `UNCERTAIN` | `EXPIRED` | `REJECTED`
- `ReviewReasonType`: `INCOMPLETE` | `CONFLICT` | `EXPIRED` | `USER_DISPUTE` | `AI_PROPOSAL`
- `Verdict`: `LIKELY_DEPOSIT` | `UNCLEAR` | `NO_EVIDENCE`
- `DestinationType`: `BANK_ACCOUNT` | `QRIS_MERCHANT`
- `ReviewStatus`: `OPEN` | `APPROVED` | `REJECTED` | `RECHECK_REQUESTED`
- `EngineDecision`: `NORMAL` | `BELUM_PASTI` | `BUKTI_KUAT` | `EXPIRED_IGNORED`
- `TransactionStatus`: `COMPLETED` | `HELD` | `CANCELLED` | `UNDER_REVIEW`
- `ActorType`: `USER` | `AI_AGENT` | `ENGINE` | `REVIEWER`

## Endpoints (JSON snake_case)

### 1. `GET /api/health`
Returns `{ "status": "ok", "db_backend": "sqlite"|"postgres", "ai_mode": "gemini"|"local-demo", "model": "gemini-3.5-flash-lite", "ai_last_error": "str|null" }`
`ai_last_error` holds the reason of the latest Gemini failure and clears after the next success.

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
Customer only: resets own balance. With `?reset_all=true` (customer or admin) all demo data goes back to the start. Returns `{ "account": Account|null, "message": "str" }` (`null` for an admin).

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
    "hold_until": "iso|null", "created_at": "iso", "updated_at": "iso",
    "merchant_name": "str|null",
    "review_status": "OPEN|APPROVED|REJECTED|RECHECK_REQUESTED|null", "review_notes": "str|null"
  },
  "account_balance": 5000000,
  "message": "str",
  "disclaimer": "str|null",
  "matched_evidence": { /* EvidenceRecord | null */ }
}
```

- `merchant_name` is set only for QRIS merchants, so the UI never calls them bank accounts.
- `review_status` and `review_notes` describe the latest `USER_DISPUTE` review of this transfer.
- `target_account_number` is normalized before lookup: `88010003` and `8801 0003` are treated as `8801-0003`.

### 6. `POST /api/transfers/{id}/cancel`
Only allowed when status is `HELD` (or `UNDER_REVIEW`). Sets status to `CANCELLED`, guarantees balance unchanged, logs to `audit_logs`. Returns `{ "transaction": Transaction, "account_balance": int }`.

### 6b. `POST /api/transfers/{id}/resume`
No body. The user decides to send a held transfer anyway. Money is never sent automatically.
- Allowed only when status is `HELD` and `hold_until` has passed. Otherwise HTTP `400` with a message (`Jedanya belum habis. Tunggu N detik lagi.`, under review, already cancelled, already sent, or insufficient balance). Unknown id -> `404`.
- Balance is deducted exactly once, even with simultaneous requests. Status becomes `COMPLETED`. Writes `TRANSACTION_RESUMED` (`USER`) to `audit_logs`.
Returns `{ "transaction": Transaction, "account_balance": int }`.

### 7. `POST /api/transfers/{id}/request-review`
Body: `{ "reason": "str|null" }`
Only allowed when status is `HELD`. While `UNDER_REVIEW` the transfer can only be cancelled.
Creates a `review_queue` entry with `reason_type: "USER_DISPUTE"`, updates transaction status to `UNDER_REVIEW` (balance stays untouched). Returns `{ "transaction": Transaction, "review": ReviewItem }`.

### 8. `GET /api/agent/synthetic-sources`
Returns `{ "sources": SyntheticSource[], "targets": { "destination": "str", "destination_type": "DestinationType", "name": "str" }[], "demo_accounts": DemoAccountCard[] }`.
Each `SyntheticSource`: `{ "doc_id": "str", "title": "str", "source_name": "str", "published_at": "iso", "raw_text": "str", "authorization_status": "AUTHORIZED_SYNTHETIC" }`. No expected answers are exposed.

### 9. `POST /api/agent/evaluate`
Body: `{ "account_number": "str|null", "doc_id": "str|null" }`
`account_number` accepts a bank account (`8801-0003`) or a QRIS merchant ID (`ID-SIM-2001`). When `doc_id` is given it is used instead. Unknown `doc_id` returns `404`.
Runs **AI Evidence Agent** (Gemini Function Calling). If Gemini is unavailable, a keyword-based fallback runs and `fallback_reason` says why.
The agent only creates proposals: it never sets `STRONG_EVIDENCE` and never changes an existing evidence record. `final_status` is the current status of the destination.
Returns:
```json
{
  "run_mode": "gemini|local-demo",
  "fallback_reason": "str|null",
  "model_name": "str",
  "account_number": "str",
  "final_status": "STRONG_EVIDENCE|UNCERTAIN|EXPIRED|REJECTED|NORMAL",
  "verdict": "LIKELY_DEPOSIT|UNCLEAR|NO_EVIDENCE",
  "summary": "str",
  "duration_ms": 420,
  "tool_calls": [
    { "step": 1, "tool_name": "search_pages", "input": {}, "output": {}, "duration_ms": 15 }
  ],
  "proposals": [ /* AgentProposal[] */ ],
  "evidence_record": { /* EvidenceRecord | null */ },
  "review_item": { /* ReviewItem | null */ }
}
```

`AgentProposal`: `{ "destination", "destination_type", "holder_name", "verdict", "reasoning", "citations": [{ "doc_id", "title", "quote", "page_text", "age_days" }], "downgrade_reason", "run_mode": "gemini|local-demo|seed", "outcome": "SENT_TO_REVIEW|ALREADY_DECIDED|null", "created_at" }`.

### 10. `GET /api/evidence`
Query: optional `status`, `account_number`. Returns `{ "items": EvidenceRecord[] }`.

### 11. `PATCH /api/evidence/{id}` (admin)
Body: `{ "status": "EvidenceStatus|null", "extracted_summary": "str|null", "expires_at": "iso|null", "reason": "str (min 3)" }`
Returns `{ "item": EvidenceRecord }`.

### 12. `DELETE /api/evidence/{id}` (admin)
Query or header reason optional. Deletes evidence record & logs deletion in `audit_logs`. Returns `{ "ok": true, "deleted_id": "str" }`.

### 13. `GET /api/reviews`
Query: optional `status` (`OPEN` | `APPROVED` | `REJECTED` | `RECHECK_REQUESTED`). Returns `{ "items": ReviewItem[] }` (each enriched with `evidence_record` if linked, and `proposal`: the latest `AgentProposal` for it, or `null`).

### 14. `POST /api/reviews/{id}/resolve` (admin)
Body: `{ "action": "APPROVE_STRONG|REJECT|REQUEST_RECHECK", "reviewer_notes": "str", "expires_days": int (default 30) }`
Returns `{ "review": ReviewItem, "evidence_record": EvidenceRecord|null, "agent_recheck": AgentEvaluateResponse|null }`.

- Only `OPEN` items can be resolved, otherwise HTTP `400`.
- For `USER_DISPUTE` items the disputed transfer is updated too, but never sent:
  - `REJECT`: back to `HELD` with `hold_until` set to now, so the user may resume right away.
  - `APPROVE_STRONG`: back to `HELD` with the original `hold_until`.
  - `REQUEST_RECHECK`: the agent runs again, and the same item returns to `OPEN` with a fresh proposal. The transfer stays `UNDER_REVIEW`.
  - A transfer the user already cancelled stays `CANCELLED`.

### 15. `GET /api/audit-logs`
Query: optional `actor_type`, `action`, `account_number`, `limit` (default 100). Returns `{ "items": AuditLog[] }`. Each row has `merchant_name` (`str|null`) for QRIS merchants.
