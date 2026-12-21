# Business Finance OS — Development Status

Product owner: **SamTeck Digital**
Architecture: **React + TypeScript + Vite + Tailwind CSS + Apache ECharts + Express + Supabase (PostgreSQL + Auth + RLS + Realtime + Storage)**
Sample data policy: **Zero mock/fake financial data or simulated authentication.**

## Required External Configuration

Configure these secrets in your environment (**Settings → Secrets** in AI Studio or `.env` locally):

1. `SUPABASE_URL` — Project URL from Supabase Dashboard → Project Settings → API
2. `SUPABASE_ANON_KEY` — Public anon key (enforces PostgreSQL RLS)
3. `SUPABASE_SERVICE_ROLE_KEY` — Server-only key (never exposed to the browser; used for AI usage logging and SamTill webhook ingestion)
4. `GEMINI_API_KEY` — Optional server-side key for `/api/ai/chat` (AI Financial Intelligence Assistant)
5. `SAMTILL_WEBHOOK_SECRET` — Optional HMAC-SHA256 secret for `/api/integrations/samtill/events`
6. `MOOLRE_API_USER` — Your Moolre username (`X-API-USER`) for hosted payment links & transaction verification
7. `MOOLRE_API_PUBKEY` — Moolre public API key (`X-API-PUBKEY`) for `/embed/link` and `/open/transact/status`
8. `MOOLRE_ACCOUNT_NUMBER` — Your Moolre receiving account number
9. `MOOLRE_WEBHOOK_SECRET` — Server-only wallet secret for verifying `X-Moolre-Signature` (HMAC-SHA256 with replay protection)
10. `BILLING_CRON_SECRET` — Optional shared secret enabling scheduled calls to `POST /api/admin/lifecycle/run`

## SQL Migrations (Run in Order in Supabase SQL Editor)

1. `supabase/migrations/0001_core_schema.sql` — 45+ relational tables with `NUMERIC(19, 4)` decimal precision, foreign keys, unique idempotency constraints, and 18 granular permission codes.
2. `supabase/migrations/0002_accounting_engine_rpc.sql` — Atomic RPCs (`bootstrap_business_workspace`, `post_journal_entry`, `reverse_journal_entry`, `transfer_funds`, `record_invoice_payment`), auth profile sync trigger, and immutability triggers for posted journals & audit logs.
3. `supabase/migrations/0003_rls_policies.sql` — Strict PostgreSQL Row Level Security isolating businesses, branches, and enforcing segregation of duties on approvals.
4. `supabase/migrations/0004_storage_realtime.sql` — Private `bfos-documents` storage bucket policies and Supabase Realtime publication.
5. `supabase/migrations/0005_platform_admin_rls.sql` — Platform Admin management policies for business status updates, branch visibility, and subscriptions (while keeping tenant ledgers isolated).
6. `supabase/migrations/0006_subscription_entitlement_billing.sql` — Subscription plans, feature entitlements, Enterprise custom overrides, AI credit accounts & activity pricing, Moolre payment transactions & webhook idempotency, lifecycle notifications, atomic RPCs, and hard PostgreSQL enforcement triggers.
7. `supabase/migrations/0007_marketing_enquiries.sql` — `marketing_enquiries` table for public Contact & Enterprise sales enquiries with strict Super Admin-only RLS (public writes go exclusively through the validated, rate-limited Express API).

## Phase Progress

- **Phase 1 — Foundation**: Implemented (`SupabaseSetupView`, `AuthView`, `OnboardingWizard`, multi-business & multi-branch `WorkspaceShell`, dedicated `PlatformAdminShell`, SQL migrations & RLS).
- **Phase 2 — Accounting Engine**: Implemented (`AccountingView`, exact integer-scaled `src/lib/accounting.ts` with unit tests, PostgreSQL atomic RPCs, immutability triggers).
- **Phase 3 — Financial Operations**: Implemented (`BankingView` with MTN MoMo/Telecel Cash/AT Money classifications, CSV reconciliation validator, `OperationsView` for Sales/Invoicing/Expenses/Contacts).
- **Phase 4 — Command Centre & Reporting**: Implemented (`DashboardView` with Apache ECharts and honest empty states, `ReportsView` for P&L, Balance Sheet, AR/AP Ageing, formula-safe CSV export).
- **Phase 5 — AI Intelligence**: Implemented (`server/aiService.ts` + `/api/ai/chat` scoped strictly via caller's Supabase JWT & RLS + `AiAssistantView`, plus atomic AI credit reserve/finalize/refund enforcement).
- **Phase 6 — Integrations & Governance**: Implemented (`GovernanceView` for Documents, Audit Trail, Tax Codes, SamTill POS webhook foundation; live `PlatformAdminShell` for SamTeck Super Admin oversight).
- **Phase 7 — Subscription, Billing, Payment & Entitlements**: Implemented (`0006_subscription_entitlement_billing.sql`, `server/subscriptionService.ts`, `src/lib/entitlements.ts` with unit tests, `FeatureGate`, `BillingView`, `AdminBillingPanel`, Moolre checkout/verify/webhook routes, controlled manual verification with mandatory evidence).
- **Phase 8 — Public Marketing Website & Lead Capture**: Implemented (History API multi-page marketing site: `/`, `/features`, `/solutions`, `/pricing`, `/enterprise`, `/about`, `/contact`, `/faq`, `/legal/*`; live read-only `GET /api/public/plans`; honeypot + rate-limited `POST /api/public/enquiries`; Super Admin `PATCH /api/admin/enquiries/:id` & **Enquiries & Leads** tab; `public/robots.txt`, `public/sitemap.xml`, OG/Twitter/JSON-LD SEO; `?plan=&cycle=` persistence across `/register`, email verification, onboarding, and billing; draft legal policies flagged for counsel review).
- **Pending External Connections**: Live Bank/Mobile Money provider feeds, Moolre credentials (`MOOLRE_API_USER`, `MOOLRE_API_PUBKEY`, `MOOLRE_ACCOUNT_NUMBER`, `MOOLRE_WEBHOOK_SECRET`), Email/SMS delivery provider, SamTill webhook secret.


