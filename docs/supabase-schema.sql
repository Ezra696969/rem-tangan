-- ============================================================================
-- REM TANGAN — PostgreSQL / Supabase Schema (Synced with backend/app/db.py)
-- Voluntary Digital Transaction Protection MVP (Tech League 2026)
-- 10 tabel · 100% data sintetis (tanpa rekening/data pribadi asli).
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  role VARCHAR(32) NOT NULL DEFAULT 'END_USER'
    CHECK (role IN ('END_USER', 'REVIEWER', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_credentials (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id),
  password_hash VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id),
  bank_name VARCHAR(255) NOT NULL,
  account_number VARCHAR(64) NOT NULL UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  currency VARCHAR(8) NOT NULL DEFAULT 'IDR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS protection_settings (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL UNIQUE REFERENCES users(id),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  delay_seconds INTEGER NOT NULL DEFAULT 15 CHECK (delay_seconds >= 0),
  consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted_at TIMESTAMPTZ,
  review_policy_version VARCHAR(32) NOT NULL DEFAULT 'v1.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_records (
  id VARCHAR(36) PRIMARY KEY,
  account_number VARCHAR(64) NOT NULL,
  bank_name VARCHAR(255),
  status VARCHAR(64) NOT NULL
    CHECK (status IN ('STRONG_EVIDENCE', 'UNCERTAIN', 'EXPIRED', 'REJECTED')),
  extracted_summary TEXT,
  raw_text TEXT,
  source_doc_id VARCHAR(128),
  source_name VARCHAR(512),
  authorization_status VARCHAR(64) DEFAULT 'AUTHORIZED_SYNTHETIC',
  expires_at TIMESTAMPTZ,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id VARCHAR(36) PRIMARY KEY,
  sender_account_id VARCHAR(36) NOT NULL REFERENCES accounts(id),
  target_account_number VARCHAR(64) NOT NULL,
  target_bank_name VARCHAR(255) NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT,
  engine_decision VARCHAR(64) NOT NULL
    CHECK (engine_decision IN ('NORMAL', 'BELUM_PASTI', 'BUKTI_KUAT', 'EXPIRED_IGNORED')),
  matched_evidence_id VARCHAR(36) REFERENCES evidence_records(id) ON DELETE SET NULL,
  status VARCHAR(64) NOT NULL
    CHECK (status IN ('COMPLETED', 'HELD', 'CANCELLED', 'UNDER_REVIEW')),
  hold_until TIMESTAMPTZ,
  idempotency_key VARCHAR(255) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_queue (
  id VARCHAR(36) PRIMARY KEY,
  evidence_id VARCHAR(36) REFERENCES evidence_records(id) ON DELETE SET NULL,
  transaction_id VARCHAR(36) REFERENCES transactions(id) ON DELETE SET NULL,
  account_number VARCHAR(64),
  reason_type VARCHAR(64) NOT NULL
    CHECK (reason_type IN ('INCOMPLETE', 'CONFLICT', 'EXPIRED', 'USER_DISPUTE')),
  status VARCHAR(64) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'APPROVED', 'REJECTED', 'RECHECK_REQUESTED')),
  reviewer_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_proposals (
  id VARCHAR(36) PRIMARY KEY,
  destination VARCHAR(64) NOT NULL,
  destination_type VARCHAR(32) NOT NULL,
  holder_name VARCHAR(255),
  verdict VARCHAR(32) NOT NULL,
  reasoning TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]',
  downgrade_reason TEXT,
  run_mode VARCHAR(32) NOT NULL,
  evidence_id VARCHAR(36) REFERENCES evidence_records(id) ON DELETE SET NULL,
  review_id VARCHAR(36) REFERENCES review_queue(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(36) PRIMARY KEY,
  actor_type VARCHAR(32) NOT NULL
    CHECK (actor_type IN ('USER', 'AI_AGENT', 'ENGINE', 'REVIEWER')),
  actor_id VARCHAR(36),
  action VARCHAR(255) NOT NULL,
  entity_type VARCHAR(128),
  entity_id VARCHAR(36),
  account_number VARCHAR(64),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_number ON accounts(account_number);
CREATE INDEX IF NOT EXISTS idx_evidence_account ON evidence_records(account_number);
CREATE INDEX IF NOT EXISTS idx_evidence_status ON evidence_records(status);
CREATE INDEX IF NOT EXISTS idx_transactions_sender ON transactions(sender_account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_target ON transactions(target_account_number);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_review_queue_status ON review_queue(status);
CREATE INDEX IF NOT EXISTS idx_review_queue_account ON review_queue(account_number);
CREATE INDEX IF NOT EXISTS idx_agent_proposals_dest ON agent_proposals(destination);
CREATE INDEX IF NOT EXISTS idx_agent_proposals_review ON agent_proposals(review_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_account ON audit_logs(account_number);

-- Data awal diisi otomatis oleh init_db_and_seed() saat backend FastAPI menyala.
