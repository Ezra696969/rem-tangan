-- ============================================================================
-- REM TANGAN — PostgreSQL / Supabase Schema
-- Voluntary Digital Transaction Protection MVP (Tech League 2026)
-- 100% synthetic demo data (zero real personal/bank accounts).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('END_USER', 'REVIEWER', 'ADMIN')) DEFAULT 'END_USER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bank_name TEXT NOT NULL,
  account_number TEXT UNIQUE NOT NULL,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  currency TEXT NOT NULL DEFAULT 'IDR',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS protection_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  delay_seconds INT NOT NULL DEFAULT 15 CHECK (delay_seconds >= 0),
  consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted_at TIMESTAMPTZ,
  review_policy_version TEXT NOT NULL DEFAULT 'v1.0',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_account_number TEXT NOT NULL,
  target_bank_name TEXT NOT NULL DEFAULT 'Bank Simulasi',
  status TEXT NOT NULL CHECK (status IN ('STRONG_EVIDENCE', 'UNCERTAIN', 'EXPIRED', 'REJECTED')),
  source_name TEXT NOT NULL,
  source_doc_id TEXT,
  extracted_summary TEXT NOT NULL,
  quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  validated_by TEXT NOT NULL CHECK (validated_by IN ('AI_AGENT', 'HUMAN_REVIEWER')),
  validated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_record_id UUID REFERENCES evidence_records(id) ON DELETE SET NULL,
  target_account_number TEXT NOT NULL,
  reason_type TEXT NOT NULL CHECK (reason_type IN ('INCOMPLETE', 'CONFLICT', 'EXPIRED', 'USER_DISPUTE')),
  agent_notes TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'APPROVED', 'REJECTED', 'RECHECK_REQUESTED')) DEFAULT 'OPEN',
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewer_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target_account_number TEXT NOT NULL,
  target_bank_name TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT,
  idempotency_key TEXT UNIQUE,
  engine_decision TEXT NOT NULL CHECK (engine_decision IN ('NORMAL', 'BELUM_PASTI', 'BUKTI_KUAT', 'EXPIRED_IGNORED')),
  matched_evidence_id UUID REFERENCES evidence_records(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'HELD', 'CANCELLED', 'UNDER_REVIEW')),
  hold_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('USER', 'AI_AGENT', 'ENGINE', 'REVIEWER')),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_target_status ON evidence_records(target_account_number, status);
CREATE INDEX IF NOT EXISTS idx_review_queue_status ON review_queue(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_sender_created ON transactions(sender_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs(actor_type, created_at DESC);
