import type { Env, FirebaseIdentity } from "./types";

type JwtHeader = { alg?: string; kid?: string; typ?: string };
type FirebaseJwk = JsonWebKey & { kid?: string; alg?: string; use?: string };\n\ntype JwtPayload = {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  [key: string]: unknown;
};

export class FirebaseKeyFetchError extends Error {
  constructor(message: string) { super(message); this.name = "FirebaseKeyFetchError"; }
}

let jwksCache: { expiresAt: number; keys: FirebaseJwk[] } | undefined;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

async function getSigningKeys(): Promise<FirebaseJwk[]> {
  const now = Date.now();
  if (jwksCache && jwksCache.expiresAt > now) return jwksCache.keys;

  let response: Response;
  try {
    response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  } catch {
    throw new FirebaseKeyFetchError("Firebase signing keys service is temporarily unavailable");
  }
  if (!response.ok) throw new FirebaseKeyFetchError("Firebase signing keys service is temporarily unavailable");

  const body = await response.json() as { keys?: FirebaseJwk[] };
  if (!Array.isArray(body.keys)) throw new Error("Firebase signing keys response was invalid");

  const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 3600);
  jwksCache = { keys: body.keys, expiresAt: now + Math.max(60, maxAge) * 1000 };
  return body.keys;
}

export async function verifyFirebaseIdToken(token: string, env: Env): Promise<FirebaseIdentity> {
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) throw new Error("Firebase authentication is not configured");

  const parts = token.split(".");
  if (token.length > 8192 || parts.length !== 3 || parts.some((part) => !part)) throw new Error("Invalid bearer token");

  const header = decodeJson<JwtHeader>(parts[0]);
  const payload = decodeJson<JwtPayload>(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported token signing algorithm");

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error("Token issuer or audience is invalid");
  }
  if (!payload.sub || payload.sub.length > 128 || payload.sub !== payload.sub.trim()) {
    throw new Error("Token subject is invalid");
  }
  if (!payload.exp || payload.exp <= now || !payload.iat || payload.iat > now + 300 || payload.iat >= payload.exp || payload.exp - payload.iat > 3900) {
    throw new Error("Token is expired or has an invalid issue time");
  }
  if (!payload.auth_time || payload.auth_time > now + 300 || payload.auth_time > payload.iat) throw new Error("Token authentication time is invalid");

  const jwk = (await getSigningKeys()).find((key) => key.kid === header.kid);
  if (!jwk) throw new Error("Token signing key was not found");

  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw new Error("Token signature is invalid");

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : undefined,
    claims: payload,
  };
}

export function readBearerToken(request: Request): string | null {
  const value = request.headers.get("authorization");
  if (!value) return null;
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}
