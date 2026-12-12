export class ClientApiError extends Error { constructor(public code: string, message: string, public details?: Record<string, string[]>) { super(message); } }
export async function api<T>(url: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ClientApiError(json.error?.code ?? "ERROR", json.error?.message ?? "Request failed", json.error?.details);
  return json.data as T;
}
