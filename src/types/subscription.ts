export type SubscriptionStatus =
  | 'no_subscription'
  | 'pending_payment'
  | 'trialing'
  | 'active'
  | 'renewal_due'
  | 'past_due'
  | 'grace_period'
  | 'suspended'
  | 'expired'
  | 'cancelled';

export type BillingCycle = 'monthly' | 'annual';

export type AiActivityCode =
  | 'simple_question'
  | 'explain_report'
  | 'revenue_expense_analysis'
  | 'compare_branches'
  | 'detailed_financial_analysis'
  | 'cash_flow_forecasting'
  | 'comprehensive_performance';

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  billing_currency: string;
  monthly_price: number | null;
  annual_price: number | null;
  max_users: number | null;
  max_branches: number | null;
  max_transactions_monthly: number | null;
  max_ai_requests_monthly: number | null;
  monthly_ai_credits: number | null;
  storage_limit_mb: number | null;
  is_custom_price: boolean;
  grace_period_days: number;
  tier_rank: number;
  features: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
}

export interface PlanFeatureRow {
  id: string;
  plan_id: string;
  feature_code: string;
  feature_label: string;
  enabled: boolean;
  description: string | null;
}

export interface BusinessSubscription {
  id: string;
  business_id: string;
  plan_id: string | null;
  billing_cycle: BillingCycle;
  status: SubscriptionStatus;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  next_payment_due_at: string | null;
  grace_period_end_at: string | null;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  pending_plan_id: string | null;
  pending_billing_cycle: BillingCycle | null;
  external_gateway_ref: string | null;
  suspended_reason: string | null;
  subscription_plans?: SubscriptionPlan | null;
  businesses?: { name: string } | null;
}

export interface EnterpriseCustomEntitlement {
  id: string;
  business_id: string;
  subscription_id: string | null;
  custom_monthly_price: number | null;
  custom_annual_price: number | null;
  billing_currency: string;
  max_branches: number | null;
  max_users: number | null;
  max_transactions_monthly: number | null;
  monthly_ai_credits: number | null;
  storage_limit_mb: number | null;
  feature_overrides: Record<string, boolean>;
  billing_arrangement_notes: string | null;
}

export interface AiCreditStatus {
  allowanceCredits: number;
  purchasedCredits: number;
  totalCredits: number;
  usedCredits: number;
  reservedCredits: number;
  remainingCredits: number;
  usagePercent: number;
  warningLevel: null | '80%' | '90%' | '100%';
  cycleStart: string | null;
  cycleEnd: string | null;
}

export interface EntitlementSnapshot {
  businessId: string;
  subscriptionId: string | null;
  planId: string | null;
  planCode: string | null;
  planName: string | null;
  tierRank: number;
  status: SubscriptionStatus;
  billingCycle: BillingCycle | null;
  startedAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextPaymentDueAt: string | null;
  gracePeriodEndAt: string | null;
  cancelAtPeriodEnd: boolean;
  pendingPlanId: string | null;
  pendingBillingCycle: BillingCycle | null;
  writeAllowed: boolean;
  aiAllowed: boolean;
  readOnlyMode: boolean;
  hasCustomEnterprise: boolean;
  limits: {
    maxBranches: number | null;
    maxUsers: number | null;
    maxTransactionsMonthly: number | null;
    monthlyAiCredits: number | null;
    storageLimitMb: number | null;
  };
  usage: {
    branchesUsed: number;
    usersUsed: number;
    transactionsUsedThisMonth: number;
    storageUsedMb: number;
  };
  features: Record<string, boolean>;
  aiCredits: AiCreditStatus;
  pricing: {
    currency: string;
    monthlyPrice: number | null;
    annualPrice: number | null;
  };
  paymentProviderConfigured: boolean;
  paymentProviderName: string;
}

export interface PaymentTransaction {
  id: string;
  business_id: string;
  subscription_id: string | null;
  plan_id: string | null;
  reference: string;
  provider: string;
  payment_method: string | null;
  purpose: 'subscription' | 'renewal' | 'upgrade' | 'ai_credit_pack';
  billing_cycle: BillingCycle;
  amount: number;
  currency: string;
  proration_credit: number;
  status: 'pending' | 'verified' | 'failed' | 'refunded' | 'suspicious' | 'cancelled';
  verification_source: 'webhook' | 'provider_verify' | 'manual_admin' | null;
  receipt_number: string | null;
  evidence_note: string | null;
  verified_at: string | null;
  failure_reason: string | null;
  created_at: string;
  businesses?: { name: string } | null;
  subscription_plans?: { name: string; code: string } | null;
}

export interface AiActivityPricingRow {
  activity_code: AiActivityCode;
  display_name: string;
  description: string | null;
  credits_cost: number;
  is_active: boolean;
}

export interface AiUsageLogRow {
  id: string;
  business_id: string;
  user_id: string;
  activity_type: string;
  model: string;
  prompt_summary: string | null;
  input_tokens: number;
  output_tokens: number;
  credits_consumed: number;
  provider_cost_usd: number;
  status: string;
  created_at: string;
}

export interface BillingSettings {
  id: number;
  default_grace_period_days: number;
  reminder_days_before: number[];
  ai_warning_thresholds: number[];
  refund_on_ai_failure: boolean;
  credit_topups_enabled: boolean;
  default_currency: string;
}
