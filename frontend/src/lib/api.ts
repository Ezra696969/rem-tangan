import type {
  AgentEvaluateResponse, AuditLog, EvidenceRecord, EvidenceStatus, Health, MeAccount, Protection,
  ResolveReviewResponse, ReviewItem, ReviewStatus, Role, SyntheticSourcesResponse, Transaction, TransferResponse,
} from "./types";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function request<T>(path: string, opts: RequestInit & { role?: Role } = {}): Promise<T> {
  const { role, ...init } = opts;
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (role) headers.set("X-Demo-Role", role);
  else if (typeof window !== "undefined") {
    const r = window.localStorage.getItem("rt-role");
    if (r) headers.set("X-Demo-Role", r);
  }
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
  health: (role?: Role) => request<Health>("/api/health", { role }),
  getMe: (role?: Role) => request<MeAccount>("/api/me/account", { role }),
  updateProtection: (body: { is_enabled: boolean; delay_seconds: number; consent_accepted: boolean }, role?: Role) =>
    request<Protection>("/api/me/protection", { method: "PUT", body: JSON.stringify(body), role }),
  resetBalance: (resetAll = false, role?: Role) =>
    request<{ account: MeAccount["account"]; message: string }>(`/api/demo/reset-balance${qs({ reset_all: resetAll ? "true" : undefined })}`, { method: "POST", role }),
  createTransfer: (body: { target_bank_name: string; target_account_number: string; amount: number; note: string | null; idempotency_key: string | null }, role?: Role) =>
    request<TransferResponse>("/api/transfers", {
      method: "POST", body: JSON.stringify(body), role,
      headers: body.idempotency_key ? { "Idempotency-Key": body.idempotency_key } : undefined,
    }),
  cancelTransfer: (id: string, role?: Role) =>
    request<{ transaction: Transaction; account_balance: number }>(`/api/transfers/${id}/cancel`, { method: "POST", role }),
  resumeTransfer: (id: string, role?: Role) =>
    request<{ transaction: Transaction; account_balance: number }>(`/api/transfers/${id}/resume`, { method: "POST", role }),
  requestReview: (id: string, reason: string | null, role?: Role) =>
    request<{ transaction: Transaction; review: ReviewItem }>(`/api/transfers/${id}/request-review`, { method: "POST", body: JSON.stringify({ reason }), role }),
  getSyntheticSources: (role?: Role) => request<SyntheticSourcesResponse>("/api/agent/synthetic-sources", { role }),
  evaluateAgent: (body: { account_number: string } | { doc_id: string }, role?: Role) =>
    request<AgentEvaluateResponse>("/api/agent/evaluate", { method: "POST", body: JSON.stringify(body), role }),
  getEvidence: (params: { status?: string; account_number?: string } = {}, role?: Role) =>
    request<{ items: EvidenceRecord[] }>(`/api/evidence${qs(params)}`, { role }),
  patchEvidence: (id: string, body: { status?: EvidenceStatus | null; extracted_summary?: string | null; expires_at?: string | null; reason: string }, role?: Role) =>
    request<{ item: EvidenceRecord }>(`/api/evidence/${id}`, { method: "PATCH", body: JSON.stringify(body), role }),
  deleteEvidence: (id: string, role?: Role) =>
    request<{ ok: boolean; deleted_id: string }>(`/api/evidence/${id}`, { method: "DELETE", role }),
  getReviews: (params: { status?: ReviewStatus | "" } = {}, role?: Role) =>
    request<{ items: ReviewItem[] }>(`/api/reviews${qs(params)}`, { role }),
  resolveReview: (id: string, body: { action: "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK"; reviewer_notes: string; expires_days: number }, role?: Role) =>
    request<ResolveReviewResponse>(`/api/reviews/${id}/resolve`, { method: "POST", body: JSON.stringify(body), role }),
  getAuditLogs: (params: { actor_type?: string; action?: string; account_number?: string; limit?: number } = {}, role?: Role) =>
    request<{ items: AuditLog[] }>(`/api/audit-logs${qs(params)}`, { role }),
};
export function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
}
