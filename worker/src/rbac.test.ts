import { describe, expect, it } from "vitest";
import { assertTenantScope, hasPermission, requirePermission } from "./rbac";
import type { TenantContext } from "./types";

const member: TenantContext = {
  tenantId: "tenant-a", companyId: "company-a", branchId: "branch-a",
  userId: "firebase-user-1", roles: ["Sales"], permissions: ["sales.invoice.read"],
};

describe("tenant authorization helpers", () => {
  it("allows only explicitly granted permissions", () => {
    expect(hasPermission(member, "sales.invoice.read")).toBe(true);
    expect(hasPermission(member, "sales.invoice.delete")).toBe(false);
  });
  it("supports an explicit super-admin wildcard", () => {
    expect(hasPermission({ ...member, permissions: ["*"] }, "finance.journal.post")).toBe(true);
  });
  it("denies missing permission", () => {
    expect(() => requirePermission(member, "finance.journal.post")).toThrow(/permission/i);
  });
  it("requires complete tenant identity", () => {
    expect(() => requirePermission({ ...member, tenantId: "" }, "sales.invoice.read")).toThrow(/tenant context/i);
  });
  it("rejects cross-tenant identifiers", () => {
    expect(() => assertTenantScope(member, "tenant-b")).toThrow(/scope mismatch/i);
    expect(() => assertTenantScope(member, "tenant-a")).not.toThrow();
  });
});
