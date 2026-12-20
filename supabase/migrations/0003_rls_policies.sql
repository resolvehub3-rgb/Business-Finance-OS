-- Business Finance OS (SamTeck Digital)
-- Migration 0003: PostgreSQL Row Level Security (RLS) Policies
-- Strict multi-business and branch-level isolation.

-- Enable RLS across every tenant table
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.businesses enable row level security;
alter table public.branches enable row level security;
alter table public.business_memberships enable row level security;
alter table public.branch_memberships enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.membership_roles enable row level security;
alter table public.invitations enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.chart_of_accounts enable row level security;
alter table public.tax_codes enable row level security;
alter table public.accounting_periods enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.cash_transactions enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.quotations enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.customer_payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.expense_categories enable row level security;
alter table public.supplier_bills enable row level security;
alter table public.supplier_bill_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.expenses enable row level security;
alter table public.bank_statement_imports enable row level security;
alter table public.bank_statement_lines enable row level security;
alter table public.reconciliation_sessions enable row level security;
alter table public.reconciliation_matches enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_lines enable row level security;
alter table public.inventory_integrations enable row level security;
alter table public.integration_events enable row level security;
alter table public.documents enable row level security;
alter table public.notifications enable row level security;
alter table public.approvals enable row level security;
alter table public.approval_actions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.ai_usage_records enable row level security;
alter table public.permissions enable row level security;

-- Profiles: users read/update own profile; teammates can read basic identity
create policy "profiles_select_self_or_teammate" on public.profiles
  for select using (
    id = auth.uid()
    or public.is_platform_admin(auth.uid())
    or exists (
      select 1 from public.business_memberships m1
      join public.business_memberships m2 on m1.business_id = m2.business_id
      where m1.user_id = auth.uid() and m2.user_id = profiles.id
    )
  );
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Permissions catalog is readable to authenticated users
create policy "permissions_read_all" on public.permissions
  for select to authenticated using (true);

-- Platform admins
create policy "platform_admins_read" on public.platform_admins
  for select using (user_id = auth.uid() or public.is_platform_admin(auth.uid()));

-- Businesses: member read, settings.manage update, platform admin read metadata
create policy "businesses_select_member" on public.businesses
  for select using (public.is_business_member(id) or public.is_platform_admin());
create policy "businesses_update_admin" on public.businesses
  for update using (public.has_business_permission(id, 'settings.manage'))
  with check (public.has_business_permission(id, 'settings.manage'));

-- Branches: isolated by business and branch assignment
create policy "branches_select" on public.branches
  for select using (public.has_branch_access(business_id, id));
create policy "branches_insert" on public.branches
  for insert with check (public.has_business_permission(business_id, 'branches.manage'));
create policy "branches_update" on public.branches
  for update using (public.has_business_permission(business_id, 'branches.manage'));

-- Memberships & Roles
create policy "memberships_select" on public.business_memberships
  for select using (user_id = auth.uid() or public.is_business_member(business_id));
create policy "memberships_manage" on public.business_memberships
  for all using (public.has_business_permission(business_id, 'users.manage'))
  with check (public.has_business_permission(business_id, 'users.manage'));

create policy "branch_memberships_select" on public.branch_memberships
  for select using (public.is_business_member(business_id));
create policy "branch_memberships_manage" on public.branch_memberships
  for all using (public.has_business_permission(business_id, 'users.manage'));

create policy "roles_select" on public.roles
  for select using (public.is_business_member(business_id));
create policy "roles_manage" on public.roles
  for all using (public.has_business_permission(business_id, 'users.manage'));

create policy "role_permissions_select" on public.role_permissions
  for select using (exists (
    select 1 from public.roles r where r.id = role_id and public.is_business_member(r.business_id)
  ));
create policy "membership_roles_select" on public.membership_roles
  for select using (exists (
    select 1 from public.business_memberships bm where bm.id = membership_id and public.is_business_member(bm.business_id)
  ));

create policy "invitations_manage" on public.invitations
  for all using (public.has_business_permission(business_id, 'users.manage'))
  with check (public.has_business_permission(business_id, 'users.manage'));

-- Accounting & Configuration
create policy "exchange_rates_select" on public.exchange_rates
  for select using (public.is_business_member(business_id));
create policy "exchange_rates_manage" on public.exchange_rates
  for all using (public.has_business_permission(business_id, 'settings.manage'));

create policy "coa_select" on public.chart_of_accounts
  for select using (public.is_business_member(business_id));
create policy "coa_manage" on public.chart_of_accounts
  for all using (public.has_business_permission(business_id, 'settings.manage'));

create policy "tax_codes_select" on public.tax_codes
  for select using (public.is_business_member(business_id));
create policy "tax_codes_manage" on public.tax_codes
  for all using (public.has_business_permission(business_id, 'settings.manage'));

create policy "periods_select" on public.accounting_periods
  for select using (public.is_business_member(business_id));
create policy "periods_manage" on public.accounting_periods
  for all using (public.has_business_permission(business_id, 'periods.manage'));

-- Journals (strict business + branch isolation)
create policy "journals_select" on public.journal_entries
  for select using (
    public.has_business_permission(business_id, 'financials.view')
    and public.has_branch_access(business_id, branch_id)
  );
create policy "journals_insert_draft" on public.journal_entries
  for insert with check (
    status = 'draft'
    and public.has_business_permission(business_id, 'transactions.create')
    and public.has_branch_access(business_id, branch_id)
  );

create policy "journal_lines_select" on public.journal_lines
  for select using (
    public.has_business_permission(business_id, 'financials.view')
    and public.has_branch_access(business_id, branch_id)
  );

-- Financial Accounts & Cash Transactions
create policy "fin_accounts_select" on public.financial_accounts
  for select using (public.has_branch_access(business_id, branch_id));
create policy "fin_accounts_manage" on public.financial_accounts
  for all using (public.has_business_permission(business_id, 'banking.manage'))
  with check (public.has_business_permission(business_id, 'banking.manage'));

create policy "cash_tx_select" on public.cash_transactions
  for select using (
    public.has_business_permission(business_id, 'financials.view')
    and public.has_branch_access(business_id, branch_id)
  );

-- Customers, Suppliers & Operations
create policy "customers_select" on public.customers
  for select using (public.has_branch_access(business_id, branch_id));
create policy "customers_manage" on public.customers
  for all using (public.has_business_permission(business_id, 'customers.manage'));

create policy "suppliers_select" on public.suppliers
  for select using (public.has_branch_access(business_id, branch_id));
create policy "suppliers_manage" on public.suppliers
  for all using (public.has_business_permission(business_id, 'suppliers.manage'));

create policy "invoices_select" on public.invoices
  for select using (public.has_branch_access(business_id, branch_id));
create policy "invoices_manage" on public.invoices
  for all using (public.has_business_permission(business_id, 'customers.manage') and public.has_branch_access(business_id, branch_id));

create policy "invoice_items_select" on public.invoice_items
  for select using (exists (
    select 1 from public.invoices i where i.id = invoice_id and public.has_branch_access(i.business_id, i.branch_id)
  ));
create policy "invoice_items_manage" on public.invoice_items
  for all using (exists (
    select 1 from public.invoices i where i.id = invoice_id and public.has_business_permission(i.business_id, 'customers.manage')
  ));

create policy "customer_payments_select" on public.customer_payments
  for select using (public.has_branch_access(business_id, branch_id));
create policy "payment_allocations_select" on public.payment_allocations
  for select using (public.is_business_member(business_id));

create policy "expense_categories_select" on public.expense_categories
  for select using (public.is_business_member(business_id));
create policy "expense_categories_manage" on public.expense_categories
  for all using (public.has_business_permission(business_id, 'settings.manage'));

create policy "supplier_bills_select" on public.supplier_bills
  for select using (public.has_branch_access(business_id, branch_id));
create policy "supplier_bills_manage" on public.supplier_bills
  for all using (public.has_business_permission(business_id, 'suppliers.manage') and public.has_branch_access(business_id, branch_id));

create policy "supplier_bill_items_select" on public.supplier_bill_items
  for select using (exists (
    select 1 from public.supplier_bills b where b.id = bill_id and public.has_branch_access(b.business_id, b.branch_id)
  ));
create policy "supplier_payments_select" on public.supplier_payments
  for select using (public.has_branch_access(business_id, branch_id));

create policy "expenses_select" on public.expenses
  for select using (public.has_branch_access(business_id, branch_id));
create policy "expenses_insert" on public.expenses
  for insert with check (public.has_business_permission(business_id, 'transactions.create') and public.has_branch_access(business_id, branch_id));
create policy "expenses_update_draft" on public.expenses
  for update using (
    (status = 'draft' and created_by = auth.uid() and public.has_business_permission(business_id, 'transactions.edit_draft'))
    or public.has_business_permission(business_id, 'transactions.approve')
  );

-- Reconciliation, Budgets, Integrations
create policy "bank_imports_select" on public.bank_statement_imports
  for select using (public.has_branch_access(business_id, branch_id));
create policy "bank_imports_manage" on public.bank_statement_imports
  for all using (public.has_business_permission(business_id, 'banking.manage'));

create policy "bank_lines_select" on public.bank_statement_lines
  for select using (public.is_business_member(business_id));
create policy "bank_lines_manage" on public.bank_statement_lines
  for all using (public.has_business_permission(business_id, 'banking.manage'));

create policy "recon_sessions_manage" on public.reconciliation_sessions
  for all using (public.has_business_permission(business_id, 'banking.manage') and public.has_branch_access(business_id, branch_id));
create policy "recon_matches_manage" on public.reconciliation_matches
  for all using (public.has_business_permission(business_id, 'banking.manage'));

create policy "budgets_select" on public.budgets
  for select using (public.has_branch_access(business_id, branch_id));
create policy "budgets_manage" on public.budgets
  for all using (public.has_business_permission(business_id, 'settings.manage'));
create policy "budget_lines_select" on public.budget_lines
  for select using (exists (
    select 1 from public.budgets b where b.id = budget_id and public.has_branch_access(b.business_id, b.branch_id)
  ));

create policy "integrations_select" on public.inventory_integrations
  for select using (public.has_business_permission(business_id, 'settings.manage') or public.is_platform_admin());
create policy "integrations_manage" on public.inventory_integrations
  for all using (public.has_business_permission(business_id, 'settings.manage'));

create policy "integration_events_select" on public.integration_events
  for select using (public.has_business_permission(business_id, 'settings.manage') or public.is_platform_admin());

-- Documents, Notifications, Approvals (with Segregation of Duties)
create policy "documents_select" on public.documents
  for select using (public.has_branch_access(business_id, branch_id));
create policy "documents_insert" on public.documents
  for insert with check (public.is_business_member(business_id) and uploaded_by = auth.uid());

create policy "notifications_select" on public.notifications
  for select using (
    public.is_business_member(business_id)
    and (user_id is null or user_id = auth.uid())
    and public.has_branch_access(business_id, branch_id)
  );
create policy "notifications_update_read" on public.notifications
  for update using (public.is_business_member(business_id) and (user_id is null or user_id = auth.uid()));

create policy "approvals_select" on public.approvals
  for select using (public.has_branch_access(business_id, branch_id));
create policy "approvals_resolve_sod" on public.approvals
  for update using (
    public.has_business_permission(business_id, 'transactions.approve')
    and (
      not (select enforce_segregation_of_duties from public.businesses where id = business_id)
      or requested_by <> auth.uid()
    )
  );

create policy "approval_actions_select" on public.approval_actions
  for select using (exists (
    select 1 from public.approvals a where a.id = approval_id and public.has_branch_access(a.business_id, a.branch_id)
  ));

-- Immutable Audit Logs (append via RPC/service role; read by authorized users)
create policy "audit_logs_select" on public.audit_logs
  for select using (
    (business_id is not null and public.has_business_permission(business_id, 'reports.view'))
    or public.is_platform_admin()
  );

-- Subscriptions & AI Usage
create policy "subscription_plans_read" on public.subscription_plans
  for select to authenticated using (is_active = true or public.is_platform_admin());
create policy "subscription_plans_admin" on public.subscription_plans
  for all using (public.is_platform_admin());

create policy "subscriptions_select" on public.subscriptions
  for select using (public.is_business_member(business_id) or public.is_platform_admin());

create policy "ai_usage_select" on public.ai_usage_records
  for select using (public.has_business_permission(business_id, 'ai.use') or public.is_platform_admin());
