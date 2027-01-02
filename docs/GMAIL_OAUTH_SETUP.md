# Company-wise Gmail OAuth setup

The ERP Gmail integration uses Google OAuth authorization-code flow. Google tokens are stored encrypted by the Cloudflare Worker; never place credentials in frontend environment variables or Git.

## Google Cloud setup

1. Create/select the Google Cloud project for Universal Business ERP.
2. Enable **Gmail API**.
3. Configure Google Auth Platform branding and add the required test users while the OAuth app is in Testing.
4. Create an OAuth client of type **Web application**.
5. Add this exact Authorized redirect URI:

`https://universal-business-erp-api.bhojrajsaini29.workers.dev/v1/integrations/google/gmail/callback`

6. Keep the OAuth Client ID and Client Secret private.

The integration requests `openid`, `email`, and `https://www.googleapis.com/auth/gmail.send`. Public production use of Gmail restricted/sensitive scopes may require Google's OAuth verification. Testing-mode refresh-token lifetime and user limits are governed by Google's current OAuth publishing rules.

## Cloudflare Worker Secrets

Configure the following secrets on `universal-business-erp-api` (never in `wrangler.toml`):

- `GOOGLE_CLIENT_ID`: OAuth web client ID.
- `GOOGLE_CLIENT_SECRET`: OAuth web client secret.
- `GOOGLE_OAUTH_REDIRECT_URI`: exact callback URI above.
- `GOOGLE_OAUTH_STATE_SECRET`: random high-entropy secret used to sign short-lived OAuth state.
- `GOOGLE_GMAIL_ENCRYPTION_KEY`: base64-encoded 32-byte random AES-GCM key dedicated to Gmail credentials.
- `SUPABASE_SECRET_KEY`: server-side Supabase service-role key (legacy JWT service_role key accepted by PostgREST); never use the publishable/anon key here.
- `FRONTEND_URL` (optional): production frontend origin; defaults to `https://universal-business-erp.pages.dev`.

Existing `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORS_ORIGINS` remain public Worker variables. Do not reuse `MAYTAPI_ENCRYPTION_KEY` for Gmail.

## Admin Settings

1. Open **Settings → Gmail Integration**.
2. Select the company.
3. Click **Connect Google account** and approve access with the intended company mailbox.
4. Configure sender display name, Reply-To, signature, enable/disable sending, and workflow notification preferences.
5. Send a test email and review the company email history.
6. Repeat for each company that needs a separate Gmail mailbox.

The integration stores company-specific provider settings and delivery logs. Gmail refresh tokens are encrypted server-side and are never returned to the browser. Disconnect removes the company's saved integration record; revoke app access from the Google Account security page as well if you want to revoke the grant at Google.

## Deployment and validation

Apply migration `20270102110000_company_gmail_oauth_settings.sql`, deploy the Worker and frontend, configure all required Worker Secrets, then complete one real Google OAuth connection and send a test email. A code build alone does not prove Gmail delivery or Google OAuth verification.
