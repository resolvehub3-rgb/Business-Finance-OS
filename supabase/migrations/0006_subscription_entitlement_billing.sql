-- Business Finance OS (SamTeck Digital)
-- Migration 0006: Subscription, Entitlement, Payment, Lifecycle & AI Credit Engine
-- Additive & non-destructive: preserves all existing workspaces, ledgers, and records.
-- Zero mock customer/payment records. Initial rows in subscription_plans, plan_features,
-- ai_activity_pricing, and subscription_billing_settings are editable commercial config.

-- ============================================================
-- 1. EXTEND EXISTING SUBSCRIPTION TABLES SAFELY
-- ============================================================

alter table public.subscription_plans
  add column if not exists max_transactions_monthly integer,
  add column if not exists monthly_ai_credits integer,
  add column if not exists is_custom_price boolean not null default false,
  add column if not exists grace_period_days smallint not null default 7,
  add column if not exists tier_rank smallint not null default 0;

alter table public.subscriptions
  add column if not exists started_at timestamptz not null default now(),
  add column if not exists next_payment_due_at timestamptz,
  add column if not exists grace_period_end_at timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists cancelled_at timestamptz,
  add column if not exists pending_plan_id uuid references public.subscription_plans(id),
  add column if not exists pending_billing_cycle text check (pending_billing_cycle in ('monthly', 'annual')),
  add column if not exists renewal_mode text not null default 'manual' check (renewal_mode in ('manual', 'scheduled_reminder')),
  add column if not exists suspended_reason text;

-- Expand allowed subscription lifecycle states safely
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions
  add constraint subscriptions_status_check
  check (status in (
    'pending_payment',
    'trialing',
    'active',
    'renewal_due',
    'past_due',
    'grace_period',
    'suspended',
    'expired',
    'cancelled'
  ));

alter table public.ai_usage_records
  add column if not exists subscription_id uuid references public.subscriptions(id) on delete set null,
  add column if not exists request_id text,
  add column if not exists activity_type text not null default 'simple_question',
  add column if not exists credits_consumed integer not null default 0,
  add column if not exists provider_cost_usd numeric(12, 6) not null default 0;

create unique index if not exists idx_ai_usage_records_request_id
  on public.ai_usage_records(request_id) where request_id is not null;

-- ============================================================
-- 2. NEW COMMERCIAL, ENTITLEMENT, BILLING & AI CREDIT TABLES
-- ============================================================

create table if not exists public.plan_features (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.subscription_plans(id) on delete cascade,
  feature_code text not null,
  feature_label text not null,
  enabled boolean not null default true,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, feature_code)
);

create table if not exists public.enterprise_custom_entitlements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade unique,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  custom_monthly_price numeric(19, 4),
  custom_annual_price numeric(19, 4),
  billing_currency text not null default 'GHS',
  max_branches integer,
  max_users integer,
  max_transactions_monthly integer,
  monthly_ai_credits integer,
  storage_limit_mb integer,
  feature_overrides jsonb not null default '{}'::jsonb,
  billing_arrangement_notes text,
  configured_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_billing_settings (
  id smallint primary key default 1 check (id = 1),
  default_grace_period_days smallint not null default 7,
  reminder_days_before integer[] not null default array[7, 3, 0],
  ai_warning_thresholds integer[] not null default array[80, 90, 100],
  refund_on_ai_failure boolean not null default true,
  credit_topups_enabled boolean not null default false,
  default_currency text not null default 'GHS',
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_activity_pricing (
  activity_code text primary key,
  display_name text not null,
  description text,
  credits_cost integer not null check (credits_cost >= 0),
  is_active boolean not null default true,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_credit_packages (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  credits integer not null check (credits > 0),
  price numeric(19, 4) not null check (price >= 0),
  currency text not null default 'GHS',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_credit_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade unique,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  allowance_credits integer not null default 0 check (allowance_credits >= 0),
  purchased_credits integer not null default 0 check (purchased_credits >= 0),
  used_credits integer not null default 0 check (used_credits >= 0),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  cycle_start timestamptz not null default now(),
  cycle_end timestamptz not null default (now() + interval '1 month'),
  warning_80_sent boolean not null default false,
  warning_90_sent boolean not null default false,
  warning_100_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  credit_account_id uuid not null references public.ai_credit_accounts(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  user_id uuid references public.profiles(id),
  request_id text,
  idempotency_key text not null unique,
  tx_type text not null check (tx_type in ('grant', 'reserve', 'commit', 'refund', 'purchase', 'adjustment', 'expire')),
  activity_type text,
  credits_delta integer not null,
  balance_after integer not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  plan_id uuid references public.subscription_plans(id),
  credit_package_id uuid references public.ai_credit_packages(id),
  initiated_by uuid references public.profiles(id),
  reference text not null unique,
  idempotency_key text not null unique,
  provider text not null default 'moolre',
  provider_transaction_id text,
  payment_method text,
  purpose text not null default 'subscription' check (purpose in ('subscription', 'renewal', 'upgrade', 'ai_credit_pack')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  amount numeric(19, 4) not null check (amount >= 0),
  currency text not null default 'GHS',
  proration_credit numeric(19, 4) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed', 'refunded', 'suspicious', 'cancelled')),
  verification_source text check (verification_source in ('webhook', 'provider_verify', 'manual_admin')),
  receipt_number text unique,
  evidence_note text,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  failure_reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text not null,
  payment_reference text,
  signature_valid boolean not null default false,
  processing_status text not null default 'received' check (processing_status in ('received', 'processed', 'duplicate', 'ignored', 'failed', 'suspicious')),
  error_message text,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);

create table if not exists public.subscription_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  actor_id uuid references public.profiles(id),
  event_type text not null,
  previous_status text,
  new_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  event_type text not null,
  target_date date not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'sms')),
  title text not null,
  body text not null,
  delivery_status text not null default 'sent' check (delivery_status in ('pending', 'sent', 'failed', 'provider_not_configured')),
  created_at timestamptz not null default now(),
  unique (subscription_id, event_type, target_date, channel)
);

-- Indexes
create index if not exists idx_plan_features_plan on public.plan_features(plan_id);
create index if not exists idx_ai_credit_tx_business on public.ai_credit_transactions(business_id, created_at desc);
create index if not exists idx_payment_tx_business on public.payment_transactions(business_id, created_at desc);
create index if not exists idx_payment_tx_status on public.payment_transactions(status, created_at desc);
create index if not exists idx_sub_events_business on public.subscription_events(business_id, created_at desc);
create index if not exists idx_webhook_events_ref on public.payment_webhook_events(payment_reference, received_at desc);

-- Updated-at triggers
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_plan_features_updated') then
    create trigger trg_plan_features_updated before update on public.plan_features
      for each row execute function public.set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_ent_overrides_updated') then
    create trigger trg_ent_overrides_updated before update on public.enterprise_custom_entitlements
      for each row execute function public.set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_ai_credit_accounts_updated') then
    create trigger trg_ai_credit_accounts_updated before update on public.ai_credit_accounts
      for each row execute function public.set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_payment_tx_updated') then
    create trigger trg_payment_tx_updated before update on public.payment_transactions
      for each row execute function public.set_updated_at();
  end if;
end $$;

-- ============================================================
-- 3. SEED INITIAL COMMERCIAL CONFIGURATION (NOT FAKE DATA)
-- ============================================================

insert into public.subscription_billing_settings (id, default_grace_period_days, reminder_days_before, ai_warning_thresholds, refund_on_ai_failure, credit_topups_enabled, default_currency)
values (1, 7, array[7, 3, 0], array[80, 90, 100], true, false, 'GHS')
on conflict (id) do nothing;

insert into public.ai_activity_pricing (activity_code, display_name, description, credits_cost, is_active) values
  ('simple_question', 'Simple business question', 'Short factual question about your verified ledger.', 1, true),
  ('explain_report', 'Explain financial report', 'Plain-English walkthrough of P&L, Balance Sheet, or Cash Flow.', 2, true),
  ('revenue_expense_analysis', 'Revenue and expense analysis', 'Breakdown of income sources, margins, and cost drivers.', 3, true),
  ('compare_branches', 'Compare branches', 'Side-by-side branch performance and variance review.', 5, true),
  ('detailed_financial_analysis', 'Detailed financial analysis', 'Deep multi-metric diagnostic across ratios and working capital.', 8, true),
  ('cash_flow_forecasting', 'Cash-flow forecasting', 'Forward-looking inflow/outflow projection based on AR/AP and trends.', 10, true),
  ('comprehensive_performance', 'Comprehensive business performance analysis', 'Full executive board-ready review across all metrics and branches.', 15, true)
on conflict (activity_code) do nothing;

insert into public.subscription_plans (
  code, name, description, billing_currency, monthly_price, annual_price,
  max_users, max_branches, max_transactions_monthly, max_ai_requests_monthly, monthly_ai_credits,
  storage_limit_mb, is_custom_price, grace_period_days, is_active, sort_order, tier_rank, features
) values
  (
    'starter', 'Starter',
    'Core double-entry accounting, invoicing, basic banking, and essential AI assistance for single-branch businesses.',
    'GHS', 99, 990,
    2, 1, 1000, 100, 100,
    512, false, 7, true, 1, 1,
    jsonb_build_object(
      'command_centre', true, 'double_entry', true, 'invoicing', true, 'expenses', true,
      'contacts', true, 'cash_banking', true, 'basic_reconciliation', true, 'basic_reports', true,
      'basic_ai', true, 'documents', true, 'basic_notifications', true,
      'advanced_analytics', false, 'budgets_forecasting', false, 'advanced_ai', false,
      'multi_branch', false, 'approval_workflows', false, 'advanced_integrations', false,
      'recurring_billing', false, 'custom_reports', false, 'group_consolidation', false
    )
  ),
  (
    'growth', 'Growth',
    'Multi-branch operations, budgeting, cash-flow forecasting, approvals, and enhanced AI intelligence.',
    'GHS', 249, 2490,
    5, 3, 5000, 500, 500,
    5120, false, 7, true, 2, 2,
    jsonb_build_object(
      'command_centre', true, 'double_entry', true, 'invoicing', true, 'expenses', true,
      'contacts', true, 'cash_banking', true, 'basic_reconciliation', true, 'basic_reports', true,
      'basic_ai', true, 'documents', true, 'basic_notifications', true,
      'advanced_analytics', true, 'budgets_forecasting', true, 'advanced_ai', false,
      'multi_branch', true, 'approval_workflows', true, 'advanced_integrations', true,
      'recurring_billing', true, 'custom_reports', false, 'group_consolidation', false
    )
  ),
  (
    'professional', 'Professional',
    'Advanced BI, AI-powered forecasting, approval hierarchies, custom reports, and up to 10 branches.',
    'GHS', 499, 4990,
    15, 10, 20000, 1500, 1500,
    20480, false, 7, true, 3, 3,
    jsonb_build_object(
      'command_centre', true, 'double_entry', true, 'invoicing', true, 'expenses', true,
      'contacts', true, 'cash_banking', true, 'basic_reconciliation', true, 'basic_reports', true,
      'basic_ai', true, 'documents', true, 'basic_notifications', true,
      'advanced_analytics', true, 'budgets_forecasting', true, 'advanced_ai', true,
      'multi_branch', true, 'approval_workflows', true, 'advanced_integrations', true,
      'recurring_billing', true, 'custom_reports', true, 'group_consolidation', false
    )
  ),
  (
    'enterprise', 'Enterprise',
    'Individually configured limits, group consolidation, custom integrations, and dedicated onboarding.',
    'GHS', null, null,
    null, null, null, null, null,
    null, true, 14, true, 4, 4,
    jsonb_build_object(
      'command_centre', true, 'double_entry', true, 'invoicing', true, 'expenses', true,
      'contacts', true, 'cash_banking', true, 'basic_reconciliation', true, 'basic_reports', true,
      'basic_ai', true, 'documents', true, 'basic_notifications', true,
      'advanced_analytics', true, 'budgets_forecasting', true, 'advanced_ai', true,
      'multi_branch', true, 'approval_workflows', true, 'advanced_integrations', true,
      'recurring_billing', true, 'custom_reports', true, 'group_consolidation', true
    )
  )
on conflict (code) do nothing;

-- Populate relational plan_features rows from initial plans
insert into public.plan_features (plan_id, feature_code, feature_label, enabled)
select p.id, f.key,
  initcap(replace(f.key, '_', ' ')),
  coalesce((f.value)::boolean, false)
from public.subscription_plans p,
  jsonb_each_text(p.features) f
on conflict (plan_id, feature_code) do nothing;

-- ============================================================
-- 4. AUTHORITATIVE ENTITLEMENT, AI CREDIT & PAYMENT RPCS
-- ============================================================

create or replace function public.get_business_entitlements(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub record;
  v_plan record;
  v_ovr record;
  v_features jsonb := '{}'::jsonb;
  v_pf record;
  v_max_branches integer;
  v_max_users integer;
  v_max_tx integer;
  v_ai_credits integer;
  v_storage_mb integer;
  v_branch_count integer;
  v_user_count integer;
  v_tx_count integer;
  v_storage_mb_used numeric(12, 2);
  v_effective_status text;
  v_write_allowed boolean;
  v_ai_allowed boolean;
begin
  select * into v_sub from public.subscriptions where business_id = p_business_id;
  select * into v_ovr from public.enterprise_custom_entitlements where business_id = p_business_id;

  if v_sub.id is not null and v_sub.plan_id is not null then
    select * into v_plan from public.subscription_plans where id = v_sub.plan_id;
    v_features := coalesce(v_plan.features, '{}'::jsonb);
    for v_pf in select feature_code, enabled from public.plan_features where plan_id = v_plan.id loop
      v_features := jsonb_set(v_features, array[v_pf.feature_code], to_jsonb(v_pf.enabled), true);
    end loop;
  end if;

  if v_ovr.id is not null and v_ovr.feature_overrides is not null then
    v_features := v_features || v_ovr.feature_overrides;
  end if;

  v_max_branches := coalesce(v_ovr.max_branches, v_plan.max_branches);
  v_max_users := coalesce(v_ovr.max_users, v_plan.max_users);
  v_max_tx := coalesce(v_ovr.max_transactions_monthly, v_plan.max_transactions_monthly);
  v_ai_credits := coalesce(v_ovr.monthly_ai_credits, v_plan.monthly_ai_credits, v_plan.max_ai_requests_monthly);
  v_storage_mb := coalesce(v_ovr.storage_limit_mb, v_plan.storage_limit_mb);

  select count(*) into v_branch_count from public.branches where business_id = p_business_id and status = 'active';
  select count(*) into v_user_count from public.business_memberships where business_id = p_business_id and status = 'active';
  select count(*) into v_tx_count
    from public.journal_entries
    where business_id = p_business_id
      and created_at >= date_trunc('month', now());
  select coalesce(round(sum(file_size_bytes)::numeric / 1048576.0, 2), 0)
    into v_storage_mb_used
    from public.documents where business_id = p_business_id;

  v_effective_status := coalesce(v_sub.status, 'no_subscription');

  v_write_allowed := v_effective_status in ('active', 'trialing', 'renewal_due', 'past_due', 'grace_period');
  v_ai_allowed := v_write_allowed and coalesce((v_features->>'basic_ai')::boolean, false);

  return jsonb_build_object(
    'business_id', p_business_id,
    'subscription_id', v_sub.id,
    'plan_id', v_plan.id,
    'plan_code', v_plan.code,
    'plan_name', v_plan.name,
    'tier_rank', coalesce(v_plan.tier_rank, 0),
    'status', v_effective_status,
    'billing_cycle', v_sub.billing_cycle,
    'write_allowed', v_write_allowed,
    'ai_allowed', v_ai_allowed,
    'read_only_mode', not v_write_allowed,
    'limits', jsonb_build_object(
      'max_branches', v_max_branches,
      'max_users', v_max_users,
      'max_transactions_monthly', v_max_tx,
      'monthly_ai_credits', v_ai_credits,
      'storage_limit_mb', v_storage_mb
    ),
    'usage', jsonb_build_object(
      'branches_used', v_branch_count,
      'users_used', v_user_count,
      'transactions_used_this_month', v_tx_count,
      'storage_used_mb', v_storage_mb_used
    ),
    'features', v_features,
    'has_custom_enterprise', (v_ovr.id is not null)
  );
end;
$$;

-- Helper to ensure AI credit account exists & reset monthly window (even on annual subscriptions!)
create or replace function public.refresh_ai_credit_cycle(p_business_id uuid)
returns public.ai_credit_accounts
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub record;
  v_plan record;
  v_ovr record;
  v_acc public.ai_credit_accounts;
  v_allowance integer := 0;
  v_new_start timestamptz;
  v_new_end timestamptz;
begin
  select * into v_sub from public.subscriptions where business_id = p_business_id;
  if v_sub.plan_id is not null then
    select * into v_plan from public.subscription_plans where id = v_sub.plan_id;
  end if;
  select * into v_ovr from public.enterprise_custom_entitlements where business_id = p_business_id;

  v_allowance := coalesce(v_ovr.monthly_ai_credits, v_plan.monthly_ai_credits, v_plan.max_ai_requests_monthly, 0);

  select * into v_acc from public.ai_credit_accounts where business_id = p_business_id for update;

  if v_acc.id is null then
    v_new_start := now();
    v_new_end := now() + interval '1 month';
    insert into public.ai_credit_accounts (
      business_id, subscription_id, allowance_credits, purchased_credits,
      used_credits, reserved_credits, cycle_start, cycle_end
    ) values (
      p_business_id, v_sub.id,
      case when v_sub.status in ('active', 'trialing', 'renewal_due') then v_allowance else 0 end,
      0, 0, 0, v_new_start, v_new_end
    ) returning * into v_acc;

    if v_acc.allowance_credits > 0 then
      insert into public.ai_credit_transactions (
        business_id, credit_account_id, subscription_id, idempotency_key,
        tx_type, credits_delta, balance_after, notes
      ) values (
        p_business_id, v_acc.id, v_sub.id,
        'grant:' || v_acc.id || ':' || to_char(v_new_start, 'YYYYMMDDHH24'),
        'grant', v_acc.allowance_credits, v_acc.allowance_credits,
        'Monthly AI credit allowance initialized.'
      ) on conflict (idempotency_key) do nothing;
    end if;
    return v_acc;
  end if;

  -- Only reset allowance if the monthly allowance cycle ended AND subscription is in good standing
  -- (Do NOT reset during past_due / grace_period before the new paid period begins)
  if now() >= v_acc.cycle_end and v_sub.status in ('active', 'trialing', 'renewal_due') then
    v_new_start := now();
    v_new_end := now() + interval '1 month';
    update public.ai_credit_accounts
      set subscription_id = v_sub.id,
          allowance_credits = v_allowance,
          used_credits = 0,
          reserved_credits = 0,
          cycle_start = v_new_start,
          cycle_end = v_new_end,
          warning_80_sent = false,
          warning_90_sent = false,
          warning_100_sent = false
      where id = v_acc.id
      returning * into v_acc;

    insert into public.ai_credit_transactions (
      business_id, credit_account_id, subscription_id, idempotency_key,
      tx_type, credits_delta, balance_after, notes
    ) values (
      p_business_id, v_acc.id, v_sub.id,
      'grant:' || v_acc.id || ':' || to_char(v_new_start, 'YYYY-MM-DD'),
      'grant', v_allowance, v_allowance + v_acc.purchased_credits,
      'Monthly AI credit allowance reset (unused monthly credits do not roll over).'
    ) on conflict (idempotency_key) do nothing;
  end if;

  return v_acc;
end;
$$;

-- Atomically reserve AI credits BEFORE calling AI provider
create or replace function public.reserve_ai_credits(
  p_business_id uuid,
  p_user_id uuid,
  p_request_id text,
  p_activity_type text,
  p_credits integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acc public.ai_credit_accounts;
  v_sub record;
  v_available integer;
  v_existing record;
  v_total integer;
begin
  select * into v_existing from public.ai_credit_transactions where idempotency_key = 'reserve:' || p_request_id;
  if v_existing.id is not null then
    select * into v_acc from public.ai_credit_accounts where business_id = p_business_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'credit_account_id', v_acc.id);
  end if;

  select * into v_sub from public.subscriptions where business_id = p_business_id;
  if v_sub.id is null or v_sub.status not in ('active', 'trialing', 'renewal_due', 'past_due', 'grace_period') then
    return jsonb_build_object('ok', false, 'error', 'SUBSCRIPTION_INACTIVE', 'message', 'Your subscription is not active for new AI requests. Renew or activate a plan to continue.');
  end if;

  v_acc := public.refresh_ai_credit_cycle(p_business_id);
  select * into v_acc from public.ai_credit_accounts where id = v_acc.id for update;

  v_total := v_acc.allowance_credits + v_acc.purchased_credits;
  v_available := v_total - v_acc.used_credits - v_acc.reserved_credits;

  if v_available < p_credits then
    return jsonb_build_object(
      'ok', false,
      'error', 'INSUFFICIENT_CREDITS',
      'available_credits', greatest(v_available, 0),
      'required_credits', p_credits,
      'cycle_end', v_acc.cycle_end,
      'message', 'Monthly AI credits are exhausted for this billing cycle.'
    );
  end if;

  update public.ai_credit_accounts
    set reserved_credits = reserved_credits + p_credits
    where id = v_acc.id
    returning * into v_acc;

  insert into public.ai_credit_transactions (
    business_id, credit_account_id, subscription_id, user_id, request_id,
    idempotency_key, tx_type, activity_type, credits_delta, balance_after, notes
  ) values (
    p_business_id, v_acc.id, v_sub.id, p_user_id, p_request_id,
    'reserve:' || p_request_id, 'reserve', p_activity_type, -p_credits,
    (v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits,
    'Reserved credits prior to AI execution.'
  );

  return jsonb_build_object(
    'ok', true,
    'credit_account_id', v_acc.id,
    'subscription_id', v_sub.id,
    'reserved', p_credits,
    'available_after_reserve', (v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits,
    'total_credits', v_acc.allowance_credits + v_acc.purchased_credits,
    'cycle_end', v_acc.cycle_end
  );
end;
$$;

-- Atomically finalize AI credit deduction & log usage + 80/90/100% warnings
create or replace function public.finalize_ai_credits(
  p_business_id uuid,
  p_user_id uuid,
  p_request_id text,
  p_activity_type text,
  p_credits integer,
  p_model text,
  p_prompt_summary text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_provider_cost_usd numeric,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acc public.ai_credit_accounts;
  v_total integer;
  v_pct numeric;
  v_warnings text[] := array[]::text[];
begin
  if exists (select 1 from public.ai_credit_transactions where idempotency_key = 'commit:' || p_request_id) then
    select * into v_acc from public.ai_credit_accounts where business_id = p_business_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'used_credits', v_acc.used_credits);
  end if;

  select * into v_acc from public.ai_credit_accounts where business_id = p_business_id for update;
  if v_acc.id is null then
    return jsonb_build_object('ok', false, 'error', 'CREDIT_ACCOUNT_MISSING');
  end if;

  update public.ai_credit_accounts
    set reserved_credits = greatest(reserved_credits - p_credits, 0),
        used_credits = used_credits + p_credits
    where id = v_acc.id
    returning * into v_acc;

  v_total := greatest(v_acc.allowance_credits + v_acc.purchased_credits, 1);
  v_pct := round((v_acc.used_credits::numeric / v_total::numeric) * 100.0, 1);

  if v_pct >= 80 and not v_acc.warning_80_sent then
    update public.ai_credit_accounts set warning_80_sent = true where id = v_acc.id;
    v_warnings := array_append(v_warnings, '80%');
    insert into public.notifications (business_id, event_type, severity, title, body, entity_type)
    values (p_business_id, 'ai.credit_warning_80', 'warning', 'AI Credits at 80%',
            'Your business has used at least 80% of this month''s AI credit allowance.', 'subscription');
  end if;
  if v_pct >= 90 and not v_acc.warning_90_sent then
    update public.ai_credit_accounts set warning_90_sent = true where id = v_acc.id;
    v_warnings := array_append(v_warnings, '90%');
    insert into public.notifications (business_id, event_type, severity, title, body, entity_type)
    values (p_business_id, 'ai.credit_warning_90', 'warning', 'AI Credits at 90%',
            'Your business has used at least 90% of this month''s AI credit allowance. Consider upgrading.', 'subscription');
  end if;
  if v_pct >= 100 and not v_acc.warning_100_sent then
    update public.ai_credit_accounts set warning_100_sent = true where id = v_acc.id;
    v_warnings := array_append(v_warnings, '100%');
    insert into public.notifications (business_id, event_type, severity, title, body, entity_type)
    values (p_business_id, 'ai.credit_exhausted', 'error', 'AI Credits Exhausted',
            'Your business has used 100% of this month''s AI credit allowance. Ordinary accounting modules remain available.', 'subscription');
  end if;

  insert into public.ai_credit_transactions (
    business_id, credit_account_id, subscription_id, user_id, request_id,
    idempotency_key, tx_type, activity_type, credits_delta, balance_after, notes
  ) values (
    p_business_id, v_acc.id, v_acc.subscription_id, p_user_id, p_request_id,
    'commit:' || p_request_id, 'commit', p_activity_type, 0,
    greatest((v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits, 0),
    'Finalized AI credit usage after successful response.'
  );

  insert into public.ai_usage_records (
    business_id, branch_id, user_id, subscription_id, request_id, activity_type,
    model, prompt_summary, input_tokens, output_tokens, credits_consumed, provider_cost_usd, status
  ) values (
    p_business_id, p_branch_id, p_user_id, v_acc.subscription_id, p_request_id, p_activity_type,
    p_model, left(p_prompt_summary, 180), coalesce(p_input_tokens, 0), coalesce(p_output_tokens, 0),
    p_credits, coalesce(p_provider_cost_usd, 0), 'completed'
  ) on conflict (request_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'used_credits', v_acc.used_credits,
    'remaining_credits', greatest((v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits, 0),
    'total_credits', v_acc.allowance_credits + v_acc.purchased_credits,
    'usage_percent', v_pct,
    'warnings_triggered', v_warnings,
    'cycle_end', v_acc.cycle_end
  );
end;
$$;

-- Atomically refund reserved AI credits on failure
create or replace function public.refund_ai_credits(
  p_business_id uuid,
  p_user_id uuid,
  p_request_id text,
  p_activity_type text,
  p_credits integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acc public.ai_credit_accounts;
  v_refund_enabled boolean := true;
begin
  if exists (select 1 from public.ai_credit_transactions where idempotency_key = 'refund:' || p_request_id) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select refund_on_ai_failure into v_refund_enabled from public.subscription_billing_settings where id = 1;
  select * into v_acc from public.ai_credit_accounts where business_id = p_business_id for update;
  if v_acc.id is null then
    return jsonb_build_object('ok', false, 'error', 'CREDIT_ACCOUNT_MISSING');
  end if;

  if coalesce(v_refund_enabled, true) then
    update public.ai_credit_accounts
      set reserved_credits = greatest(reserved_credits - p_credits, 0)
      where id = v_acc.id
      returning * into v_acc;

    insert into public.ai_credit_transactions (
      business_id, credit_account_id, subscription_id, user_id, request_id,
      idempotency_key, tx_type, activity_type, credits_delta, balance_after, notes
    ) values (
      p_business_id, v_acc.id, v_acc.subscription_id, p_user_id, p_request_id,
      'refund:' || p_request_id, 'refund', p_activity_type, p_credits,
      greatest((v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits, 0),
      left(coalesce(p_reason, 'Refunded reserved credits after AI request failure.'), 250)
    );
  end if;

  insert into public.ai_usage_records (
    business_id, user_id, subscription_id, request_id, activity_type,
    model, prompt_summary, credits_consumed, status
  ) values (
    p_business_id, p_user_id, v_acc.subscription_id, p_request_id, p_activity_type,
    'gemini-helium', left(coalesce(p_reason, 'Failed request'), 180), 0, 'failed'
  ) on conflict (request_id) do nothing;

  return jsonb_build_object('ok', true, 'refunded', coalesce(v_refund_enabled, true));
end;
$$;

-- Atomically activate/renew/upgrade subscription after authoritative payment verification
create or replace function public.activate_verified_payment(
  p_payment_id uuid,
  p_verified_by uuid default null,
  p_verification_source text default 'webhook',
  p_evidence_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pay public.payment_transactions;
  v_plan public.subscription_plans;
  v_sub public.subscriptions;
  v_pack public.ai_credit_packages;
  v_ovr public.enterprise_custom_entitlements;
  v_acc public.ai_credit_accounts;
  v_prev_status text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_receipt text;
  v_allowance integer;
begin
  select * into v_pay from public.payment_transactions where id = p_payment_id for update;
  if v_pay.id is null then
    return jsonb_build_object('ok', false, 'error', 'PAYMENT_NOT_FOUND');
  end if;

  if v_pay.status = 'verified' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'receipt_number', v_pay.receipt_number);
  end if;

  v_receipt := 'BFOS-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(v_pay.id::text, '-', ''), 1, 8));

  update public.payment_transactions
    set status = 'verified',
        verification_source = p_verification_source,
        verified_by = p_verified_by,
        verified_at = now(),
        receipt_number = coalesce(receipt_number, v_receipt),
        evidence_note = coalesce(p_evidence_note, evidence_note)
    where id = v_pay.id
    returning * into v_pay;

  -- AI Credit Pack top-up
  if v_pay.purpose = 'ai_credit_pack' and v_pay.credit_package_id is not null then
    select * into v_pack from public.ai_credit_packages where id = v_pay.credit_package_id;
    v_acc := public.refresh_ai_credit_cycle(v_pay.business_id);
    update public.ai_credit_accounts
      set purchased_credits = purchased_credits + coalesce(v_pack.credits, 0)
      where id = v_acc.id
      returning * into v_acc;

    insert into public.ai_credit_transactions (
      business_id, credit_account_id, subscription_id, user_id, idempotency_key,
      tx_type, credits_delta, balance_after, notes
    ) values (
      v_pay.business_id, v_acc.id, v_acc.subscription_id, v_pay.initiated_by,
      'purchase:' || v_pay.id, 'purchase', coalesce(v_pack.credits, 0),
      greatest((v_acc.allowance_credits + v_acc.purchased_credits) - v_acc.used_credits - v_acc.reserved_credits, 0),
      'Purchased credit package: ' || coalesce(v_pack.name, 'AI Pack')
    ) on conflict (idempotency_key) do nothing;

    insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, details)
    values (v_pay.business_id, p_verified_by, 'billing.ai_pack_verified', 'payment_transactions', v_pay.id,
            jsonb_build_object('reference', v_pay.reference, 'receipt', v_pay.receipt_number, 'credits', v_pack.credits));

    return jsonb_build_object('ok', true, 'purpose', 'ai_credit_pack', 'receipt_number', v_pay.receipt_number);
  end if;

  -- Subscription activation / renewal / upgrade
  select * into v_plan from public.subscription_plans where id = v_pay.plan_id;
  select * into v_sub from public.subscriptions where business_id = v_pay.business_id for update;
  select * into v_ovr from public.enterprise_custom_entitlements where business_id = v_pay.business_id;
  v_prev_status := v_sub.status;

  if v_pay.purpose = 'renewal' and v_sub.id is not null and v_sub.current_period_end is not null and v_sub.current_period_end > now() then
    v_period_start := v_sub.current_period_end;
  else
    v_period_start := now();
  end if;

  v_period_end := case when v_pay.billing_cycle = 'annual'
    then v_period_start + interval '1 year'
    else v_period_start + interval '1 month'
  end;

  if v_sub.id is null then
    insert into public.subscriptions (
      business_id, plan_id, billing_cycle, status, started_at,
      current_period_start, current_period_end, next_payment_due_at,
      grace_period_end_at, cancel_at_period_end, pending_plan_id, pending_billing_cycle,
      external_gateway_ref, suspended_reason
    ) values (
      v_pay.business_id, v_pay.plan_id, v_pay.billing_cycle, 'active', now(),
      v_period_start, v_period_end, v_period_end,
      null, false, null, null,
      v_pay.reference, null
    ) returning * into v_sub;
  else
    update public.subscriptions
      set plan_id = coalesce(v_pay.plan_id, plan_id),
          billing_cycle = v_pay.billing_cycle,
          status = 'active',
          current_period_start = v_period_start,
          current_period_end = v_period_end,
          next_payment_due_at = v_period_end,
          grace_period_end_at = null,
          cancel_at_period_end = false,
          pending_plan_id = null,
          pending_billing_cycle = null,
          external_gateway_ref = v_pay.reference,
          suspended_reason = null
      where id = v_sub.id
      returning * into v_sub;
  end if;

  update public.payment_transactions set subscription_id = v_sub.id where id = v_pay.id;

  -- Reset monthly AI allowance (even on annual plans, grant monthly portion, never 12x upfront!)
  v_allowance := coalesce(v_ovr.monthly_ai_credits, v_plan.monthly_ai_credits, v_plan.max_ai_requests_monthly, 0);
  insert into public.ai_credit_accounts (
    business_id, subscription_id, allowance_credits, purchased_credits,
    used_credits, reserved_credits, cycle_start, cycle_end,
    warning_80_sent, warning_90_sent, warning_100_sent
  ) values (
    v_pay.business_id, v_sub.id, v_allowance, 0,
    0, 0, now(), now() + interval '1 month', false, false, false
  )
  on conflict (business_id) do update
    set subscription_id = excluded.subscription_id,
        allowance_credits = excluded.allowance_credits,
        used_credits = 0,
        reserved_credits = 0,
        cycle_start = now(),
        cycle_end = now() + interval '1 month',
        warning_80_sent = false,
        warning_90_sent = false,
        warning_100_sent = false
  returning * into v_acc;

  insert into public.ai_credit_transactions (
    business_id, credit_account_id, subscription_id, user_id, idempotency_key,
    tx_type, credits_delta, balance_after, notes
  ) values (
    v_pay.business_id, v_acc.id, v_sub.id, p_verified_by,
    'activate-grant:' || v_pay.id, 'grant', v_allowance,
    v_allowance + v_acc.purchased_credits,
    'Monthly AI credit allowance activated for ' || coalesce(v_plan.name, 'plan') || '.'
  ) on conflict (idempotency_key) do nothing;

  insert into public.subscription_events (business_id, subscription_id, actor_id, event_type, previous_status, new_status, details)
  values (
    v_pay.business_id, v_sub.id, p_verified_by, 'payment_verified_' || v_pay.purpose,
    v_prev_status, 'active',
    jsonb_build_object(
      'payment_id', v_pay.id, 'reference', v_pay.reference, 'receipt', v_pay.receipt_number,
      'plan_code', v_plan.code, 'billing_cycle', v_pay.billing_cycle,
      'amount', v_pay.amount, 'currency', v_pay.currency,
      'verification_source', p_verification_source
    )
  );

  insert into public.notifications (business_id, event_type, severity, title, body, entity_type, entity_id)
  values (
    v_pay.business_id, 'subscription.activated', 'success',
    'Subscription Active: ' || coalesce(v_plan.name, 'Plan'),
    'Payment ' || v_pay.receipt_number || ' verified (' || v_pay.currency || ' ' || round(v_pay.amount, 2) || '). Entitlements and monthly AI credits are now active.',
    'subscription', v_sub.id
  );

  insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, details)
  values (
    v_pay.business_id, p_verified_by, 'billing.payment_verified', 'payment_transactions', v_pay.id,
    jsonb_build_object('reference', v_pay.reference, 'receipt', v_pay.receipt_number, 'source', p_verification_source, 'amount', v_pay.amount, 'currency', v_pay.currency)
  );

  return jsonb_build_object(
    'ok', true,
    'subscription_id', v_sub.id,
    'receipt_number', v_pay.receipt_number,
    'period_end', v_sub.current_period_end,
    'status', v_sub.status
  );
end;
$$;

-- Idempotent server-time lifecycle processor (reminders 7/3/0 days, grace period, expiry, monthly AI reset)
create or replace function public.process_subscription_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub record;
  v_settings record;
  v_days_left integer;
  v_reminders_sent integer := 0;
  v_moved_past_due integer := 0;
  v_suspended integer := 0;
  v_ai_resets integer := 0;
  v_grace_days integer;
  v_target date;
  v_title text;
  v_body text;
begin
  select * into v_settings from public.subscription_billing_settings where id = 1;
  v_grace_days := coalesce(v_settings.default_grace_period_days, 7);

  for v_sub in select * from public.subscriptions where current_period_end is not null loop
    v_days_left := (v_sub.current_period_end::date - current_date);
    v_target := v_sub.current_period_end::date;

    -- Monthly AI credit reset for active annual (or active) subscriptions whose monthly window ended
    if v_sub.status in ('active', 'trialing', 'renewal_due') then
      perform public.refresh_ai_credit_cycle(v_sub.business_id);
      v_ai_resets := v_ai_resets + 1;
    end if;

    -- Reminders at 7, 3, and 0 days before due date
    if v_sub.status in ('active', 'renewal_due') and v_days_left = any(coalesce(v_settings.reminder_days_before, array[7,3,0])) then
      v_title := case when v_days_left = 0 then 'Subscription Renewal Due Today'
                      else 'Subscription Renewal Due in ' || v_days_left || ' Days' end;
      v_body := 'Please renew your Business Finance OS subscription to prevent interruption of financial operations.';
      insert into public.subscription_notifications (business_id, subscription_id, event_type, target_date, channel, title, body, delivery_status)
      values (v_sub.business_id, v_sub.id, 'reminder_' || v_days_left || 'd', v_target, 'in_app', v_title, v_body, 'sent')
      on conflict do nothing;
      if found then
        insert into public.notifications (business_id, event_type, severity, title, body, entity_type, entity_id)
        values (v_sub.business_id, 'subscription.reminder', 'warning', v_title, v_body, 'subscription', v_sub.id);
        v_reminders_sent := v_reminders_sent + 1;
      end if;

      if v_days_left <= 7 and v_sub.status = 'active' then
        update public.subscriptions set status = 'renewal_due' where id = v_sub.id;
      end if;
    end if;

    -- Apply cancellation at end of period OR move to Past Due + 7-day grace period
    if v_sub.current_period_end <= now() and v_sub.status in ('active', 'renewal_due', 'trialing') then
      if v_sub.cancel_at_period_end then
        update public.subscriptions
          set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now())
          where id = v_sub.id;
        insert into public.subscription_events (business_id, subscription_id, event_type, previous_status, new_status)
        values (v_sub.business_id, v_sub.id, 'period_ended_cancelled', v_sub.status, 'cancelled');
      else
        update public.subscriptions
          set status = 'grace_period',
              grace_period_end_at = v_sub.current_period_end + make_interval(days => v_grace_days)
          where id = v_sub.id;
        insert into public.subscription_events (business_id, subscription_id, event_type, previous_status, new_status, details)
        values (v_sub.business_id, v_sub.id, 'entered_grace_period', v_sub.status, 'grace_period',
                jsonb_build_object('grace_days', v_grace_days));
        insert into public.notifications (business_id, event_type, severity, title, body, entity_type, entity_id)
        values (v_sub.business_id, 'subscription.grace_period', 'error', 'Subscription Past Due — Grace Period Started',
                'Your renewal is overdue. You have ' || v_grace_days || ' days of continued access before new entries are paused. Historical records remain readable.',
                'subscription', v_sub.id);
        v_moved_past_due := v_moved_past_due + 1;
      end if;
    end if;

    -- After 7-day grace period ends -> suspend new operations (preserve ALL historical records read-only!)
    if v_sub.status in ('past_due', 'grace_period') and v_sub.grace_period_end_at is not null and v_sub.grace_period_end_at <= now() then
      update public.subscriptions
        set status = 'suspended',
            suspended_reason = 'Grace period ended without verified renewal payment.'
        where id = v_sub.id;
      insert into public.subscription_events (business_id, subscription_id, event_type, previous_status, new_status)
      values (v_sub.business_id, v_sub.id, 'grace_expired_suspended', v_sub.status, 'suspended');
      insert into public.notifications (business_id, event_type, severity, title, body, entity_type, entity_id)
      values (v_sub.business_id, 'subscription.suspended', 'error', 'Account Read-Only — Renewal Required',
              'Your grace period has ended. Historical records remain safe and exportable. Renew your plan to resume posting new transactions.',
              'subscription', v_sub.id);
      v_suspended := v_suspended + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'processed_at', now(),
    'reminders_sent', v_reminders_sent,
    'entered_grace_period', v_moved_past_due,
    'suspended', v_suspended,
    'ai_cycles_checked', v_ai_resets
  );
end;
$$;

-- ============================================================
-- 5. BACKEND ENFORCEMENT TRIGGERS (Cannot be bypassed via API)
-- ============================================================

create or replace function public.enforce_branch_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ent jsonb;
  v_limit integer;
  v_used integer;
begin
  -- Allow headquarters creation during initial bootstrap_business_workspace
  if new.is_headquarters then
    return new;
  end if;

  v_ent := public.get_business_entitlements(new.business_id);
  if (v_ent->>'status') in ('suspended', 'expired', 'pending_payment', 'cancelled') then
    raise exception 'SUBSCRIPTION_SUSPENDED: Your subscription is currently %. Renew your plan to add branches.', (v_ent->>'status');
  end if;

  v_limit := (v_ent->'limits'->>'max_branches')::integer;
  v_used := (v_ent->'usage'->>'branches_used')::integer;

  if v_limit is not null and v_used >= v_limit then
    raise exception 'PLAN_LIMIT_BRANCHES: Your % plan allows up to % active branch(es). Upgrade your plan to add more.',
      coalesce(v_ent->>'plan_name', 'current'), v_limit;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_branch_limit on public.branches;
create trigger trg_enforce_branch_limit before insert on public.branches
  for each row execute function public.enforce_branch_limit();

create or replace function public.enforce_user_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ent jsonb;
  v_limit integer;
  v_used integer;
begin
  v_ent := public.get_business_entitlements(new.business_id);
  if (v_ent->>'status') in ('suspended', 'expired', 'pending_payment', 'cancelled') then
    raise exception 'SUBSCRIPTION_SUSPENDED: Renew your plan before inviting additional users.';
  end if;

  v_limit := (v_ent->'limits'->>'max_users')::integer;
  v_used := (v_ent->'usage'->>'users_used')::integer;

  if v_limit is not null and v_used >= v_limit then
    raise exception 'PLAN_LIMIT_USERS: Your % plan allows up to % user(s). Upgrade your plan to invite more.',
      coalesce(v_ent->>'plan_name', 'current'), v_limit;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_user_limit on public.invitations;
create trigger trg_enforce_user_limit before insert on public.invitations
  for each row execute function public.enforce_user_limit();

create or replace function public.enforce_operational_write_entitlement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ent jsonb;
  v_limit integer;
  v_used integer;
begin
  v_ent := public.get_business_entitlements(new.business_id);

  -- Preserve historical workspaces that haven't selected a plan yet? Block suspended/expired/cancelled strictly.
  if (v_ent->>'status') in ('suspended', 'expired', 'cancelled') then
    raise exception 'SUBSCRIPTION_READ_ONLY: Your subscription is %. Historical records remain viewable and exportable. Renew to post new records.',
      (v_ent->>'status');
  end if;

  if tg_table_name = 'journal_entries' and tg_op = 'INSERT' then
    v_limit := (v_ent->'limits'->>'max_transactions_monthly')::integer;
    v_used := (v_ent->'usage'->>'transactions_used_this_month')::integer;
    if v_limit is not null and v_used >= v_limit then
      raise exception 'PLAN_LIMIT_TRANSACTIONS: Your % plan allows % transactions per month. Upgrade your plan to continue posting.',
        coalesce(v_ent->>'plan_name', 'current'), v_limit;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_je_entitlement on public.journal_entries;
create trigger trg_enforce_je_entitlement before insert on public.journal_entries
  for each row execute function public.enforce_operational_write_entitlement();

drop trigger if exists trg_enforce_inv_entitlement on public.invoices;
create trigger trg_enforce_inv_entitlement before insert on public.invoices
  for each row execute function public.enforce_operational_write_entitlement();

drop trigger if exists trg_enforce_bill_entitlement on public.supplier_bills;
create trigger trg_enforce_bill_entitlement before insert on public.supplier_bills
  for each row execute function public.enforce_operational_write_entitlement();

drop trigger if exists trg_enforce_exp_entitlement on public.expenses;
create trigger trg_enforce_exp_entitlement before insert on public.expenses
  for each row execute function public.enforce_operational_write_entitlement();

-- ============================================================
-- 6. ROW LEVEL SECURITY POLICIES (BUSINESS ISOLATION)
-- ============================================================

alter table public.plan_features enable row level security;
alter table public.enterprise_custom_entitlements enable row level security;
alter table public.subscription_billing_settings enable row level security;
alter table public.ai_activity_pricing enable row level security;
alter table public.ai_credit_packages enable row level security;
alter table public.ai_credit_accounts enable row level security;
alter table public.ai_credit_transactions enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.subscription_events enable row level security;
alter table public.subscription_notifications enable row level security;

create policy "plan_features_read" on public.plan_features for select to authenticated using (true);
create policy "plan_features_admin" on public.plan_features for all using (public.is_platform_admin(auth.uid())) with check (public.is_platform_admin(auth.uid()));

create policy "enterprise_ent_select" on public.enterprise_custom_entitlements
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));
create policy "enterprise_ent_admin" on public.enterprise_custom_entitlements
  for all using (public.is_platform_admin(auth.uid())) with check (public.is_platform_admin(auth.uid()));

create policy "billing_settings_read" on public.subscription_billing_settings for select to authenticated using (true);
create policy "billing_settings_admin" on public.subscription_billing_settings for all using (public.is_platform_admin(auth.uid())) with check (public.is_platform_admin(auth.uid()));

create policy "ai_activity_pricing_read" on public.ai_activity_pricing for select to authenticated using (true);
create policy "ai_activity_pricing_admin" on public.ai_activity_pricing for all using (public.is_platform_admin(auth.uid())) with check (public.is_platform_admin(auth.uid()));

create policy "ai_credit_packages_read" on public.ai_credit_packages for select to authenticated using (is_active = true or public.is_platform_admin(auth.uid()));
create policy "ai_credit_packages_admin" on public.ai_credit_packages for all using (public.is_platform_admin(auth.uid())) with check (public.is_platform_admin(auth.uid()));

create policy "ai_credit_accounts_select" on public.ai_credit_accounts
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));

create policy "ai_credit_tx_select" on public.ai_credit_transactions
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));

create policy "payment_tx_select" on public.payment_transactions
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));

create policy "webhook_events_admin" on public.payment_webhook_events
  for select using (public.is_platform_admin(auth.uid()));

create policy "sub_events_select" on public.subscription_events
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));

create policy "sub_notifications_select" on public.subscription_notifications
  for select using (public.is_business_member(business_id) or public.is_platform_admin(auth.uid()));
