import { firebaseAuth } from "./firebase";

const apiBase = (import.meta.env.VITE_ERP_API_BASE_URL as string | undefined)?.replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!apiBase) throw new ApiError("ERP API URL is not configured.", 503, "API_NOT_CONFIGURED");
  const user = firebaseAuth?.currentUser;
  if (!user) throw new ApiError("Please sign in to continue.", 401, "UNAUTHENTICATED");

  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  headers.set("x-request-id", crypto.randomUUID());
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(`${apiBase}${path.startsWith("/") ? path : `/${path}`}`, {
    ...init, headers, cache: "no-store",
  });
  const payload = await response.json().catch(() => null) as
    | { error?: { message?: string; code?: string }; [key: string]: unknown }
    | null;
  if (!response.ok) {
    throw new ApiError(payload?.error?.message ?? "ERP API request failed.", response.status, payload?.error?.code);
  }
  return payload as T;
}

export function getCurrentIdentity() {
  return apiRequest<{
    authenticated: boolean;
    user: { uid: string; email?: string; emailVerified: boolean; name?: string };
  }>("/v1/me");
}
