import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateUpgradeProration,
  checkResourceLimit,
  classifyAiActivity,
  computeAiCreditStatus,
  computeNextPeriodEnd,
  findRecommendedPlanForFeature,
  getDowngradeWarnings,
  hasFeatureEntitlement,
  verifyPaymentAmountAndCurrency,
} from './entitlements.ts';
import type { EntitlementSnapshot, SubscriptionPlan } from '../types/subscription.ts';

const starterPlan: SubscriptionPlan = {
  id: 'p-starter',
  code: 'starter',
  name: 'Starter',
  description: null,
  billing_currency: 'GHS',
  monthly_price: 99,
  annual_price: 990,
  max_users: 2,
  max_branches: 1,
  max_transactions_monthly: 1000,
  max_ai_requests_monthly: 100,
  monthly_ai_credits: 100,
  storage_limit_mb: 512,
  is_custom_price: false,
  grace_period_days: 7,
  tier_rank: 1,
  features: { double_entry: true, basic_ai: true, budgets_forecasting: false, multi_branch: false },
  is_active: true,
  sort_order: 1,
};

const growthPlan: SubscriptionPlan = {
  ...starterPlan,
  id: 'p-growth',
  code: 'growth',
  name: 'Growth',
  monthly_price: 249,
  annual_price: 2490,
  max_users: 5,
  max_branches: 3,
  max_transactions_monthly: 5000,
  monthly_ai_credits: 500,
  tier_rank: 2,
  features: { double_entry: true, basic_ai: true, budgets_forecasting: true, multi_branch: true },
  sort_order: 2,
};

const baseEntitlements: EntitlementSnapshot = {
  businessId: 'biz-1',
  subscriptionId: 'sub-1',
  planId: 'p-growth',
  planCode: 'growth',
  planName: 'Growth',
  tierRank: 2,
  status: 'active',
  billingCycle: 'monthly',
  startedAt: '2026-12-01T00:00:00.000Z',
  currentPeriodStart: '2026-12-01T00:00:00.000Z',
  currentPeriodEnd: '2027-01-01T00:00:00.000Z',
  nextPaymentDueAt: '2027-01-01T00:00:00.000Z',
  gracePeriodEndAt: null,
  cancelAtPeriodEnd: false,
  pendingPlanId: null,
  pendingBillingCycle: null,
  writeAllowed: true,
  aiAllowed: true,
  readOnlyMode: false,
  hasCustomEnterprise: false,
  limits: { maxBranches: 3, maxUsers: 5, maxTransactionsMonthly: 5000, monthlyAiCredits: 500, storageLimitMb: 5120 },
  usage: { branchesUsed: 2, usersUsed: 4, transactionsUsedThisMonth: 1200, storageUsedMb: 120 },
  features: { double_entry: true, basic_reports: true, basic_ai: true, budgets_forecasting: true, multi_branch: true },
  aiCredits: computeAiCreditStatus({ allowanceCredits: 500, purchasedCredits: 0, usedCredits: 100, reservedCredits: 0 }),
  pricing: { currency: 'GHS', monthlyPrice: 249, annualPrice: 2490 },
  paymentProviderConfigured: false,
  paymentProviderName: 'Moolre',
};

test('findRecommendedPlanForFeature returns lowest active tier with capability', () => {
  const recommended = findRecommendedPlanForFeature([growthPlan, starterPlan], 'budgets_forecasting');
  assert.equal(recommended?.code, 'growth');
  assert.equal(findRecommendedPlanForFeature([growthPlan, starterPlan], 'group_consolidation'), null);
});

test('checkResourceLimit enforces branch, user, and transaction caps and read-only mode', () => {
  assert.equal(checkResourceLimit(baseEntitlements, 'branches', 1).allowed, true);
  assert.equal(checkResourceLimit(baseEntitlements, 'branches', 2).allowed, false);
  assert.equal(checkResourceLimit(baseEntitlements, 'users', 2).allowed, false);
  const suspended: EntitlementSnapshot = { ...baseEntitlements, writeAllowed: false, readOnlyMode: true, status: 'suspended' };
  assert.equal(checkResourceLimit(suspended, 'transactions', 1).allowed, false);
  assert.equal(hasFeatureEntitlement(suspended, 'budgets_forecasting'), false);
  assert.equal(hasFeatureEntitlement(suspended, 'basic_reports'), true);
});

test('computeAiCreditStatus emits accurate 80%, 90%, and 100% warnings', () => {
  assert.equal(computeAiCreditStatus({ allowanceCredits: 100, purchasedCredits: 0, usedCredits: 79, reservedCredits: 0 }).warningLevel, null);
  assert.equal(computeAiCreditStatus({ allowanceCredits: 100, purchasedCredits: 0, usedCredits: 80, reservedCredits: 0 }).warningLevel, '80%');
  assert.equal(computeAiCreditStatus({ allowanceCredits: 100, purchasedCredits: 0, usedCredits: 92, reservedCredits: 0 }).warningLevel, '90%');
  assert.equal(computeAiCreditStatus({ allowanceCredits: 100, purchasedCredits: 0, usedCredits: 100, reservedCredits: 0 }).warningLevel, '100%');
  assert.equal(computeAiCreditStatus({ allowanceCredits: 100, purchasedCredits: 50, usedCredits: 100, reservedCredits: 10 }).remainingCredits, 40);
});

test('classifyAiActivity maps prompts to the 7 credit activity tiers', () => {
  assert.equal(classifyAiActivity('What is my cash balance?'), 'simple_question');
  assert.equal(classifyAiActivity('Explain my profit and loss statement'), 'explain_report');
  assert.equal(classifyAiActivity('Analyze revenue and expense categories'), 'revenue_expense_analysis');
  assert.equal(classifyAiActivity('Which branch performed best?'), 'compare_branches');
  assert.equal(classifyAiActivity('Give me a detailed analysis of working capital ratios'), 'detailed_financial_analysis');
  assert.equal(classifyAiActivity('Give me a cash flow forecast for next quarter'), 'cash_flow_forecasting');
  assert.equal(classifyAiActivity('Provide a comprehensive business performance analysis'), 'comprehensive_performance');
});

test('calculateUpgradeProration credits unused time accurately without going negative', () => {
  const res = calculateUpgradeProration({
    currentPlanPrice: 99,
    currentPeriodStart: '2026-12-01T00:00:00.000Z',
    currentPeriodEnd: '2026-12-31T00:00:00.000Z',
    targetPlanPrice: 249,
    nowIso: '2026-12-16T00:00:00.000Z',
  });
  assert.equal(res.prorationCredit, 49.5);
  assert.equal(res.amountDue, 199.5);
});

test('getDowngradeWarnings surfaces exceeded branch/user/tx limits and lost features', () => {
  const warnings = getDowngradeWarnings(baseEntitlements, starterPlan);
  assert.ok(warnings.some((w) => w.includes('active branches')));
  assert.ok(warnings.some((w) => w.includes('active users')));
  assert.ok(warnings.some((w) => w.includes('Budgeting & Cash-Flow Forecasting')));
});

test('verifyPaymentAmountAndCurrency rejects mismatched amounts or currencies', () => {
  assert.equal(verifyPaymentAmountAndCurrency({ expectedAmount: 249, expectedCurrency: 'GHS', paidAmountMajor: 249, paidCurrency: 'GHS' }), true);
  assert.equal(verifyPaymentAmountAndCurrency({ expectedAmount: 249, expectedCurrency: 'GHS', paidAmountMajor: 99, paidCurrency: 'GHS' }), false);
  assert.equal(verifyPaymentAmountAndCurrency({ expectedAmount: 249, expectedCurrency: 'GHS', paidAmountMajor: 249, paidCurrency: 'USD' }), false);
});

test('computeNextPeriodEnd advances monthly and annual dates accurately', () => {
  assert.equal(computeNextPeriodEnd('2026-01-15T00:00:00.000Z', 'monthly'), '2026-02-15T00:00:00.000Z');
  assert.equal(computeNextPeriodEnd('2026-01-15T00:00:00.000Z', 'annual'), '2027-01-15T00:00:00.000Z');
});
