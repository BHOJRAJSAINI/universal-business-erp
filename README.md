# Universal Business ERP

A production-oriented, multi-company, multi-branch, multi-industry SaaS ERP platform.

## Project status

**Phase 1 — Foundation and architecture**

This repository is being initialized from the approved ERP requirements. The repository was verified as empty before the first commit.

## Approved platform direction

- **Frontend:** React + TypeScript + Tailwind CSS; responsive web application and PWA.
- **Identity:** Firebase Authentication.
- **Relational database:** PostgreSQL through Firebase SQL Connect / Cloud SQL.
- **Database region target:** Mumbai, India (`asia-south1`), subject to service and billing availability.
- **Backend/API:** Cloudflare Workers.
- **File storage:** Cloudflare R2 (provision only after configuration and cost review).
- **Async processing:** Cloudflare Queues where needed.
- **Caching/configuration:** Cloudflare KV only for non-authoritative cache/config data.
- **Delivery/security:** Cloudflare CDN, WAF and suitable application protections.

PostgreSQL is the source of truth for transactional ERP data. Do not duplicate authoritative transactions in Firestore, D1, KV, or browser storage.

## Product principles

1. Strict tenant isolation across companies and branches.
2. Independent, ungrouped sidebar modules with company-wise activation.
3. Industry packages that enable relevant modules without removing shared core capabilities.
4. Server-side authorization and validation for every protected operation.
5. Auditable financial and inventory transactions.
6. No fabricated demo records in production data.
7. Preserve historical records when modules are deactivated.
8. Accessible, responsive, professional UI with list, form, dashboard and workflow views.

## Core modules

Dashboard; Company Management; Master Management; CRM & Leads; Sales Management; Purchase Management; Inventory Management; Warehouse Management; Manufacturing & Production; Accounting & Finance; GST & Taxation; HR & Payroll; Logistics & Transportation; Export & Import; Project Management; FMS & Automation; Quality Management; Asset Management; Customer Support; Document Management; MIS & Analytics; Communication; POS & Retail; E-Commerce; Legal & Compliance; Industry-Specific Modules; AI Business Assistant; Reports & Analytics; Admin & Settings.

## Industry packages

Manufacturing; Trading & Wholesale; Retail & Supermarket; Construction & Real Estate; Hospital & Healthcare; School & Education; Hotel & Hospitality; Restaurant & Food Business; Automobile & Workshop; Logistics & Transport; Garment & Textile; Jewellery; Agriculture & Farming; Pharma & Medical Distribution; Service & Consultancy.

## Local development

Setup instructions will be added after the application framework, Firebase project, and Cloudflare deployment configuration are verified. Never commit credentials. Use environment variables and platform secret stores.

## Current limitations

Firebase and Cloudflare resources have not yet been provisioned for this project. No deployment or production database is configured yet.
