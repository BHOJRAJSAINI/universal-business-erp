# Phase 1–2 local setup and verification

## Prerequisites

- Node.js 22 and npm.
- A Firebase project with Authentication enabled.
- Firebase SQL Connect service and Cloud SQL for PostgreSQL in `asia-south1` (Mumbai) when ready to provision.
- Cloudflare account access for Worker/R2/Queues provisioning when ready.
- Never place service-account JSON, private keys, database passwords or Cloudflare tokens in source control.

## Frontend

1. Copy `.env.example` to `.env.local`.
2. Set the Firebase web-app values:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
3. Set `VITE_ERP_API_BASE_URL` to the deployed Worker URL only after the Worker is deployed.
4. In Firebase Console, enable Email/Password sign-in and create/invite initial users using an approved admin process.
5. Run `npm install`, `npm run typecheck`, `npm run build`, then `npm run dev`.

Without the Firebase web configuration, the app deliberately shows a setup screen rather than granting access to the ERP shell.

## Firebase SQL Connect

- The project config is `firebase.json`.
- Service config is `dataconnect/dataconnect.yaml`.
- Schema is `dataconnect/schema/schema.gql`.
- The connector and self-membership queries are under `dataconnect/connector/`.
- Replace `REPLACE_WITH_CLOUD_SQL_INSTANCE_ID` only after the Cloud SQL instance is created and verified.
- Run `npx firebase-tools@latest dataconnect:compile` to validate the schema and generate the typed SDK.
- Review `firebase dataconnect:sql:diff` output before any migration. Do not run destructive or production migrations automatically.
- Deploy only after project ID, billing, instance, IAM, App Check and auth policies have been reviewed.

## Cloudflare Worker

From `worker/` run `npm install`, `npm run typecheck`, and `npm test`.
Configure `FIREBASE_PROJECT_ID` and the exact comma-separated `CORS_ORIGINS` in the Worker environment.
The health route is public. `/v1/me` requires a valid Firebase ID token.
`/v1/tenant/context` intentionally fails closed until the SQL Connect membership resolver is implemented and configured.

## Current implementation boundary

- Firebase sign-in UI and session protection are implemented, but cannot be exercised until the user's Firebase project settings are supplied to the deployment environment.
- SQL Connect schema and self-membership read operations compile in CI; no Cloud SQL instance or Firebase SQL Connect service has been provisioned or migrated.
- The Worker verifies Firebase ID tokens and exposes a health and identity route. Persistent tenant authorization, audit persistence, concurrency-safe numbering, R2 file workflows and queue consumers remain blocked on resource configuration and their implementation gates.
- CI failures must be fixed and rerun before Phase 1 or Phase 2 is marked complete.


## CI workflow

The stacked Phase 2 pull request targets `feat/erp-foundation-phase-1`. That base branch contains the shared CI workflow so the pull request runs frontend typecheck/build, Worker typecheck/tests and SQL Connect compilation against the combined Phase 1 + Phase 2 tree.
