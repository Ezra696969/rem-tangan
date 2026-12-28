"""Pydantic v2 schemas matching API_CONTRACT.md verbatim."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


# --------------------------------------------------------------------------
# Enums (exact values from API_CONTRACT.md)
# --------------------------------------------------------------------------
class Role(str, Enum):
    END_USER = "END_USER"
    REVIEWER = "REVIEWER"
    ADMIN = "ADMIN"


class EvidenceStatus(str, Enum):
    STRONG_EVIDENCE = "STRONG_EVIDENCE"
    UNCERTAIN = "UNCERTAIN"
    EXPIRED = "EXPIRED"
    REJECTED = "REJECTED"


class ReviewReasonType(str, Enum):
    INCOMPLETE = "INCOMPLETE"
    CONFLICT = "CONFLICT"
    EXPIRED = "EXPIRED"
    USER_DISPUTE = "USER_DISPUTE"
    AI_PROPOSAL = "AI_PROPOSAL"


class ReviewStatus(str, Enum):
    OPEN = "OPEN"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    RECHECK_REQUESTED = "RECHECK_REQUESTED"


class EngineDecision(str, Enum):
    NORMAL = "NORMAL"
    BELUM_PASTI = "BELUM_PASTI"
    BUKTI_KUAT = "BUKTI_KUAT"
    EXPIRED_IGNORED = "EXPIRED_IGNORED"


class TransactionStatus(str, Enum):
    COMPLETED = "COMPLETED"
    HELD = "HELD"
    CANCELLED = "CANCELLED"
    UNDER_REVIEW = "UNDER_REVIEW"


class ActorType(str, Enum):
    USER = "USER"
    AI_AGENT = "AI_AGENT"
    ENGINE = "ENGINE"
    REVIEWER = "REVIEWER"


class ResolveAction(str, Enum):
    APPROVE_STRONG = "APPROVE_STRONG"
    REJECT = "REJECT"
    REQUEST_RECHECK = "REQUEST_RECHECK"


class _ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------
# Core entities
# --------------------------------------------------------------------------
class UserOut(_ORM):
    id: str
    name: str
    email: str
    role: str


class AccountOut(_ORM):
    id: str
    bank_name: str
    account_number: str
    balance: int
    currency: str
    updated_at: datetime | None = None

    # user_id is present on the ORM row but not in the wire contract for
    # nested account objects; accept-and-ignore extras is the default.


class ProtectionOut(_ORM):
    id: str
    is_enabled: bool
    delay_seconds: int
    consent_accepted: bool
    consent_accepted_at: datetime | None = None
    review_policy_version: str
    updated_at: datetime | None = None


class TransactionOut(_ORM):
    id: str
    sender_account_id: str
    target_account_number: str
    target_bank_name: str
    amount: int
    note: str | None = None
    engine_decision: str
    matched_evidence_id: str | None = None
    status: str
    hold_until: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    merchant_name: str | None = None  # hanya untuk merchant QRIS
    review_status: str | None = None  # peninjauan yang diminta pengguna untuk transfer ini
    review_notes: str | None = None  # alasan peninjau, terisi setelah diputuskan


class EvidenceRecordOut(_ORM):
    id: str
    account_number: str
    bank_name: str | None = None
    status: str
    extracted_summary: str | None = None
    raw_text: str | None = None
    source_doc_id: str | None = None
    source_name: str | None = None
    authorization_status: str | None = None
    validated_by: str | None = None
    expires_at: datetime | None = None
    is_enabled: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None


class CitationOut(BaseModel):
    doc_id: str
    title: str | None = None
    quote: str
    page_text: str | None = None
    age_days: int | None = None


class AgentProposalOut(BaseModel):
    """Usulan AI. `outcome` hanya terisi pada hasil langsung /api/agent/evaluate."""

    destination: str
    destination_type: str
    holder_name: str | None = None
    verdict: str
    reasoning: str
    citations: list[CitationOut] = Field(default_factory=list)
    downgrade_reason: str | None = None
    run_mode: str
    outcome: str | None = None
    created_at: datetime | None = None


class LoginRequest(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(max_length=255)


class LoginResponse(BaseModel):
    token: str
    user: UserOut


class DemoLoginOut(BaseModel):
    name: str
    email: str
    password: str
    role: str
    note: str


class ReviewItemOut(_ORM):
    id: str
    evidence_id: str | None = None
    transaction_id: str | None = None
    account_number: str | None = None
    reason_type: str
    status: str
    reviewer_notes: str | None = None
    resolved_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    evidence_record: EvidenceRecordOut | None = None
    proposal: AgentProposalOut | None = None
    transaction: TransactionOut | None = None


class AuditLogOut(_ORM):
    id: str
    actor_type: str
    actor_id: str | None = None
    action: str
    entity_type: str | None = None
    entity_id: str | None = None
    account_number: str | None = None
    merchant_name: str | None = None
    details: Any = None
    created_at: datetime | None = None


# --------------------------------------------------------------------------
# GET /api/me/account
# --------------------------------------------------------------------------
class CapabilitiesOut(BaseModel):
    db_backend: str
    ai_mode: str
    model: str


class MeAccountResponse(BaseModel):
    user: UserOut
    account: AccountOut
    protection: ProtectionOut
    transactions: list[TransactionOut]
    capabilities: CapabilitiesOut


# --------------------------------------------------------------------------
# PUT /api/me/protection
# --------------------------------------------------------------------------
class ProtectionUpdateRequest(BaseModel):
    is_enabled: bool
    delay_seconds: int
    consent_accepted: bool


# --------------------------------------------------------------------------
# POST /api/demo/reset-balance
# --------------------------------------------------------------------------
class ResetBalanceResponse(BaseModel):
    account: AccountOut | None = None
    message: str


# --------------------------------------------------------------------------
# POST /api/transfers (+ cancel / request-review)
# --------------------------------------------------------------------------
class TransferCreateRequest(BaseModel):
    target_bank_name: str
    target_account_number: str
    amount: int = Field(gt=0)
    note: str | None = None
    idempotency_key: str | None = None


class TransferResponse(BaseModel):
    transaction: TransactionOut
    account_balance: int
    message: str
    disclaimer: str | None = None
    matched_evidence: EvidenceRecordOut | None = None


class CancelResponse(BaseModel):
    transaction: TransactionOut
    account_balance: int


class ResumeResponse(BaseModel):
    transaction: TransactionOut
    account_balance: int


class RequestReviewRequest(BaseModel):
    reason: str | None = None


class RequestReviewResponse(BaseModel):
    transaction: TransactionOut
    review: ReviewItemOut


# --------------------------------------------------------------------------
# GET /api/agent/synthetic-sources
# --------------------------------------------------------------------------
class SyntheticSourceOut(BaseModel):
    doc_id: str
    source_name: str
    published_at: str
    title: str
    raw_text: str
    authorization_status: str


class TargetOut(BaseModel):
    destination: str
    destination_type: str
    name: str


class DemoAccountCardOut(BaseModel):
    account_number: str
    bank_name: str
    holder_name: str
    scenario: str
    description: str


class SyntheticSourcesResponse(BaseModel):
    sources: list[SyntheticSourceOut]
    targets: list[TargetOut]
    demo_accounts: list[DemoAccountCardOut]


# --------------------------------------------------------------------------
# POST /api/agent/evaluate
# --------------------------------------------------------------------------
class AgentEvaluateRequest(BaseModel):
    account_number: str | None = None
    doc_id: str | None = None


class ToolCallOut(BaseModel):
    step: int
    tool_name: str
    input: dict[str, Any] = Field(default_factory=dict)
    output: dict[str, Any] = Field(default_factory=dict)
    duration_ms: int = 0


class AgentEvaluateResponse(BaseModel):
    run_mode: str
    fallback_reason: str | None = None
    model_name: str
    account_number: str
    final_status: str
    verdict: str
    summary: str
    duration_ms: int
    tool_calls: list[ToolCallOut]
    proposals: list[AgentProposalOut] = Field(default_factory=list)
    evidence_record: EvidenceRecordOut | None = None
    review_item: ReviewItemOut | None = None


# --------------------------------------------------------------------------
# GET / PATCH / DELETE /api/evidence
# --------------------------------------------------------------------------
class EvidenceListResponse(BaseModel):
    items: list[EvidenceRecordOut]


class EvidencePatchRequest(BaseModel):
    status: EvidenceStatus | None = None
    extracted_summary: str | None = None
    expires_at: datetime | None = None
    reason: str = Field(min_length=3)


class EvidencePatchResponse(BaseModel):
    item: EvidenceRecordOut


class EvidenceDeleteResponse(BaseModel):
    ok: bool = True
    deleted_id: str


# --------------------------------------------------------------------------
# GET / POST /api/reviews
# --------------------------------------------------------------------------
class ReviewListResponse(BaseModel):
    items: list[ReviewItemOut]


class ReviewResolveRequest(BaseModel):
    action: ResolveAction
    reviewer_notes: str
    expires_days: int = 30


class ReviewResolveResponse(BaseModel):
    review: ReviewItemOut
    evidence_record: EvidenceRecordOut | None = None
    agent_recheck: AgentEvaluateResponse | None = None


# --------------------------------------------------------------------------
# GET /api/audit-logs
# --------------------------------------------------------------------------
class AuditLogListResponse(BaseModel):
    items: list[AuditLogOut]


# GET /api/health
class HealthResponse(BaseModel):
    status: str = "ok"
    db_backend: str
    ai_mode: str
    model: str
    ai_last_error: str | None = None
