import type {
  AiActivityCode,
  AiCreditStatus,
  BillingCycle,
  EntitlementSnapshot,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types/subscription.ts';

export const DEFAULT_AI_ACTIVITY_COSTS: Record<AiActivityCode, number> = {
  simple_question: 1,
  explain_report: 2,
  revenue_expense_analysis: 3,
  compare_branches: 5,
  detailed_financial_analysis: 8,
  cash_flow_forecasting: 10,
  comprehensive_performance: 15,
};

export const FEATURE_LABELS: Record<string, string> = {
  command_centre: 'Financial Command Centre',
  double_entry: 'Full Double-Entry Accounting',
  invoicing: 'Sales Invoicing & Quotations',
  expenses: 'Expense Management',
  contacts: 'Customer & Supplier Management',
  cash_banking: 'Cash & Bank Management',
  basic_reconciliation: 'Basic Bank Reconciliation',
  basic_reports: 'Standard Financial Statements',
  basic_ai: 'AI Financial Assistant',
  documents: 'Document Attachments',
  basic_notifications: 'Basic Financial Notifications',
  advanced_analytics: 'Advanced Financial Analytics',
  budgets_forecasting: 'Budgeting & Cash-Flow Forecasting',
  advanced_ai: 'Advanced AI Intelligence',
  multi_branch: 'Multi-Branch Management',
  approval_workflows: 'Permissions & Approval Workflows',
  advanced_integrations: 'Inventory & POS Integrations',
  recurring_billing: 'Recurring Invoices & Expenses',
  custom_reports: 'Customisable Financial Reports',
  group_consolidation: 'Multiple Entities & Group Consolidation',
};

/**
 * Resolves the lowest active plan that enables a given feature code (never hardcoded by plan name).
 */
export function findRecommendedPlanForFeature(
  plans: SubscriptionPlan[],
  featureCode: string
): SubscriptionPlan | null {
  const candidates = plans
    .filter((p) => p.is_active && Boolean(p.features?.[featureCode]))
    .sort((a, b) => (a.tier_rank || a.sort_order) - (b.tier_rank || b.sort_order));
  return candidates[0] ?? null;
}

/**
 * Checks feature entitlement from the authoritative EntitlementSnapshot.
 */
export function hasFeatureEntitlement(
  entitlements: EntitlementSnapshot | null | undefined,
  featureCode: string
): boolean {
  if (!entitlements) return false;
  if (!entitlements.writeAllowed && !['basic_reports', 'documents'].includes(featureCode)) {
    return false;
  }
  return Boolean(entitlements.features[featureCode]);
}

/**
 * Checks numeric resource limits (null means unlimited/custom).
 */
export function checkResourceLimit(
  entitlements: EntitlementSnapshot | null | undefined,
  resource: 'branches' | 'users' | 'transactions' | 'storage',
  increment = 1
): { allowed: boolean; used: number; limit: number | null; reason?: string } {
  if (!entitlements) {
    return { allowed: true, used: 0, limit: null };
  }
  if (entitlements.readOnlyMode) {
    return {
      allowed: false,
      used: 0,
      limit: 0,
      reason: 'Your subscription is currently read-only. Renew your plan to add or post new records.',
    };
  }

  let used = 0;
  let limit: number | null = null;
  let label = '';

  if (resource === 'branches') {
    used = entitlements.usage.branchesUsed;
    limit = entitlements.limits.maxBranches;
    label = 'active branch(es)';
  } else if (resource === 'users') {
    used = entitlements.usage.usersUsed;
    limit = entitlements.limits.maxUsers;
    label = 'user(s)';
  } else if (resource === 'transactions') {
    used = entitlements.usage.transactionsUsedThisMonth;
    limit = entitlements.limits.maxTransactionsMonthly;
    label = 'monthly transaction(s)';
  } else {
    used = entitlements.usage.storageUsedMb;
    limit = entitlements.limits.storageLimitMb;
    label = 'MB of document storage';
  }

  if (limit !== null && used + increment > limit) {
    return {
      allowed: false,
      used,
      limit,
      reason: `Your ${entitlements.planName ?? 'current'} plan allows up to ${limit.toLocaleString()} ${label}. Upgrade to increase this limit.`,
    };
  }

  return { allowed: true, used, limit };
}

/**
 * Computes AI warning level strictly at 80%, 90%, and 100% thresholds.
 */
export function computeAiCreditStatus(input: {
  allowanceCredits: number;
  purchasedCredits: number;
  usedCredits: number;
  reservedCredits: number;
  cycleStart?: string | null;
  cycleEnd?: string | null;
}): AiCreditStatus {
  const allowanceCredits = Math.max(0, Math.floor(input.allowanceCredits));
  const purchasedCredits = Math.max(0, Math.floor(input.purchasedCredits));
  const usedCredits = Math.max(0, Math.floor(input.usedCredits));
  const reservedCredits = Math.max(0, Math.floor(input.reservedCredits));
  const totalCredits = allowanceCredits + purchasedCredits;
  const remainingCredits = Math.max(0, totalCredits - usedCredits - reservedCredits);
  const usagePercent = totalCredits > 0 ? Math.min(100, Number(((usedCredits / totalCredits) * 100).toFixed(1))) : 100;

  let warningLevel: AiCreditStatus['warningLevel'] = null;
  if (totalCredits === 0 || usagePercent >= 100 || remainingCredits === 0) warningLevel = '100%';
  else if (usagePercent >= 90) warningLevel = '90%';
  else if (usagePercent >= 80) warningLevel = '80%';

  return {
    allowanceCredits,
    purchasedCredits,
    totalCredits,
    usedCredits,
    reservedCredits,
    remainingCredits,
    usagePercent,
    warningLevel,
    cycleStart: input.cycleStart ?? null,
    cycleEnd: input.cycleEnd ?? null,
  };
}

/**
 * Classifies a natural-language financial question into one of the 7 configurable AI activity tiers.
 */
export function classifyAiActivity(question: string): AiActivityCode {
  const q = question.toLowerCase();
  if (/comprehensive|board\s*report|full\s*business\s*review|executive\s*audit|complete\s*performance/.test(q)) {
    return 'comprehensive_performance';
  }
  if (/forecast|projection|next\s*(month|quarter|year)|predict|cash[\s-]*flow\s*outlook/.test(q)) {
    return 'cash_flow_forecasting';
  }
  if (/detailed\s*analysis|deep\s*dive|ratio|liquidity|working\s*capital|diagnostic/.test(q)) {
    return 'detailed_financial_analysis';
  }
  if (/branch|branches|location|compare\s*branches|best\s*performing\s*branch/.test(q)) {
    return 'compare_branches';
  }
  if (/revenue\s*and\s*expense|expense\s*categor|profitability|margin|cost\s*driver|top\s*expenses/.test(q)) {
    return 'revenue_expense_analysis';
  }
  if (/explain\s*(the|this|my)?\s*(report|statement|p&l|profit\s*and\s*loss|balance\s*sheet|cash\s*flow)/.test(q)) {
    return 'explain_report';
  }
  return 'simple_question';
}

/**
 * Calculates transparent server-authoritative upgrade proration.
 * Credits unused days on the current active period toward the upgraded plan price (never negative).
 */
export function calculateUpgradeProration(params: {
  currentPlanPrice: number | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  targetPlanPrice: number;
  nowIso?: string;
}): { targetPrice: number; prorationCredit: number; amountDue: number } {
  const targetPrice = Math.max(0, Number(params.targetPlanPrice.toFixed(2)));
  if (
    !params.currentPlanPrice ||
    params.currentPlanPrice <= 0 ||
    !params.currentPeriodStart ||
    !params.currentPeriodEnd
  ) {
    return { targetPrice, prorationCredit: 0, amountDue: targetPrice };
  }

  const nowMs = params.nowIso ? Date.parse(params.nowIso) : Date.now();
  const startMs = Date.parse(params.currentPeriodStart);
  const endMs = Date.parse(params.currentPeriodEnd);

  if (Number.isNaN(nowMs) || Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs || nowMs >= endMs) {
    return { targetPrice, prorationCredit: 0, amountDue: targetPrice };
  }

  const remainingRatio = Math.max(0, Math.min(1, (endMs - Math.max(nowMs, startMs)) / (endMs - startMs)));
  const rawCredit = params.currentPlanPrice * remainingRatio;
  const prorationCredit = Math.min(targetPrice, Number(rawCredit.toFixed(2)));
  const amountDue = Math.max(0, Number((targetPrice - prorationCredit).toFixed(2)));
  return { targetPrice, prorationCredit, amountDue };
}

/**
 * Computes downgrade warnings without deleting any customer data.
 */
export function getDowngradeWarnings(
  entitlements: EntitlementSnapshot,
  targetPlan: SubscriptionPlan
): string[] {
  const warnings: string[] = [];
  if (targetPlan.max_branches !== null && entitlements.usage.branchesUsed > targetPlan.max_branches) {
    warnings.push(
      `You currently have ${entitlements.usage.branchesUsed} active branches, but ${targetPlan.name} allows ${targetPlan.max_branches}. Existing branches will be kept, but adding new ones will be paused.`
    );
  }
  if (targetPlan.max_users !== null && entitlements.usage.usersUsed > targetPlan.max_users) {
    warnings.push(
      `You currently have ${entitlements.usage.usersUsed} active users, but ${targetPlan.name} allows ${targetPlan.max_users}. Existing users will remain, but new invitations will be paused.`
    );
  }
  if (
    targetPlan.max_transactions_monthly !== null &&
    entitlements.usage.transactionsUsedThisMonth > targetPlan.max_transactions_monthly
  ) {
    warnings.push(
      `Your current monthly transactions (${entitlements.usage.transactionsUsedThisMonth.toLocaleString()}) exceed ${targetPlan.name}'s limit (${targetPlan.max_transactions_monthly.toLocaleString()}).`
    );
  }
  for (const [code, currentlyEnabled] of Object.entries(entitlements.features)) {
    if (currentlyEnabled && !targetPlan.features?.[code]) {
      warnings.push(`Feature will become unavailable at next renewal: ${FEATURE_LABELS[code] ?? code}.`);
    }
  }
  return warnings;
}

/**
 * Authoritative verification check matching provider-returned payment amount and currency.
 */
export function verifyPaymentAmountAndCurrency(params: {
  expectedAmount: number;
  expectedCurrency: string;
  paidAmountMajor: number;
  paidCurrency: string;
}): boolean {
  if (params.expectedCurrency.toUpperCase() !== params.paidCurrency.toUpperCase()) return false;
  return Math.abs(Number(params.expectedAmount) - Number(params.paidAmountMajor)) < 0.01;
}

export function computeNextPeriodEnd(startIso: string, cycle: BillingCycle): string {
  const start = new Date(startIso);
  const next = new Date(start.getTime());
  if (cycle === 'annual') {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next.toISOString();
}

export function getStatusLabel(status: SubscriptionStatus): string {
  const map: Record<SubscriptionStatus, string> = {
    no_subscription: 'No Active Plan',
    pending_payment: 'Pending Payment',
    trialing: 'Trial',
    active: 'Active',
    renewal_due: 'Renewal Due',
    past_due: 'Past Due',
    grace_period: 'Grace Period',
    suspended: 'Suspended (Read-Only)',
    expired: 'Expired (Read-Only)',
    cancelled: 'Cancelled',
  };
  return map[status] ?? status;
}

export function getDaysUntil(isoDate: string | null | undefined, nowMs = Date.now()): number | null {
  if (!isoDate) return null;
  const targetMs = Date.parse(isoDate);
  if (Number.isNaN(targetMs)) return null;
  return Math.ceil((targetMs - nowMs) / 86_400_000);
}
