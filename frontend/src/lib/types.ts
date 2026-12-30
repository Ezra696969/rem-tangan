// Matches API_CONTRACT.md verbatim (snake_case JSON)
export type Role = "END_USER" | "REVIEWER" | "ADMIN";
export type EvidenceStatus = "STRONG_EVIDENCE" | "UNCERTAIN" | "EXPIRED" | "REJECTED";
export type ReviewReasonType = "INCOMPLETE" | "CONFLICT" | "EXPIRED" | "USER_DISPUTE" | "AI_PROPOSAL";
export type ReviewStatus = "OPEN" | "APPROVED" | "REJECTED" | "RECHECK_REQUESTED";
export type EngineDecision = "NORMAL" | "BELUM_PASTI" | "BUKTI_KUAT" | "EXPIRED_IGNORED";
export type TransactionStatus = "COMPLETED" | "HELD" | "CANCELLED" | "UNDER_REVIEW";
export type ActorType = "USER" | "AI_AGENT" | "ENGINE" | "REVIEWER";
export type AgentFinalStatus = EvidenceStatus | "NORMAL";
export type Verdict = "LIKELY_DEPOSIT" | "UNCLEAR" | "NO_EVIDENCE";
export type DestinationType = "BANK_ACCOUNT" | "QRIS_MERCHANT";
export type AiMode = "gemini" | "local-demo";
export type DbBackend = "sqlite" | "postgres";

export interface User { id: string; name: string; email: string; role: Role }
export interface Session { token: string; user: User }
export interface DemoLogin { name: string; email: string; password: string; role: Role; note: string }
export interface Account { id: string; bank_name: string; account_number: string; balance: number; currency: string; updated_at: string }
export interface Protection {
  id: string; is_enabled: boolean; delay_seconds: number; consent_accepted: boolean;
  consent_accepted_at: string | null; review_policy_version: string; updated_at: string;
}
export interface Transaction {
  id: string; sender_account_id: string; target_account_number: string; target_bank_name: string;
  amount: number; note: string | null; engine_decision: EngineDecision;
  matched_evidence_id: string | null; status: TransactionStatus;
  hold_until: string | null; created_at: string; updated_at: string;
  merchant_name: string | null; review_status: ReviewStatus | null; review_notes: string | null;
}
export interface EvidenceRecord {
  id: string;
  account_number: string;
  bank_hint?: string | null;
  status: EvidenceStatus;
  extracted_summary: string | null;
  source_name?: string | null;
  source_type?: string | null;
  source_doc_id?: string | null;
  validated_by?: string | null;
  expires_at: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  // allow extra backend fields without breaking types
  [key: string]: unknown;
}
export interface Citation { doc_id: string; title: string | null; quote: string; page_text: string | null; age_days: number | null }
export interface AgentProposal {
  destination: string; destination_type: DestinationType; holder_name: string | null;
  verdict: Verdict; reasoning: string; citations: Citation[]; downgrade_reason: string | null;
  run_mode: AiMode | "seed"; outcome: "SENT_TO_REVIEW" | "ALREADY_DECIDED" | null; created_at: string | null;
}
export interface ReviewItem {
  id: string;
  account_number: string;
  reason_type: ReviewReasonType;
  status: ReviewStatus;
  transaction_id?: string | null;
  transaction?: Transaction | null;
  evidence_id?: string | null;
  proposal?: AgentProposal | null;
  reviewer_notes?: string | null;
  evidence_record?: EvidenceRecord | null;
  created_at: string;
  updated_at?: string;
  [key: string]: unknown;
}
export interface AuditLog {
  id: string;
  actor_type: ActorType;
  actor_id?: string | null;
  action: string;
  account_number?: string | null;
  merchant_name?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  payload?: Record<string, unknown> | null;
  details?: Record<string, unknown> | null;
  created_at: string;
  [key: string]: unknown;
}
export interface Health { status: string; db_backend: DbBackend; ai_mode: AiMode; model: string; ai_last_error: string | null }
export interface MeAccount {
  user: User; account: Account; protection: Protection; transactions: Transaction[];
  capabilities: { db_backend: DbBackend; ai_mode: AiMode; model: string };
}
export interface TransferResponse {
  transaction: Transaction; account_balance: number; message: string;
  disclaimer: string | null; matched_evidence: EvidenceRecord | null;
}
export interface SyntheticSource {
  doc_id: string; title: string; source_name: string; published_at: string;
  raw_text: string; authorization_status: "AUTHORIZED_SYNTHETIC";
}
export interface AgentTarget { destination: string; destination_type: DestinationType; name: string }
export interface DemoAccountCard {
  account_number: string;
  label?: string;
  bank_name?: string;
  scenario?: string;
  [key: string]: unknown;
}
export interface SyntheticSourcesResponse { sources: SyntheticSource[]; targets: AgentTarget[]; demo_accounts: DemoAccountCard[] }
/** Yang dibuka saat pindah ke "Perlu diputuskan": satu kasus, atau keputusan lama untuk satu tujuan. */
export type CaseTarget = { reviewId: string; account: string } | { reviewId?: undefined; account: string };
export interface ToolCall { step: number; tool_name: string; input: Record<string, unknown>; output: Record<string, unknown>; duration_ms: number }
export interface AgentEvaluateResponse {
  run_mode: AiMode; fallback_reason: string | null; model_name: string; account_number: string;
  final_status: AgentFinalStatus; verdict: Verdict; proposals: AgentProposal[]; summary: string; duration_ms: number;
  tool_calls: ToolCall[]; evidence_record: EvidenceRecord | null; review_item: ReviewItem | null;
}
export interface ResolveReviewResponse {
  review: ReviewItem; evidence_record: EvidenceRecord | null; agent_recheck: AgentEvaluateResponse | null;
}
