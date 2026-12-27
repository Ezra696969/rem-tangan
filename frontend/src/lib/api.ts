import type {
  AgentEvaluateResponse, AuditLog, DemoLogin, EvidenceRecord, EvidenceStatus, Health, MeAccount, Protection,
  ResolveReviewResponse, ReviewItem, ReviewStatus, Session, SyntheticSourcesResponse, Transaction, TransferResponse,
} from "./types";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

let token: string | null = null;
let onExpired: () => void = () => {};
/** Dipasang setelah masuk. `expired` dipanggil saat server menolak sesinya. */
export function setAuth(next: string | null, expired: () => void = () => {}) { token = next; onExpired = expired; }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const sentToken = token;
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (sentToken) headers.set("Authorization", `Bearer ${sentToken}`);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError(
      "Tidak bisa tersambung ke server. Pastikan backend sudah berjalan, lalu coba lagi.",
      0
    );
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    // Jawaban telat dari sesi lama tidak boleh mengeluarkan akun yang baru masuk.
    if (res.status === 401 && sentToken && sentToken === token) onExpired();
    const detail = (data as { detail?: string; message?: string } | null)?.detail
      || (data as { detail?: string; message?: string } | null)?.message
      || text || res.statusText;
    throw new ApiError(typeof detail === "string" ? detail : JSON.stringify(detail), res.status);
  }
  return data as T;
}

const qs = (p: Record<string, string | number | undefined | null>) => {
  const s = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") s.set(k, String(v)); });
  const t = s.toString(); return t ? `?${t}` : "";
};

export const api = {
  base: BASE,
  demoAccounts: () => request<DemoLogin[]>("/api/auth/demo-accounts"),
  login: (email: string, password: string) => request<Session>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request<null>("/api/auth/logout", { method: "POST" }),
  health: () => request<Health>("/api/health"),
  getMe: () => request<MeAccount>("/api/me/account"),
  updateProtection: (body: { is_enabled: boolean; delay_seconds: number; consent_accepted: boolean }) =>
    request<Protection>("/api/me/protection", { method: "PUT", body: JSON.stringify(body) }),
  resetBalance: (resetAll = false) =>
    request<{ account: MeAccount["account"] | null; message: string }>(`/api/demo/reset-balance${qs({ reset_all: resetAll ? "true" : undefined })}`, { method: "POST" }),
  createTransfer: (body: { target_bank_name: string; target_account_number: string; amount: number; note: string | null; idempotency_key: string | null }) =>
    request<TransferResponse>("/api/transfers", {
      method: "POST", body: JSON.stringify(body),
      headers: body.idempotency_key ? { "Idempotency-Key": body.idempotency_key } : undefined,
    }),
  cancelTransfer: (id: string) =>
    request<{ transaction: Transaction; account_balance: number }>(`/api/transfers/${id}/cancel`, { method: "POST" }),
  resumeTransfer: (id: string) =>
    request<{ transaction: Transaction; account_balance: number }>(`/api/transfers/${id}/resume`, { method: "POST" }),
  requestReview: (id: string, reason: string | null) =>
    request<{ transaction: Transaction; review: ReviewItem }>(`/api/transfers/${id}/request-review`, { method: "POST", body: JSON.stringify({ reason }) }),
  getSyntheticSources: () => request<SyntheticSourcesResponse>("/api/agent/synthetic-sources"),
  evaluateAgent: (body: { account_number: string } | { doc_id: string }) =>
    request<AgentEvaluateResponse>("/api/agent/evaluate", { method: "POST", body: JSON.stringify(body) }),
  getEvidence: (params: { status?: string; account_number?: string } = {}) =>
    request<{ items: EvidenceRecord[] }>(`/api/evidence${qs(params)}`),
  patchEvidence: (id: string, body: { status?: EvidenceStatus | null; extracted_summary?: string | null; expires_at?: string | null; reason: string }) =>
    request<{ item: EvidenceRecord }>(`/api/evidence/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteEvidence: (id: string) =>
    request<{ ok: boolean; deleted_id: string }>(`/api/evidence/${id}`, { method: "DELETE" }),
  getReviews: (params: { status?: ReviewStatus | "" } = {}) =>
    request<{ items: ReviewItem[] }>(`/api/reviews${qs(params)}`),
  resolveReview: (id: string, body: { action: "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK"; reviewer_notes: string; expires_days: number }) =>
    request<ResolveReviewResponse>(`/api/reviews/${id}/resolve`, { method: "POST", body: JSON.stringify(body) }),
  getAuditLogs: (params: { actor_type?: string; action?: string; account_number?: string; limit?: number } = {}) =>
    request<{ items: AuditLog[] }>(`/api/audit-logs${qs(params)}`),
};
export function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
}
