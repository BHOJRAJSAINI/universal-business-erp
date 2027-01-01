# Phase 2 Acceptance Checklist

- [ ] Firebase project selected and project ID configured in a non-secret environment variable.
- [ ] Firebase Authentication sign-in and token refresh tested in the frontend.
- [ ] Worker token verification tests cover valid, expired, wrong-audience, wrong-issuer, malformed and tampered tokens.
- [ ] SQL Connect schema and generated connector reviewed and deployed to a non-production database.
- [ ] Tenant/company/branch membership resolver implemented against SQL Connect.
- [ ] Server-side RBAC role and permission resolution implemented.
- [ ] Tenant/company/branch isolation tests pass for reads, writes, exports and background jobs.
- [ ] Audit persistence is append-only, correlated and redacted.
- [ ] Numbering allocation is transactional and concurrency-tested.
- [ ] Private R2 upload/download authorization and file validation tested.
- [ ] Queue consumers are idempotent, retryable and have dead-letter handling.
- [ ] CI typecheck/build/test gates pass.
- [ ] Cloudflare and Firebase billing, limits, backups and data region are reviewed.
- [ ] No production deployment without explicit approval.

A checkbox may be marked complete only with a test result, workflow run, or review evidence linked in the PR.
