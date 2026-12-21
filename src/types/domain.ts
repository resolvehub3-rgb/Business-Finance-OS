export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'cogs' | 'expense';
export type NormalBalance = 'debit' | 'credit';
export type JournalEntryType =
  | 'manual'
  | 'system'
  | 'opening'
  | 'adjusting'
  | 'reversing'
  | 'period_end'
  | 'inter_branch';
export type JournalStatus = 'draft' | 'pending_approval' | 'posted' | 'reversed';
export type FinancialAccountType =
  | 'cash'
  | 'petty_cash'
  | 'bank'
  | 'mtn_momo'
  | 'telecel_cash'
  | 'at_money'
  | 'other';
export type ExpenseClassification =
  | 'operating_expense'
  | 'inventory_purchase'
  | 'asset_acquisition'
  | 'prepayment'
  | 'loan_repayment'
  | 'owner_withdrawal';
export type InvoiceStatus =
  | 'draft'
  | 'approved'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'cancelled'
  | 'credited';
export type BillStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'partially_paid'
  | 'paid'
  | 'cancelled';
export type PeriodStatus = 'open' | 'closing' | 'closed' | 'locked';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  job_title: string | null;
}

export interface Business {
  id: string;
  name: string;
  legal_name: string | null;
  business_type: string;
  industry: string;
  country: string;
  base_currency: string;
  time_zone: string;
  financial_year_start_month: number;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  tax_id: string | null;
  accounting_basis: 'accrual' | 'cash';
  inventory_valuation_method: 'weighted_average' | 'fifo';
  enforce_segregation_of_duties: boolean;
  approval_threshold: number;
  onboarding_completed: boolean;
  status: 'active' | 'suspended' | 'archived';
  created_at: string;
}

export interface Branch {
  id: string;
  business_id: string;
  code: string;
  name: string;
  is_headquarters: boolean;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface ChartAccount {
  id: string;
  business_id: string;
  code: string;
  name: string;
  account_type: AccountType;
  category: string;
  description: string | null;
  parent_id: string | null;
  normal_balance: NormalBalance;
  is_system: boolean;
  is_control_account: boolean;
  status: 'active' | 'inactive';
}

export interface AccountingPeriod {
  id: string;
  business_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: PeriodStatus;
  closed_at: string | null;
  reopened_reason: string | null;
}

export interface JournalLineInput {
  account_id: string;
  branch_id?: string;
  description?: string;
  debit: number | string;
  credit: number | string;
}

export interface JournalLineRecord {
  id: string;
  journal_entry_id: string;
  business_id: string;
  branch_id: string;
  account_id: string;
  description: string | null;
  debit: number;
  credit: number;
  currency: string;
  line_order: number;
  chart_of_accounts?: Pick<ChartAccount, 'code' | 'name' | 'account_type' | 'normal_balance'>;
  branches?: Pick<Branch, 'name' | 'code'>;
}

export interface JournalEntryRecord {
  id: string;
  business_id: string;
  branch_id: string;
  period_id: string | null;
  entry_number: string;
  entry_date: string;
  entry_type: JournalEntryType;
  description: string;
  reference: string | null;
  source_module: string | null;
  currency: string;
  exchange_rate: number;
  total_debit: number;
  total_credit: number;
  status: JournalStatus;
  reversed_by_entry_id: string | null;
  reversal_of_entry_id: string | null;
  is_inter_branch_elimination: boolean;
  posted_at: string | null;
  created_at: string;
  branches?: Pick<Branch, 'name' | 'code'>;
  journal_lines?: JournalLineRecord[];
}

export interface FinancialAccount {
  id: string;
  business_id: string;
  branch_id: string;
  ledger_account_id: string;
  name: string;
  account_type: FinancialAccountType;
  institution_name: string | null;
  account_number_masked: string | null;
  currency: string;
  provider_connection_status: 'manual' | 'pending_credentials' | 'connected' | 'error';
  imported_statement_balance: number | null;
  imported_statement_date: string | null;
  confirmed_provider_balance: number | null;
  status: 'active' | 'inactive';
  branches?: Pick<Branch, 'name' | 'code'>;
  chart_of_accounts?: Pick<ChartAccount, 'code' | 'name'>;
}

export interface CashTransaction {
  id: string;
  business_id: string;
  branch_id: string;
  financial_account_id: string;
  journal_entry_id: string | null;
  transaction_date: string;
  transaction_type: string;
  amount: number;
  direction: 'in' | 'out';
  reference: string | null;
  description: string;
  reconciled: boolean;
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  branch_id: string | null;
  name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  tax_id: string | null;
  credit_terms_days: number;
  credit_limit: number;
  notes: string | null;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface Supplier {
  id: string;
  business_id: string;
  branch_id: string | null;
  name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  tax_id: string | null;
  payment_terms_days: number;
  notes: string | null;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface InvoiceRecord {
  id: string;
  business_id: string;
  branch_id: string;
  customer_id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  currency: string;
  exchange_rate: number;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  status: InvoiceStatus;
  journal_entry_id: string | null;
  notes: string | null;
  created_at: string;
  customers?: Pick<Customer, 'name' | 'company_name' | 'email'>;
  branches?: Pick<Branch, 'name' | 'code'>;
}

export interface SupplierBillRecord {
  id: string;
  business_id: string;
  branch_id: string;
  supplier_id: string;
  bill_number: string;
  bill_date: string;
  due_date: string;
  currency: string;
  subtotal: number;
  tax_total: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  status: BillStatus;
  notes: string | null;
  created_at: string;
  suppliers?: Pick<Supplier, 'name' | 'company_name' | 'email'>;
  branches?: Pick<Branch, 'name' | 'code'>;
}

export interface ExpenseRecord {
  id: string;
  business_id: string;
  branch_id: string;
  expense_number: string;
  expense_date: string;
  classification: ExpenseClassification;
  description: string;
  amount: number;
  tax_amount: number;
  currency: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'posted' | 'rejected';
  journal_entry_id: string | null;
  created_at: string;
  branches?: Pick<Branch, 'name' | 'code'>;
}

export interface NotificationRecord {
  id: string;
  business_id: string;
  branch_id: string | null;
  event_type: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ApprovalRecord {
  id: string;
  business_id: string;
  branch_id: string | null;
  entity_type: string;
  entity_id: string;
  amount: number;
  summary: string;
  requested_by: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  business_id: string | null;
  branch_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface TaxCodeRecord {
  id: string;
  business_id: string;
  code: string;
  name: string;
  rate: number;
  tax_type: string;
  pricing_mode: 'exclusive' | 'inclusive';
  jurisdiction: string;
  is_active: boolean;
}

export interface ExchangeRateRecord {
  id: string;
  business_id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  effective_date: string;
  source: string;
}

export interface DocumentRecord {
  id: string;
  business_id: string;
  branch_id: string | null;
  entity_type: string;
  entity_id: string | null;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  upload_status: string;
  created_at: string;
}

export interface BudgetRecord {
  id: string;
  business_id: string;
  branch_id: string | null;
  name: string;
  fiscal_year: number;
  period_type: 'monthly' | 'quarterly' | 'annual';
  status: 'draft' | 'pending_approval' | 'approved' | 'archived';
  notes: string | null;
  created_at: string;
}

export interface IntegrationRecord {
  id: string;
  business_id: string;
  branch_id: string | null;
  provider: 'samtill_pos' | 'custom_pos' | 'ecommerce' | 'inventory_service';
  display_name: string;
  status: 'not_connected' | 'pending_credentials' | 'active' | 'error' | 'paused';
  last_synced_at: string | null;
  created_at: string;
}

export interface IntegrationEventRecord {
  id: string;
  integration_id: string;
  event_type: string;
  idempotency_key: string;
  source_reference: string | null;
  status: 'received' | 'validated' | 'posted' | 'duplicate' | 'failed';
  error_message: string | null;
  retry_count: number;
  received_at: string;
  processed_at: string | null;
}

export interface PublicAppConfig {
  supabaseConfigured: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseServiceRoleConfigured: boolean;
  aiConfigured: boolean;
  samtillWebhookConfigured: boolean;
  paymentProviderConfigured: boolean;
  paymentProviderName: string;
}

export interface MigrationMeta {
  name: string;
  title: string;
  sql: string;
}
