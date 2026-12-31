import { describe, expect, it } from "vitest";
import { readBearerToken } from "./firebase-auth";

describe("Firebase bearer token extraction", () => {
  it("extracts a bearer token case-insensitively", () => {
    const request = new Request("https://erp.example/v1/me", { headers: { authorization: "bEaReR abc.def.ghi" } });
    expect(readBearerToken(request)).toBe("abc.def.ghi");
  });
  it("rejects missing authorization", () => {
    expect(readBearerToken(new Request("https://erp.example/v1/me"))).toBeNull();
  });
  it("rejects non-bearer authorization schemes", () => {
    const request = new Request("https://erp.example/v1/me", { headers: { authorization: "Basic abc" } });
    expect(readBearerToken(request)).toBeNull();
  });
});
