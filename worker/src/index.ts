import { FirebaseKeyFetchError, readBearerToken, verifyFirebaseIdToken } from "./firebase-auth";
import type { Env, ApiError } from "./types";

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function requestId(): string {
  return crypto.randomUUID();
}

function errorResponse(code: string, message: string, id: string, status: number): Response {
  const body: ApiError = { error: { code, message, requestId: id } };
  return json(body, status);
}

function applyCors(request: Request, response: Response, env: Env): Response {
  const origin = request.headers.get("origin");
  const allowed = (env.CORS_ORIGINS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-frame-options", "DENY");
  if (origin && allowed.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
    headers.set("access-control-allow-headers", "Authorization, Content-Type, X-Request-Id");
    headers.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const suppliedId = request.headers.get("x-request-id");
    const id = suppliedId && /^[a-zA-Z0-9._-]{1,80}$/.test(suppliedId) ? suppliedId : requestId();
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return applyCors(request, new Response(null, { status: 204 }), env);
    if (url.pathname === "/health" && request.method === "GET") {
      return applyCors(request, json({ ok: true, service: "universal-business-erp-api", status: "healthy", requestId: id }), env);
    }

    if (url.pathname === "/v1/me" && request.method === "GET") {
      const token = readBearerToken(request);
      if (!token) return applyCors(request, errorResponse("UNAUTHENTICATED", "A Firebase ID token is required.", id, 401), env);
      try {
        const identity = await verifyFirebaseIdToken(token, env);
        return applyCors(request, json({
          authenticated: true,
          user: { uid: identity.uid, email: identity.email, emailVerified: identity.emailVerified, name: identity.name },
          requestId: id,
        }), env);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Authentication failed";
        const status = message.includes("not configured") || error instanceof FirebaseKeyFetchError ? 503 : 401;
        const code = error instanceof FirebaseKeyFetchError ? "AUTH_PROVIDER_UNAVAILABLE" : status === 503 ? "AUTH_NOT_CONFIGURED" : "INVALID_TOKEN";
        return applyCors(request, errorResponse(code, message, id, status), env);
      }
    }

    if (url.pathname === "/v1/tenant/context" && request.method === "GET") {
      const token = readBearerToken(request);
      if (!token) return applyCors(request, errorResponse("UNAUTHENTICATED", "A Firebase ID token is required.", id, 401), env);
      try {
        await verifyFirebaseIdToken(token, env);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Authentication failed";
        const status = message.includes("not configured") || error instanceof FirebaseKeyFetchError ? 503 : 401;
        const code = error instanceof FirebaseKeyFetchError ? "AUTH_PROVIDER_UNAVAILABLE" : status === 503 ? "AUTH_NOT_CONFIGURED" : "INVALID_TOKEN";
        return applyCors(request, errorResponse(code, message, id, status), env);
      }
      // Tenant membership must be loaded from the authoritative SQL Connect data model.
      // Fail closed until the Firebase project, schema and generated connector are configured.
      if (!env.SQL_CONNECT_GRAPHQL_URL) {
        return applyCors(request, errorResponse("TENANT_STORE_NOT_CONFIGURED", "Tenant membership storage is not configured. No tenant context was granted.", id, 503), env);
      }
      return applyCors(request, errorResponse("TENANT_RESOLVER_PENDING", "The SQL Connect tenant membership resolver must be generated and configured before this endpoint can grant access.", id, 501), env);
    }

    return applyCors(request, errorResponse("NOT_FOUND", "The requested API route was not found.", id, 404), env);
  },
};
