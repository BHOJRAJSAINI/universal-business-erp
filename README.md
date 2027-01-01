# Universal Business ERP

A production-oriented, multi-company, multi-branch, multi-industry SaaS ERP platform.

## Platform

- **Frontend:** React + TypeScript + Vite.
- **Identity:** Supabase Auth.
- **Relational database:** Supabase PostgreSQL (source of truth).
- **Database region:** Mumbai, India (`ap-south-1`).
- **Backend/API:** Cloudflare Workers for privileged business workflows and integrations.
- **File storage:** Supabase Storage private bucket (`erp-private-documents`) with tenant-scoped RLS policies.
- **Async processing:** Cloudflare Queues.
- **Hosting/CDN:** Cloudflare Pages (`universal-business-erp.pages.dev`).

Firebase Authentication and Firebase SQL Connect are not part of this architecture.

## Supabase configuration

Create a local `.env.local` from `.env.example` and set:

```dotenv
VITE_SUPABASE_URL=https://rtpjqblsobbvqtrbhxtz.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_ERP_API_BASE_URL=https://universal-business-erp-api.bhojrajsaini29.workers.dev
```

Cloudflare Pages production and preview environments are configured with the Supabase URL, publishable key, and API base URL. Use only the publishable key in browser code. Never expose a Supabase secret/service-role key in frontend variables, source control, or client bundles. Store privileged keys as server-side Cloudflare Worker secrets.

## Security principles

1. PostgreSQL is the authoritative store for transactional ERP data.
2. Enable Row Level Security on every table exposed through the Data API.
3. Enforce tenant and branch scope in database policies and trusted server-side workflows.
4. Use deny-by-default role and permission checks.
5. Keep audit events and numbering allocation server-controlled and transaction-safe.
6. Keep private documents in the private Supabase Storage bucket; authorize uploads, reads, updates and deletes through tenant membership and document permissions.
7. Never duplicate authoritative ERP transactions in browser storage or cache systems.

## Product principles

- Multi-company and multi-branch tenant isolation.
- Independent, ungrouped sidebar modules with company-wise activation.
- Industry packages that enable relevant modules without removing shared core capabilities.
- Auditable financial and inventory transactions.
- No fabricated demo records in production data.
- Preserve historical records when modules are deactivated.
- Accessible, responsive, professional UI with register, add, edit, view and workflow screens.

## Core modules

Dashboard; Company Management; Master Management; CRM & Leads; Sales Management; Purchase Management; Inventory Management; Warehouse Management; Manufacturing & Production; Accounting & Finance; GST & Taxation; HR & Payroll; Logistics & Transportation; Export & Import; Project Management; FMS & Automation; Quality Management; Asset Management; Customer Support; Document Management; MIS & Analytics; Communication; POS & Retail; E-Commerce; Legal & Compliance; Industry-Specific Modules; AI Business Assistant; Reports & Analytics; Admin & Settings.

## Industry packages

Manufacturing; Trading & Wholesale; Retail & Supermarket; Construction & Real Estate; Hospital & Healthcare; School & Education; Hotel & Hospitality; Restaurant & Food Business; Automobile & Workshop; Logistics & Transport; Garment & Textile; Jewellery; Agriculture & Farming; Pharma & Medical Distribution; Service & Consultancy.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Configure the Supabase URL and publishable key from the Supabase project's Connect panel. Do not commit `.env.local`.

## Cloudflare deployment

The Cloudflare Pages project `universal-business-erp` is connected to this GitHub repository. Production deploys from `main`; preview deployments are enabled for branches. Build command: `npm run build`; output directory: `dist`.

The API is hosted separately on the Cloudflare Worker `universal-business-erp-api`. PostgreSQL and private file storage remain on Supabase in Mumbai.

## Provisioning status

Supabase schema and private document storage are provisioned. Cloudflare Pages hosting is configured. Production build and authenticated end-to-end CRUD, tenant-isolation, and private-file tests must pass before the application is considered fully production-accepted.
