-- Business Finance OS (SamTeck Digital)
-- Migration 0001: Core Relational Schema (PostgreSQL / Supabase)
-- Strict decimal precision: NUMERIC(19, 4) for all monetary amounts.
-- Zero sample or mock financial records are seeded here.

create extension if not exists "pgcrypto";

-- ============================================================
-- 1. IDENTITY & PLATFORM ADMINISTRATION
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  phone text,
  avatar_url text,
  job_title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null default 'super_admin' check (role in ('super_admin', 'support', 'operations')),
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 2. MULTI-BUSINESS & MULTI-BRANCH WORKSPACE
-- ============================================================

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  business_type text not null default 'limited_company',
  industry text not null default 'retail',
  country text not null default 'GH',
  base_currency text not null default 'GHS',
  time_zone text not null default 'Africa/Accra',
  financial_year_start_month smallint not null default 1 check (financial_year_start_month between 1 and 12),
  email text,
  phone text,
  address text,
  city text,
  tax_id text,
  accounting_basis text not null default 'accrual' check (accounting_basis in ('accrual', 'cash')),
  inventory_valuation_method text not null default 'weighted_average' check (inventory_valuation_method in ('weighted_average', 'fifo')),
  enforce_segregation_of_duties boolean not null default true,
  approval_threshold numeric(19, 4) not null default 0 check (approval_threshold >= 0),
  onboarding_completed boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null,
  is_headquarters boolean not null default false,
  address text,
  city text,
  phone text,
  email text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code)
);

create table if not exists public.business_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'invited', 'suspended')),
  all_branches_access boolean not null default false,
  invited_by uuid references public.profiles(id),
  joined_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, user_id)
);

create table if not exists public.branch_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  membership_id uuid not null references public.business_memberships(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (branch_id, membership_id)
);

-- ============================================================
-- 3. ROLES, PERMISSIONS & INVITATIONS
-- ============================================================

create table if not exists public.permissions (
  code text primary key,
  module text not null,
  description text not null
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, slug)
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key (role_id, permission_code)
);

create table if not exists public.membership_roles (
  membership_id uuid not null references public.business_memberships(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  primary key (membership_id, role_id)
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null,
  role_id uuid not null references public.roles(id) on delete restrict,
  branch_ids uuid[] not null default '{}',
  all_branches_access boolean not null default false,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid not null references public.profiles(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 4. MULTI-CURRENCY & TAX CONFIGURATION
-- ============================================================

create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  from_currency text not null,
  to_currency text not null,
  rate numeric(19, 8) not null check (rate > 0),
  effective_date date not null,
  source text not null default 'manual',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (business_id, from_currency, to_currency, effective_date)
);

-- ============================================================
-- 5. ACCOUNTING ENGINE (CHART OF ACCOUNTS, PERIODS, JOURNALS)
-- ============================================================

create table if not exists public.chart_of_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null,
  account_type text not null check (account_type in ('asset', 'liability', 'equity', 'revenue', 'cogs', 'expense')),
  category text not null,
  description text,
  parent_id uuid references public.chart_of_accounts(id) on delete restrict,
  normal_balance text not null check (normal_balance in ('debit', 'credit')),
  is_system boolean not null default false,
  is_control_account boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code)
);

create table if not exists public.tax_codes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null,
  rate numeric(7, 4) not null check (rate >= 0 and rate <= 100),
  tax_type text not null default 'vat' check (tax_type in ('vat', 'nhil', 'getfund', 'covid_levy', 'withholding', 'sales_tax', 'custom')),
  pricing_mode text not null default 'exclusive' check (pricing_mode in ('exclusive', 'inclusive')),
  ledger_account_id uuid references public.chart_of_accounts(id),
  jurisdiction text not null default 'GH',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, code)
);

create table if not exists public.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  status text not null default 'open' check (status in ('open', 'closing', 'closed', 'locked')),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  reopened_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  unique (business_id, start_date, end_date)
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  period_id uuid references public.accounting_periods(id) on delete restrict,
  entry_number text not null,
  entry_date date not null,
  entry_type text not null default 'manual' check (entry_type in ('manual', 'system', 'opening', 'adjusting', 'reversing', 'period_end', 'inter_branch')),
  description text not null,
  reference text,
  source_module text,
  source_id uuid,
  currency text not null default 'GHS',
  exchange_rate numeric(19, 8) not null default 1 check (exchange_rate > 0),
  total_debit numeric(19, 4) not null default 0 check (total_debit >= 0),
  total_credit numeric(19, 4) not null default 0 check (total_credit >= 0),
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'posted', 'reversed')),
  reversed_by_entry_id uuid references public.journal_entries(id),
  reversal_of_entry_id uuid references public.journal_entries(id),
  is_inter_branch_elimination boolean not null default false,
  idempotency_key text,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  posted_by uuid references public.profiles(id),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, entry_number),
  unique (business_id, idempotency_key)
);

create table if not exists public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  journal_entry_id uuid not null references public.journal_entries(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  account_id uuid not null references public.chart_of_accounts(id) on delete restrict,
  description text,
  debit numeric(19, 4) not null default 0 check (debit >= 0),
  credit numeric(19, 4) not null default 0 check (credit >= 0),
  currency text not null default 'GHS',
  foreign_amount numeric(19, 4),
  line_order smallint not null default 0,
  created_at timestamptz not null default now(),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

-- ============================================================
-- 6. CASH, BANKING & MOBILE MONEY ACCOUNTS
-- ============================================================

create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  ledger_account_id uuid not null references public.chart_of_accounts(id) on delete restrict,
  name text not null,
  account_type text not null check (account_type in ('cash', 'petty_cash', 'bank', 'mtn_momo', 'telecel_cash', 'at_money', 'other')),
  institution_name text,
  account_number_masked text,
  currency text not null default 'GHS',
  provider_connection_status text not null default 'manual' check (provider_connection_status in ('manual', 'pending_credentials', 'connected', 'error')),
  imported_statement_balance numeric(19, 4),
  imported_statement_date date,
  confirmed_provider_balance numeric(19, 4),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  journal_entry_id uuid references public.journal_entries(id),
  transaction_date date not null,
  transaction_type text not null check (transaction_type in ('deposit', 'withdrawal', 'transfer_in', 'transfer_out', 'bank_charge', 'customer_payment', 'supplier_payment', 'expense')),
  amount numeric(19, 4) not null check (amount > 0),
  direction text not null check (direction in ('in', 'out')),
  reference text,
  description text not null,
  reconciled boolean not null default false,
  reconciliation_match_id uuid,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 7. CUSTOMERS, SUPPLIERS, INVOICING & PAYABLES
-- ============================================================

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  name text not null,
  company_name text,
  email text,
  phone text,
  address text,
  city text,
  tax_id text,
  credit_terms_days integer not null default 30 check (credit_terms_days >= 0),
  credit_limit numeric(19, 4) not null default 0 check (credit_limit >= 0),
  notes text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  name text not null,
  company_name text,
  email text,
  phone text,
  address text,
  city text,
  tax_id text,
  payment_terms_days integer not null default 30 check (payment_terms_days >= 0),
  notes text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  quote_number text not null,
  issue_date date not null,
  valid_until date not null,
  currency text not null default 'GHS',
  subtotal numeric(19, 4) not null default 0,
  tax_total numeric(19, 4) not null default 0,
  discount_total numeric(19, 4) not null default 0,
  total_amount numeric(19, 4) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'expired', 'declined', 'converted')),
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, quote_number)
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  invoice_number text not null,
  issue_date date not null,
  due_date date not null,
  currency text not null default 'GHS',
  exchange_rate numeric(19, 8) not null default 1 check (exchange_rate > 0),
  subtotal numeric(19, 4) not null default 0 check (subtotal >= 0),
  discount_total numeric(19, 4) not null default 0 check (discount_total >= 0),
  tax_total numeric(19, 4) not null default 0 check (tax_total >= 0),
  total_amount numeric(19, 4) not null default 0 check (total_amount >= 0),
  amount_paid numeric(19, 4) not null default 0 check (amount_paid >= 0),
  balance_due numeric(19, 4) not null default 0 check (balance_due >= 0),
  status text not null default 'draft' check (status in ('draft', 'approved', 'issued', 'partially_paid', 'paid', 'cancelled', 'credited')),
  journal_entry_id uuid references public.journal_entries(id),
  notes text,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, invoice_number)
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  quantity numeric(19, 4) not null check (quantity > 0),
  unit_price numeric(19, 4) not null check (unit_price >= 0),
  discount_amount numeric(19, 4) not null default 0 check (discount_amount >= 0),
  tax_code_id uuid references public.tax_codes(id),
  tax_rate numeric(7, 4) not null default 0,
  tax_inclusive boolean not null default false,
  tax_amount numeric(19, 4) not null default 0,
  line_total numeric(19, 4) not null default 0,
  revenue_account_id uuid references public.chart_of_accounts(id),
  line_order smallint not null default 0
);

create table if not exists public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  payment_number text not null,
  payment_date date not null,
  amount numeric(19, 4) not null check (amount > 0),
  currency text not null default 'GHS',
  exchange_rate numeric(19, 8) not null default 1 check (exchange_rate > 0),
  payment_method text not null default 'bank_transfer',
  reference text,
  journal_entry_id uuid references public.journal_entries(id),
  idempotency_key text,
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (business_id, payment_number),
  unique (business_id, idempotency_key)
);

create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_payment_id uuid not null references public.customer_payments(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  allocated_amount numeric(19, 4) not null check (allocated_amount > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  classification text not null default 'operating_expense' check (classification in (
    'operating_expense',
    'inventory_purchase',
    'asset_acquisition',
    'prepayment',
    'loan_repayment',
    'owner_withdrawal'
  )),
  default_account_id uuid references public.chart_of_accounts(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.supplier_bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  bill_number text not null,
  bill_date date not null,
  due_date date not null,
  currency text not null default 'GHS',
  exchange_rate numeric(19, 8) not null default 1 check (exchange_rate > 0),
  subtotal numeric(19, 4) not null default 0 check (subtotal >= 0),
  tax_total numeric(19, 4) not null default 0 check (tax_total >= 0),
  total_amount numeric(19, 4) not null default 0 check (total_amount >= 0),
  amount_paid numeric(19, 4) not null default 0 check (amount_paid >= 0),
  balance_due numeric(19, 4) not null default 0 check (balance_due >= 0),
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'partially_paid', 'paid', 'cancelled')),
  journal_entry_id uuid references public.journal_entries(id),
  notes text,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, bill_number)
);

create table if not exists public.supplier_bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.supplier_bills(id) on delete cascade,
  description text not null,
  classification text not null default 'operating_expense' check (classification in (
    'operating_expense',
    'inventory_purchase',
    'asset_acquisition',
    'prepayment',
    'loan_repayment',
    'owner_withdrawal'
  )),
  quantity numeric(19, 4) not null check (quantity > 0),
  unit_price numeric(19, 4) not null check (unit_price >= 0),
  tax_code_id uuid references public.tax_codes(id),
  tax_amount numeric(19, 4) not null default 0,
  line_total numeric(19, 4) not null default 0,
  account_id uuid references public.chart_of_accounts(id),
  line_order smallint not null default 0
);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_bill_id uuid references public.supplier_bills(id),
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  payment_number text not null,
  payment_date date not null,
  amount numeric(19, 4) not null check (amount > 0),
  currency text not null default 'GHS',
  exchange_rate numeric(19, 8) not null default 1 check (exchange_rate > 0),
  payment_method text not null default 'bank_transfer',
  reference text,
  journal_entry_id uuid references public.journal_entries(id),
  idempotency_key text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (business_id, payment_number),
  unique (business_id, idempotency_key)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  category_id uuid references public.expense_categories(id),
  supplier_id uuid references public.suppliers(id),
  financial_account_id uuid references public.financial_accounts(id),
  debit_account_id uuid references public.chart_of_accounts(id),
  expense_number text not null,
  expense_date date not null,
  classification text not null default 'operating_expense' check (classification in (
    'operating_expense',
    'inventory_purchase',
    'asset_acquisition',
    'prepayment',
    'loan_repayment',
    'owner_withdrawal'
  )),
  description text not null,
  amount numeric(19, 4) not null check (amount > 0),
  tax_amount numeric(19, 4) not null default 0 check (tax_amount >= 0),
  currency text not null default 'GHS',
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'posted', 'rejected')),
  journal_entry_id uuid references public.journal_entries(id),
  receipt_document_id uuid,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, expense_number)
);

-- ============================================================
-- 8. BANK RECONCILIATION
-- ============================================================

create table if not exists public.bank_statement_imports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  file_name text not null,
  total_rows integer not null default 0,
  valid_rows integer not null default 0,
  invalid_rows integer not null default 0,
  duplicate_rows integer not null default 0,
  validation_errors jsonb not null default '[]'::jsonb,
  imported_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.bank_statement_imports(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  line_date date not null,
  description text not null,
  reference text,
  amount numeric(19, 4) not null,
  balance numeric(19, 4),
  fingerprint_hash text not null,
  status text not null default 'unmatched' check (status in ('unmatched', 'matched', 'partial', 'ignored')),
  created_at timestamptz not null default now(),
  unique (financial_account_id, fingerprint_hash)
);

create table if not exists public.reconciliation_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  financial_account_id uuid not null references public.financial_accounts(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  statement_closing_balance numeric(19, 4) not null default 0,
  ledger_closing_balance numeric(19, 4) not null default 0,
  difference numeric(19, 4) not null default 0,
  status text not null default 'in_progress' check (status in ('in_progress', 'pending_review', 'completed')),
  completed_by uuid references public.profiles(id),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.reconciliation_matches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  session_id uuid references public.reconciliation_sessions(id) on delete cascade,
  statement_line_id uuid not null references public.bank_statement_lines(id) on delete restrict,
  cash_transaction_id uuid not null references public.cash_transactions(id) on delete restrict,
  matched_amount numeric(19, 4) not null check (matched_amount > 0),
  match_type text not null default 'manual' check (match_type in ('exact', 'partial', 'manual')),
  matched_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 9. BUDGETING & FORECASTING
-- ============================================================

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  name text not null,
  fiscal_year integer not null,
  period_type text not null default 'monthly' check (period_type in ('monthly', 'quarterly', 'annual')),
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'archived')),
  notes text,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets(id) on delete cascade,
  account_id uuid not null references public.chart_of_accounts(id) on delete restrict,
  period_month smallint check (period_month between 1 and 12),
  target_amount numeric(19, 4) not null check (target_amount >= 0),
  assumptions text
);

-- ============================================================
-- 10. INVENTORY & SAMTILL POS INTEGRATIONS
-- ============================================================

create table if not exists public.inventory_integrations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  provider text not null check (provider in ('samtill_pos', 'custom_pos', 'ecommerce', 'inventory_service')),
  display_name text not null,
  api_key_hash text,
  status text not null default 'not_connected' check (status in ('not_connected', 'pending_credentials', 'active', 'error', 'paused')),
  last_synced_at timestamptz,
  config jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.integration_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  integration_id uuid not null references public.inventory_integrations(id) on delete cascade,
  branch_id uuid references public.branches(id),
  event_type text not null,
  idempotency_key text not null,
  source_reference text,
  payload jsonb not null,
  status text not null default 'received' check (status in ('received', 'validated', 'posted', 'duplicate', 'failed')),
  error_message text,
  retry_count integer not null default 0,
  journal_entry_id uuid references public.journal_entries(id),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (integration_id, idempotency_key)
);

-- ============================================================
-- 11. DOCUMENTS, NOTIFICATIONS, APPROVALS & IMMUTABLE AUDIT
-- ============================================================

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  entity_type text not null,
  entity_id uuid,
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 26214400),
  upload_status text not null default 'uploaded' check (upload_status in ('uploading', 'uploaded', 'failed')),
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  user_id uuid references public.profiles(id) on delete cascade,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'success', 'warning', 'error')),
  title text not null,
  body text not null,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  entity_type text not null,
  entity_id uuid not null,
  amount numeric(19, 4) not null default 0,
  summary text not null,
  requested_by uuid not null references public.profiles(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.approval_actions (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.approvals(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  action text not null check (action in ('submitted', 'approved', 'rejected', 'commented', 'cancelled')),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 12. SUBSCRIPTIONS & AI USAGE TRACKING
-- ============================================================

create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  billing_currency text not null default 'GHS',
  monthly_price numeric(19, 4),
  annual_price numeric(19, 4),
  max_users integer,
  max_branches integer,
  max_ai_requests_monthly integer,
  storage_limit_mb integer,
  features jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade unique,
  plan_id uuid references public.subscription_plans(id),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired')),
  trial_ends_at timestamptz,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  external_gateway_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  user_id uuid not null references public.profiles(id),
  model text not null,
  prompt_summary text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  status text not null default 'completed' check (status in ('completed', 'failed', 'rate_limited')),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 13. PERFORMANCE INDEXES
-- ============================================================

create index if not exists idx_branches_business on public.branches(business_id);
create index if not exists idx_memberships_user on public.business_memberships(user_id);
create index if not exists idx_memberships_business on public.business_memberships(business_id);
create index if not exists idx_coa_business_type on public.chart_of_accounts(business_id, account_type);
create index if not exists idx_journal_entries_lookup on public.journal_entries(business_id, branch_id, entry_date, status);
create index if not exists idx_journal_lines_account on public.journal_lines(business_id, account_id);
create index if not exists idx_journal_lines_entry on public.journal_lines(journal_entry_id);
create index if not exists idx_cash_tx_account_date on public.cash_transactions(business_id, financial_account_id, transaction_date);
create index if not exists idx_invoices_business_status on public.invoices(business_id, branch_id, status, due_date);
create index if not exists idx_bills_business_status on public.supplier_bills(business_id, branch_id, status, due_date);
create index if not exists idx_expenses_business_date on public.expenses(business_id, branch_id, expense_date, status);
create index if not exists idx_notifications_user on public.notifications(business_id, user_id, is_read, created_at desc);
create index if not exists idx_audit_logs_business on public.audit_logs(business_id, created_at desc);
create index if not exists idx_integration_events_lookup on public.integration_events(business_id, status, received_at desc);

-- ============================================================
-- 14. SYSTEM PERMISSIONS CATALOG (Metadata, not fake data)
-- ============================================================

insert into public.permissions (code, module, description) values
  ('financials.view', 'dashboard', 'View financial records and executive command centre'),
  ('transactions.create', 'transactions', 'Create draft financial transactions'),
  ('transactions.edit_draft', 'transactions', 'Edit draft financial transactions'),
  ('transactions.submit', 'approvals', 'Submit transactions for approval'),
  ('transactions.approve', 'approvals', 'Approve financial transactions within policy'),
  ('journals.post', 'accounting', 'Post balanced double-entry journal entries'),
  ('journals.reverse', 'accounting', 'Create reversing journal entries for posted records'),
  ('periods.manage', 'accounting', 'Close, lock, and reopen accounting periods'),
  ('customers.manage', 'contacts', 'Create and edit customers and quotations'),
  ('suppliers.manage', 'contacts', 'Create and edit suppliers and supplier bills'),
  ('banking.manage', 'banking', 'Manage cash, bank, and mobile money accounts and reconciliation'),
  ('branches.manage', 'branches', 'Create, edit, activate, and deactivate branches'),
  ('reports.view', 'reports', 'View financial statements and analytical reports'),
  ('reports.export', 'reports', 'Export financial statements and ledger reports'),
  ('users.manage', 'settings', 'Invite users, manage roles, permissions, and branch access'),
  ('settings.manage', 'settings', 'Manage business settings, chart of accounts, currencies, and tax codes'),
  ('subscriptions.manage', 'settings', 'View and manage subscription plans and billing settings'),
  ('ai.use', 'ai', 'Use the scoped AI Financial Intelligence Assistant')
on conflict (code) do nothing;
