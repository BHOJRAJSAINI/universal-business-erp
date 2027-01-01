# Universal Business ERP API Worker

## Local development

```bash
npm install
npm run typecheck
npm test
npm run dev
```

## Required Worker variables

- `FIREBASE_PROJECT_ID`: Firebase project ID used to validate ID token audience and issuer.
- `CORS_ORIGINS`: comma-separated exact HTTPS origins allowed to call this API.

Set these with Wrangler environment variables/secrets. Do not commit credentials.

## Routes

- `GET /health`: public health check.
- `GET /v1/me`: validates a Firebase ID token and returns the verified identity.
- `GET /v1/tenant/context`: validates identity, then returns a fail-closed response until a persistence-backed SQL Connect membership resolver is implemented.

## Security invariants

- The Worker never trusts caller-supplied user, tenant, company, branch, role or permission IDs.
- Firebase ID tokens are signature-verified against Google's published secure-token JWK set.
- Unknown origins do not receive CORS permission.
- Error responses are structured and cache-disabled.
- Tenant context is never invented or inferred from browser state.
- No business mutation routes should be added until tenant membership, company/branch scope and server-side RBAC are backed by the authoritative database.
