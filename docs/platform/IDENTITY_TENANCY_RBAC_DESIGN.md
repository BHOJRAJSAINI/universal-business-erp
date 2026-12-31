# Phase 2 — Identity, Tenancy and RBAC Foundation

## Status

Implementation has started on `feat/phase-2-platform-core`. This document describes the security contract. It is not evidence that Firebase or SQL Connect has been provisioned.

## Identity

- Firebase Authentication is the identity provider.
- The Cloudflare Worker verifies Firebase ID token signature using Google's published secure-token signing keys.
- Validate RS256, key ID, issuer, audience, subject, expiry, issue time and authentication time.
- Never trust a user ID, role, company ID, branch ID or permission supplied in a request body.
- Client tokens are bearer credentials and must never be logged.
- Email verification and any required MFA policy must be enforced by the application policy layer before sensitive actions.

## Tenant and company model

Logical entities to implement in Firebase SQL Connect / Cloud SQL PostgreSQL:

1. Tenant — SaaS customer boundary.
2. Company — legal/business entity within a tenant.
3. Branch — operational location within a company.
4. UserProfile — ERP profile linked to Firebase UID.
5. TenantMembership — user-to-tenant membership and status.
6. CompanyMembership — user-to-company membership.
7. BranchMembership — optional branch scope.
8. Role — tenant-defined or platform-defined role.
9. Permission — stable resource/action permission key.
10. RolePermission — role-to-permission mapping.
11. MembershipRole — membership-to-role assignment.
12. AuditEvent — append-only actor and change history.
13. NumberingSeries — company/branch/document-type numbering configuration.
14. NumberingCounter — concurrency-safe current counter and period.
15. ApprovalPolicy — configurable approval limits and routes.

Every tenant-owned record must carry tenant scope. Company- and branch-owned records must include their respective scope. Use foreign keys, unique constraints and indexes to enforce relationships.

## Authorization sequence

1. Verify Firebase ID token at Worker boundary.
2. Load active tenant membership for the authenticated Firebase UID from the authoritative SQL Connect data model.
3. Validate requested tenant, company and branch against active memberships.
4. Load effective roles and permissions server-side.
5. Check permission key for the requested operation.
6. Apply tenant/company/branch predicates to every read and write.
7. Record audit metadata for successful mutations.
8. Fail closed if membership or permission data cannot be loaded.

Suggested permission keys: `sales.invoice.read`, `sales.invoice.create`, `sales.invoice.approve`, `inventory.stock.adjust`, `finance.journal.post`, `hr.payroll.process`, `admin.user.manage`.

## Shared service contracts

- Numbering: allocate numbers inside a database transaction with a unique constraint; never generate authoritative codes in the browser.
- Audit: append actor UID, tenant/company/branch, action, entity type/id, timestamp, correlation ID and safe before/after metadata. Exclude secrets and unnecessary personal data.
- Files: use private R2 objects, opaque object keys, authorization before issuing short-lived signed access, MIME/size validation and malware scanning integration.
- Notifications: enqueue durable jobs; consumers must be idempotent and support bounded retries and dead-letter handling.
- Cache: KV is non-authoritative only; never cache permission decisions beyond a deliberately short and invalidatable policy.

## Current implementation boundary

- Worker health route is public.
- `GET /v1/me` verifies Firebase ID tokens when `FIREBASE_PROJECT_ID` is configured.
- `GET /v1/tenant/context` verifies identity and fails closed until SQL Connect tenant membership resolution is configured.
- No tenant context is fabricated or granted by the Worker.
- RBAC helpers are deny-by-default utility functions; persistence-backed role loading remains to be connected.
- R2 and Queue bindings are typed as future bindings but are not provisioned.

## Required configuration before integration tests

- Firebase project ID and approved authentication settings.
- Firebase SQL Connect schema, connector and generated server SDK.
- Cloud SQL PostgreSQL instance and verified region/billing.
- Cloudflare Worker environments and secrets.
- Approved CORS origin allowlist.
- R2 bucket and Queue resources only after cost and retention review.

## Acceptance gates

- Invalid, expired, wrong-project and tampered ID tokens are rejected.
- A valid token resolves only the matching Firebase UID.
- Users cannot read or mutate another tenant's data by changing request parameters.
- Cross-company and cross-branch access is denied unless explicitly granted.
- Missing membership, permission store or configuration returns a fail-closed error.
- Number allocation is concurrency-safe and never duplicates within its scope.
- Audit events are append-only and contain no credentials or raw tokens.
