-- Business Finance OS (SamTeck Digital)
-- Migration 0002: Triggers, Immutability & Transactional Accounting Engine RPCs

-- ============================================================
-- 1. AUTOMATIC UPDATED_AT & PROFILE SYNC
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ============================================================
-- 2. IMMUTABILITY GUARDS (POSTED JOURNALS & AUDIT LOGS)
-- ============================================================

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Audit logs are immutable and cannot be modified or deleted.';
end;
$$;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_mutation();

create or replace function public.prevent_posted_journal_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('posted', 'reversed') then
      raise exception 'Posted or reversed journal entries cannot be deleted. Use a reversing journal entry.';
    end if;
    return old;
  end if;

  if old.status in ('posted', 'reversed') then
    -- Only allow transitioning posted -> reversed with reversed_by_entry_id set
    if old.status = 'posted'
       and new.status = 'reversed'
       and new.total_debit = old.total_debit
       and new.total_credit = old.total_credit
       and new.entry_date = old.entry_date then
      return new;
    end if;
    raise exception 'Posted journal entries are immutable. Use reverse_journal_entry() instead.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_journal_entries_immutable on public.journal_entries;
create trigger trg_journal_entries_immutable
  before update or delete on public.journal_entries
  for each row execute function public.prevent_posted_journal_mutation();

create or replace function public.prevent_posted_line_mutation()
returns trigger
language plpgsql
as $$
declare
  v_status text;
begin
  select status into v_status
  from public.journal_entries
  where id = coalesce(old.journal_entry_id, new.journal_entry_id);

  if v_status in ('posted', 'reversed') then
    raise exception 'Journal lines belonging to a posted entry are immutable.';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_journal_lines_immutable on public.journal_lines;
create trigger trg_journal_lines_immutable
  before insert or update or delete on public.journal_lines
  for each row execute function public.prevent_posted_line_mutation();

-- ============================================================
-- 3. AUTHORISATION HELPER FUNCTIONS
-- ============================================================

create or replace function public.is_platform_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = p_user_id
  );
$$;

create or replace function public.is_business_member(p_business_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.business_memberships bm
    where bm.business_id = p_business_id
      and bm.user_id = p_user_id
      and bm.status = 'active'
  );
$$;

create or replace function public.has_business_permission(
  p_business_id uuid,
  p_permission text,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.business_memberships bm
    join public.membership_roles mr on mr.membership_id = bm.id
    join public.role_permissions rp on rp.role_id = mr.role_id
    where bm.business_id = p_business_id
      and bm.user_id = p_user_id
      and bm.status = 'active'
      and rp.permission_code = p_permission
  );
$$;

create or replace function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.business_memberships bm
    where bm.business_id = p_business_id
      and bm.user_id = p_user_id
      and bm.status = 'active'
      and (
        bm.all_branches_access = true
        or p_branch_id is null
        or exists (
          select 1 from public.branch_memberships brm
          where brm.membership_id = bm.id
            and brm.branch_id = p_branch_id
        )
      )
  );
$$;

-- ============================================================
-- 4. BUSINESS WORKSPACE BOOTSTRAP (ATOMIC ONBOARDING)
-- ============================================================

create or replace function public.bootstrap_business_workspace(
  p_name text,
  p_legal_name text default null,
  p_business_type text default 'limited_company',
  p_industry text default 'retail',
  p_country text default 'GH',
  p_base_currency text default 'GHS',
  p_time_zone text default 'Africa/Accra',
  p_financial_year_start_month smallint default 1,
  p_tax_id text default null,
  p_email text default null,
  p_phone text default null,
  p_address text default null,
  p_city text default null,
  p_branch_name text default 'Main Branch',
  p_branch_code text default 'HQ-01',
  p_init_default_coa boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_branch_id uuid;
  v_membership_id uuid;
  v_owner_role_id uuid;
  v_fm_role_id uuid;
  v_acct_role_id uuid;
  v_cashier_role_id uuid;
  v_emp_role_id uuid;
  v_auditor_role_id uuid;
  v_period_start date;
  v_period_end date;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a business workspace.';
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Business name must be at least 2 characters.';
  end if;

  -- Create business
  insert into public.businesses (
    name, legal_name, business_type, industry, country, base_currency,
    time_zone, financial_year_start_month, tax_id, email, phone, address, city,
    onboarding_completed, created_by
  ) values (
    trim(p_name), nullif(trim(coalesce(p_legal_name, '')), ''), p_business_type,
    p_industry, upper(p_country), upper(p_base_currency),
    coalesce(nullif(trim(p_time_zone), ''), case when upper(p_country) = 'GH' then 'Africa/Accra' else 'UTC' end),
    p_financial_year_start_month, nullif(trim(coalesce(p_tax_id, '')), ''),
    nullif(trim(coalesce(p_email, '')), ''), nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_city, '')), ''),
    false, v_user_id
  ) returning id into v_business_id;

  -- Create initial headquarters branch
  insert into public.branches (
    business_id, code, name, is_headquarters, address, city, phone, email, created_by
  ) values (
    v_business_id, upper(trim(coalesce(p_branch_code, 'HQ-01'))), trim(coalesce(p_branch_name, 'Main Branch')),
    true, p_address, p_city, p_phone, p_email, v_user_id
  ) returning id into v_branch_id;

  -- Create role templates
  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Business Owner', 'owner', 'Full administrative and financial authority across the business.', true)
  returning id into v_owner_role_id;

  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Finance Manager', 'finance_manager', 'Manages accounting, approvals, reporting, and branch operations.', true)
  returning id into v_fm_role_id;

  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Accountant', 'accountant', 'Prepares and posts journals, reconciles accounts, manages ledgers.', true)
  returning id into v_acct_role_id;

  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Cashier', 'cashier', 'Records sales receipts, invoices, and daily cash transactions.', true)
  returning id into v_cashier_role_id;

  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Employee', 'employee', 'Submits expenses and views authorized operational records.', true)
  returning id into v_emp_role_id;

  insert into public.roles (business_id, name, slug, description, is_system)
  values (v_business_id, 'Auditor', 'auditor', 'Read-only access to ledgers, financial statements, and audit trails.', true)
  returning id into v_auditor_role_id;

  -- Grant permissions to role templates
  insert into public.role_permissions (role_id, permission_code)
  select v_owner_role_id, code from public.permissions;

  insert into public.role_permissions (role_id, permission_code)
  select v_fm_role_id, code from public.permissions where code not in ('subscriptions.manage');

  insert into public.role_permissions (role_id, permission_code)
  select v_acct_role_id, code from public.permissions
  where code in ('financials.view','transactions.create','transactions.edit_draft','transactions.submit','journals.post','journals.reverse','customers.manage','suppliers.manage','banking.manage','reports.view','reports.export','ai.use');

  insert into public.role_permissions (role_id, permission_code)
  select v_cashier_role_id, code from public.permissions
  where code in ('financials.view','transactions.create','transactions.edit_draft','customers.manage');

  insert into public.role_permissions (role_id, permission_code)
  select v_emp_role_id, code from public.permissions
  where code in ('transactions.create','transactions.submit');

  insert into public.role_permissions (role_id, permission_code)
  select v_auditor_role_id, code from public.permissions
  where code in ('financials.view','reports.view','reports.export');

  -- Owner membership with all branches access
  insert into public.business_memberships (business_id, user_id, status, all_branches_access)
  values (v_business_id, v_user_id, 'active', true)
  returning id into v_membership_id;

  insert into public.membership_roles (membership_id, role_id)
  values (v_membership_id, v_owner_role_id);

  insert into public.branch_memberships (business_id, branch_id, membership_id)
  values (v_business_id, v_branch_id, v_membership_id);

  -- Create current open accounting period
  v_period_start := date_trunc('month', current_date)::date;
  v_period_end := (date_trunc('month', current_date) + interval '1 month - 1 day')::date;

  insert into public.accounting_periods (business_id, name, start_date, end_date, status)
  values (v_business_id, to_char(v_period_start, 'FMMonth YYYY'), v_period_start, v_period_end, 'open');

  -- Initialize standard IFRS-aligned Chart of Accounts structure (zero balances, no fake data)
  if p_init_default_coa then
    insert into public.chart_of_accounts (business_id, code, name, account_type, category, normal_balance, is_system, is_control_account) values
      (v_business_id, '1000', 'Cash on Hand', 'asset', 'Current Assets', 'debit', true, false),
      (v_business_id, '1010', 'Petty Cash', 'asset', 'Current Assets', 'debit', true, false),
      (v_business_id, '1020', 'Bank Accounts', 'asset', 'Current Assets', 'debit', true, false),
      (v_business_id, '1030', 'Mobile Money Accounts', 'asset', 'Current Assets', 'debit', true, false),
      (v_business_id, '1100', 'Accounts Receivable', 'asset', 'Current Assets', 'debit', true, true),
      (v_business_id, '1200', 'Inventory', 'asset', 'Current Assets', 'debit', true, true),
      (v_business_id, '1300', 'Prepayments & Deposits', 'asset', 'Current Assets', 'debit', true, false),
      (v_business_id, '1500', 'Property, Plant & Equipment', 'asset', 'Non-Current Assets', 'debit', true, false),
      (v_business_id, '1590', 'Accumulated Depreciation', 'asset', 'Non-Current Assets', 'credit', true, false),
      (v_business_id, '2000', 'Accounts Payable', 'liability', 'Current Liabilities', 'credit', true, true),
      (v_business_id, '2100', 'Tax Payable', 'liability', 'Current Liabilities', 'credit', true, true),
      (v_business_id, '2200', 'Accrued Expenses', 'liability', 'Current Liabilities', 'credit', true, false),
      (v_business_id, '2500', 'Loans & Borrowings', 'liability', 'Non-Current Liabilities', 'credit', true, false),
      (v_business_id, '2900', 'Inter-Branch Clearing', 'liability', 'Clearing Accounts', 'credit', true, true),
      (v_business_id, '3000', 'Owner Capital / Share Capital', 'equity', 'Equity', 'credit', true, false),
      (v_business_id, '3100', 'Retained Earnings', 'equity', 'Equity', 'credit', true, false),
      (v_business_id, '3200', 'Owner Drawings', 'equity', 'Equity', 'debit', true, false),
      (v_business_id, '4000', 'Sales Revenue', 'revenue', 'Operating Revenue', 'credit', true, false),
      (v_business_id, '4100', 'Service Revenue', 'revenue', 'Operating Revenue', 'credit', true, false),
      (v_business_id, '4900', 'Other Income', 'revenue', 'Other Revenue', 'credit', true, false),
      (v_business_id, '5000', 'Cost of Goods Sold', 'cogs', 'Cost of Sales', 'debit', true, false),
      (v_business_id, '6000', 'Salaries & Wages', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6100', 'Rent & Premises', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6200', 'Utilities', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6300', 'Transport & Logistics', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6400', 'Bank & Mobile Money Charges', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6500', 'Office & Administrative Expenses', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6600', 'Marketing & Advertising', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6700', 'Depreciation Expense', 'expense', 'Operating Expenses', 'debit', true, false),
      (v_business_id, '6900', 'General Expenses', 'expense', 'Operating Expenses', 'debit', true, false);
  end if;

  -- Default expense classifications (no fake expenses)
  insert into public.expense_categories (business_id, name, classification) values
    (v_business_id, 'Operating Expense', 'operating_expense'),
    (v_business_id, 'Inventory Purchase', 'inventory_purchase'),
    (v_business_id, 'Fixed Asset Acquisition', 'asset_acquisition'),
    (v_business_id, 'Prepayment', 'prepayment'),
    (v_business_id, 'Loan Repayment', 'loan_repayment'),
    (v_business_id, 'Owner Withdrawal', 'owner_withdrawal')
  on conflict (business_id, name) do nothing;

  insert into public.audit_logs (business_id, branch_id, actor_id, action, entity_type, entity_id, details)
  values (
    v_business_id, v_branch_id, v_user_id, 'business.created', 'businesses', v_business_id,
    jsonb_build_object('name', p_name, 'currency', upper(p_base_currency), 'country', upper(p_country))
  );

  return jsonb_build_object(
    'business_id', v_business_id,
    'branch_id', v_branch_id,
    'membership_id', v_membership_id
  );
end;
$$;

-- ============================================================
-- 5. ATOMIC DOUBLE-ENTRY JOURNAL POSTING
-- ============================================================

create or replace function public.post_journal_entry(
  p_business_id uuid,
  p_branch_id uuid,
  p_entry_date date,
  p_entry_type text,
  p_description text,
  p_lines jsonb,
  p_reference text default null,
  p_source_module text default null,
  p_source_id uuid default null,
  p_currency text default 'GHS',
  p_exchange_rate numeric default 1,
  p_idempotency_key text default null,
  p_is_inter_branch_elimination boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_id uuid;
  v_period_id uuid;
  v_period_status text;
  v_entry_id uuid;
  v_entry_number text;
  v_total_debit numeric(19, 4) := 0;
  v_total_credit numeric(19, 4) := 0;
  v_line jsonb;
  v_debit numeric(19, 4);
  v_credit numeric(19, 4);
  v_account_id uuid;
  v_line_order smallint := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if not public.has_business_permission(p_business_id, 'journals.post', v_user_id) then
    raise exception 'Permission denied: journals.post required.';
  end if;

  if not public.has_branch_access(p_business_id, p_branch_id, v_user_id) then
    raise exception 'Permission denied for target branch.';
  end if;

  -- Idempotency check
  if p_idempotency_key is not null then
    select id into v_existing_id
    from public.journal_entries
    where business_id = p_business_id and idempotency_key = p_idempotency_key;
    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  -- Validate branch belongs to business
  if not exists (select 1 from public.branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Branch does not belong to this business.';
  end if;

  -- Check accounting period lock
  select id, status into v_period_id, v_period_status
  from public.accounting_periods
  where business_id = p_business_id
    and p_entry_date between start_date and end_date
  limit 1;

  if v_period_status in ('closed', 'locked') then
    raise exception 'Cannot post to a closed or locked accounting period.';
  end if;

  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) < 2 then
    raise exception 'A journal entry must contain at least two lines.';
  end if;

  -- Validate lines and compute exact decimal totals
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_account_id := (v_line ->> 'account_id')::uuid;
    v_debit := round(coalesce((v_line ->> 'debit')::numeric, 0), 4);
    v_credit := round(coalesce((v_line ->> 'credit')::numeric, 0), 4);

    if not exists (
      select 1 from public.chart_of_accounts
      where id = v_account_id and business_id = p_business_id and status = 'active'
    ) then
      raise exception 'Invalid or inactive account referenced in journal line.';
    end if;

    if (v_debit > 0 and v_credit > 0) or (v_debit = 0 and v_credit = 0) or v_debit < 0 or v_credit < 0 then
      raise exception 'Each journal line must have strictly one positive debit or credit amount.';
    end if;

    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  end loop;

  if v_total_debit <> v_total_credit or v_total_debit = 0 then
    raise exception 'Journal entry does not balance. Total debits (%) must equal total credits (%).', v_total_debit, v_total_credit;
  end if;

  v_entry_number := 'JRN-' || to_char(p_entry_date, 'YYYYMM') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.journal_entries (
    business_id, branch_id, period_id, entry_number, entry_date, entry_type,
    description, reference, source_module, source_id, currency, exchange_rate,
    total_debit, total_credit, status, is_inter_branch_elimination,
    idempotency_key, created_by, posted_by, posted_at
  ) values (
    p_business_id, p_branch_id, v_period_id, v_entry_number, p_entry_date, p_entry_type,
    p_description, p_reference, p_source_module, p_source_id, upper(p_currency), p_exchange_rate,
    v_total_debit, v_total_credit, 'draft', p_is_inter_branch_elimination,
    p_idempotency_key, v_user_id, v_user_id, null
  ) returning id into v_entry_id;

  -- Insert lines while entry is still draft
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_line_order := v_line_order + 1;
    insert into public.journal_lines (
      journal_entry_id, business_id, branch_id, account_id, description,
      debit, credit, currency, line_order
    ) values (
      v_entry_id,
      p_business_id,
      coalesce((v_line ->> 'branch_id')::uuid, p_branch_id),
      (v_line ->> 'account_id')::uuid,
      v_line ->> 'description',
      round(coalesce((v_line ->> 'debit')::numeric, 0), 4),
      round(coalesce((v_line ->> 'credit')::numeric, 0), 4),
      upper(p_currency),
      v_line_order
    );
  end loop;

  -- Atomically lock entry as posted
  update public.journal_entries
    set status = 'posted', posted_at = now()
    where id = v_entry_id;

  insert into public.audit_logs (business_id, branch_id, actor_id, action, entity_type, entity_id, details)
  values (
    p_business_id, p_branch_id, v_user_id, 'journal.posted', 'journal_entries', v_entry_id,
    jsonb_build_object('entry_number', v_entry_number, 'total_debit', v_total_debit, 'entry_type', p_entry_type)
  );

  return v_entry_id;
end;
$$;

-- ============================================================
-- 6. ATOMIC REVERSAL OF POSTED JOURNAL ENTRY
-- ============================================================

create or replace function public.reverse_journal_entry(
  p_entry_id uuid,
  p_reversal_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_orig record;
  v_lines jsonb;
  v_rev_id uuid;
begin
  select * into v_orig from public.journal_entries where id = p_entry_id;
  if not found then
    raise exception 'Journal entry not found.';
  end if;

  if not public.has_business_permission(v_orig.business_id, 'journals.reverse', v_user_id) then
    raise exception 'Permission denied: journals.reverse required.';
  end if;

  if v_orig.status <> 'posted' then
    raise exception 'Only posted journal entries can be reversed.';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'account_id', account_id,
      'branch_id', branch_id,
      'description', 'Reversal: ' || coalesce(description, v_orig.description),
      'debit', credit,
      'credit', debit
    )
  ) into v_lines
  from public.journal_lines
  where journal_entry_id = p_entry_id;

  v_rev_id := public.post_journal_entry(
    v_orig.business_id,
    v_orig.branch_id,
    p_reversal_date,
    'reversing',
    'Reversal of ' || v_orig.entry_number || ': ' || coalesce(p_reason, 'Correction'),
    v_lines,
    v_orig.entry_number,
    'journal_reversal',
    v_orig.id,
    v_orig.currency,
    v_orig.exchange_rate,
    null,
    v_orig.is_inter_branch_elimination
  );

  update public.journal_entries
    set status = 'reversed', reversed_by_entry_id = v_rev_id
    where id = p_entry_id;

  update public.journal_entries
    set reversal_of_entry_id = p_entry_id
    where id = v_rev_id;

  insert into public.audit_logs (business_id, branch_id, actor_id, action, entity_type, entity_id, details)
  values (
    v_orig.business_id, v_orig.branch_id, v_user_id, 'journal.reversed', 'journal_entries', p_entry_id,
    jsonb_build_object('reversal_entry_id', v_rev_id, 'reason', p_reason)
  );

  return v_rev_id;
end;
$$;

-- ============================================================
-- 7. ATOMIC INTER-ACCOUNT / INTER-BRANCH FUNDS TRANSFER
-- ============================================================

create or replace function public.transfer_funds(
  p_business_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_transfer_date date,
  p_amount numeric,
  p_description text,
  p_reference text default null,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_from record;
  v_to record;
  v_clearing_id uuid;
  v_amount numeric(19, 4) := round(p_amount, 4);
  v_is_inter_branch boolean;
  v_journal_id uuid;
begin
  if v_amount <= 0 then
    raise exception 'Transfer amount must be positive.';
  end if;

  select * into v_from from public.financial_accounts where id = p_from_account_id and business_id = p_business_id;
  select * into v_to from public.financial_accounts where id = p_to_account_id and business_id = p_business_id;

  if v_from.id is null or v_to.id is null then
    raise exception 'Invalid source or destination financial account.';
  end if;

  if v_from.id = v_to.id then
    raise exception 'Source and destination accounts must be different.';
  end if;

  if not public.has_business_permission(p_business_id, 'banking.manage', v_user_id) then
    raise exception 'Permission denied: banking.manage required.';
  end if;

  v_is_inter_branch := v_from.branch_id <> v_to.branch_id;

  if v_is_inter_branch then
    select id into v_clearing_id from public.chart_of_accounts
    where business_id = p_business_id and code = '2900' limit 1;
  end if;

  v_journal_id := public.post_journal_entry(
    p_business_id,
    v_from.branch_id,
    p_transfer_date,
    case when v_is_inter_branch then 'inter_branch' else 'system' end,
    p_description,
    jsonb_build_array(
      jsonb_build_object('account_id', v_to.ledger_account_id, 'branch_id', v_to.branch_id, 'debit', v_amount, 'credit', 0, 'description', 'Transfer in from ' || v_from.name),
      jsonb_build_object('account_id', v_from.ledger_account_id, 'branch_id', v_from.branch_id, 'debit', 0, 'credit', v_amount, 'description', 'Transfer out to ' || v_to.name)
    ),
    p_reference,
    'fund_transfer',
    null,
    v_from.currency,
    1,
    p_idempotency_key,
    v_is_inter_branch
  );

  insert into public.cash_transactions (
    business_id, branch_id, financial_account_id, journal_entry_id,
    transaction_date, transaction_type, amount, direction, reference, description, created_by
  ) values
  (p_business_id, v_from.branch_id, v_from.id, v_journal_id, p_transfer_date, 'transfer_out', v_amount, 'out', p_reference, p_description, v_user_id),
  (p_business_id, v_to.branch_id, v_to.id, v_journal_id, p_transfer_date, 'transfer_in', v_amount, 'in', p_reference, p_description, v_user_id);

  return v_journal_id;
end;
$$;

-- ============================================================
-- 8. ATOMIC CUSTOMER INVOICE PAYMENT ALLOCATION
-- ============================================================

create or replace function public.record_invoice_payment(
  p_business_id uuid,
  p_invoice_id uuid,
  p_financial_account_id uuid,
  p_payment_date date,
  p_amount numeric,
  p_payment_method text default 'bank_transfer',
  p_reference text default null,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_inv record;
  v_acct record;
  v_ar_account_id uuid;
  v_amount numeric(19, 4) := round(p_amount, 4);
  v_payment_id uuid;
  v_payment_num text;
  v_journal_id uuid;
  v_new_paid numeric(19, 4);
  v_new_balance numeric(19, 4);
begin
  select * into v_inv from public.invoices where id = p_invoice_id and business_id = p_business_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if v_inv.status not in ('issued', 'partially_paid') then
    raise exception 'Payments can only be recorded against issued or partially paid invoices.';
  end if;
  if v_amount <= 0 or v_amount > v_inv.balance_due then
    raise exception 'Payment amount (%) must be positive and cannot exceed balance due (%).', v_amount, v_inv.balance_due;
  end if;

  select * into v_acct from public.financial_accounts where id = p_financial_account_id and business_id = p_business_id;
  if not found then raise exception 'Financial account not found.'; end if;

  select id into v_ar_account_id from public.chart_of_accounts where business_id = p_business_id and code = '1100' limit 1;
  if v_ar_account_id is null then raise exception 'Accounts Receivable control account (1100) missing.'; end if;

  v_journal_id := public.post_journal_entry(
    p_business_id,
    v_inv.branch_id,
    p_payment_date,
    'system',
    'Customer payment for invoice ' || v_inv.invoice_number,
    jsonb_build_array(
      jsonb_build_object('account_id', v_acct.ledger_account_id, 'debit', v_amount, 'credit', 0),
      jsonb_build_object('account_id', v_ar_account_id, 'debit', 0, 'credit', v_amount)
    ),
    coalesce(p_reference, v_inv.invoice_number),
    'invoice_payment',
    v_inv.id,
    v_inv.currency,
    v_inv.exchange_rate,
    p_idempotency_key,
    false
  );

  v_payment_num := 'PAY-' || to_char(p_payment_date, 'YYYYMM') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.customer_payments (
    business_id, branch_id, customer_id, financial_account_id, payment_number,
    payment_date, amount, currency, exchange_rate, payment_method, reference,
    journal_entry_id, idempotency_key, created_by
  ) values (
    p_business_id, v_inv.branch_id, v_inv.customer_id, v_acct.id, v_payment_num,
    p_payment_date, v_amount, v_inv.currency, v_inv.exchange_rate, p_payment_method, p_reference,
    v_journal_id, p_idempotency_key, v_user_id
  ) returning id into v_payment_id;

  insert into public.payment_allocations (business_id, customer_payment_id, invoice_id, allocated_amount)
  values (p_business_id, v_payment_id, v_inv.id, v_amount);

  v_new_paid := v_inv.amount_paid + v_amount;
  v_new_balance := v_inv.total_amount - v_new_paid;

  update public.invoices set
    amount_paid = v_new_paid,
    balance_due = greatest(0, v_new_balance),
    status = case when v_new_balance <= 0 then 'paid' else 'partially_paid' end,
    updated_at = now()
  where id = v_inv.id;

  insert into public.cash_transactions (
    business_id, branch_id, financial_account_id, journal_entry_id,
    transaction_date, transaction_type, amount, direction, reference, description, created_by
  ) values (
    p_business_id, v_inv.branch_id, v_acct.id, v_journal_id,
    p_payment_date, 'customer_payment', v_amount, 'in', v_payment_num,
    'Payment for ' || v_inv.invoice_number, v_user_id
  );

  insert into public.notifications (business_id, branch_id, event_type, severity, title, body, entity_type, entity_id)
  values (
    p_business_id, v_inv.branch_id, 'payment.received', 'success',
    'Payment recorded',
    'Received ' || v_inv.currency || ' ' || v_amount || ' for invoice ' || v_inv.invoice_number,
    'invoices', v_inv.id
  );

  return v_payment_id;
end;
$$;
