import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

const env: Env = { CORS_ORIGINS: "https://erp.example", FIREBASE_PROJECT_ID: "test-project" };

describe("ERP Worker HTTP boundary", () => {
  it("returns a health response without authentication", async () => {
    const response = await worker.fetch(new Request("https://api.example/health"), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, status: "healthy" });
  });
  it("requires a Firebase ID token for identity", async () => {
    const response = await worker.fetch(new Request("https://api.example/v1/me"), env);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });
  it("does not grant tenant context when the tenant store is missing", async () => {
    const response = await worker.fetch(new Request("https://api.example/v1/tenant/context", { headers: { authorization: "Bearer not-a-real-token" } }), env);
    expect(response.status).toBe(401);
  });
  it("returns a structured 404 for unknown routes", async () => {
    const response = await worker.fetch(new Request("https://api.example/not-found"), env);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
  it("allows CORS only for explicitly configured origins", async () => {
    const allowed = await worker.fetch(new Request("https://api.example/health", { headers: { origin: "https://erp.example" } }), env);
    const denied = await worker.fetch(new Request("https://api.example/health", { headers: { origin: "https://evil.example" } }), env);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://erp.example");
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  });
});
