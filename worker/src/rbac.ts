import type { TenantContext } from "./types";

export function hasPermission(context: TenantContext, permission: string): boolean {
  return context.permissions.includes("*") || context.permissions.includes(permission);
}

export function requirePermission(context: TenantContext, permission: string): void {
  if (!context.tenantId || !context.companyId || !context.userId) {
    throw new Error("A verified tenant context is required");
  }
  if (!hasPermission(context, permission)) {
    throw new Error("You do not have permission to perform this action");
  }
}

export function assertTenantScope(context: TenantContext, requestedTenantId: string): void {
  if (!context.tenantId || context.tenantId !== requestedTenantId) {
    throw new Error("Tenant scope mismatch");
  }
}
