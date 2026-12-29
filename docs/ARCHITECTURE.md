# Architecture Decision Record — Initial Platform

**Status:** Proposed baseline based on the approved project direction  
**Database region target:** `asia-south1` (Mumbai, India)

## 1. System boundaries

- React client: presentation, navigation, client-side interaction and PWA shell.
- Firebase Authentication: user identity and sign-in lifecycle.
- Cloudflare Workers: trusted API boundary, business rules, tenant authorization, validation, integrations and webhook handling.
- Firebase SQL Connect backed by Cloud SQL PostgreSQL: authoritative relational data store.
- Cloudflare R2: object/file storage for documents and attachments.
- Cloudflare Queues: retryable asynchronous work such as notifications, exports and integration sync.
- Cloudflare KV: disposable cache and non-sensitive configuration only.

## 2. Data ownership

PostgreSQL owns companies, branches, users' tenant memberships, roles, permissions, masters, documents, transactions, inventory ledgers, accounting entries, approvals, audit events and reporting data.

Do not use KV, browser storage, Firestore or D1 as a second source of truth for ERP transactions.

## 3. Multi-tenant security

- Every tenant-owned row must be scoped by company/tenant identifier.
- Branch-scoped records must also carry a branch identifier where applicable.
- Derive the authenticated identity from verified Firebase tokens at the Worker boundary.
- Resolve tenant membership and permissions server-side on every request.
- Never trust tenant, branch, role, price, tax or approval values supplied only by the browser.
- Add database constraints and indexes for tenant-scoped uniqueness and relationships.
- Record actor, tenant, branch, action, timestamp and relevant change metadata in audit events.
- Keep secrets in Cloudflare/Firebase secret management, never in Git.

## 4. Module architecture

- Shared platform services: tenancy, identity, authorization, audit, numbering, files, notifications, workflow and reporting.
- Core business modules: independently navigable and independently permissioned.
- Industry packages: declarative module/feature bundles layered on the core.
- Company configuration controls enabled modules and workflow settings.
- Deactivation hides or blocks new use but does not delete historical records.

## 5. Reliability and operations

- Use database transactions for multi-record financial, stock and result-like operations.
- Make external webhook and queue consumers idempotent.
- Apply bounded retries and dead-letter handling for asynchronous tasks.
- Use structured logs with correlation IDs; redact personal and secret data.
- Backups, retention, recovery objectives and restore tests must be defined before production launch.

## 6. Decisions still requiring verification

- Confirm Firebase SQL Connect availability, supported region and current billing requirements for the selected Firebase project.
- Confirm Cloudflare account plan, Worker limits, R2 availability and any paid feature costs.
- Confirm domain, production environments and deployment ownership.
- Finalize schema and API contracts after the tenant, company, branch and permission model is reviewed.

No cloud resource has been created by this document.
