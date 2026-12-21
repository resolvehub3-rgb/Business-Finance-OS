import React, { useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { Business } from '../../types/domain';
import type {
  AiActivityPricingRow,
  AiUsageLogRow,
  BillingCycle,
  EntitlementSnapshot,
  PaymentTransaction,
  SubscriptionPlan,
} from '../../types/subscription';
import {
  FEATURE_LABELS,
  calculateUpgradeProration,
  getDowngradeWarnings,
  getStatusLabel,
} from '../../lib/entitlements';
import { formatDate, formatRelativeTime } from '../../lib/format';

interface CreditPackageRow {
  id: string;
  code: string;
  name: string;
  credits: number;
  price: number;
  currency: string;
}

interface BillingViewProps {
  supabase: SupabaseClient;
  business: Business;
  entitlements: EntitlementSnapshot | null;
  plans: SubscriptionPlan[];
  activityPricing: AiActivityPricingRow[];
  payments: PaymentTransaction[];
  aiUsage: AiUsageLogRow[];
  creditPackages: CreditPackageRow[];
  onRefresh: () => Promise<void>;
}

function escapeHtml(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadPaymentReceipt(payment: PaymentTransaction, businessName: string) {
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${escapeHtml(payment.receipt_number || payment.reference)}</title>
  <style>
    body { font-family: Inter, Arial, sans-serif; color: #080B09; max-width: 680px; margin: 40px auto; padding: 32px; border: 1px solid #DDE4E0; border-radius: 12px; }
    h1 { color: #064E3B; margin: 0 0 6px; font-size: 22px; }
    .muted { color: #5A6761; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; font-size: 14px; }
    td, th { padding: 10px 8px; border-bottom: 1px solid #EEF2F0; text-align: left; }
    .right { text-align: right; font-variant-numeric: tabular-nums; }
    .total { font-weight: 700; font-size: 16px; border-top: 2px solid #064E3B; }
  </style>
</head>
<body>
  <h1>Business Finance OS — Payment Receipt</h1>
  <div class="muted">SamTeck Digital Ltd · Verified Billing Record</div>
  <table>
    <tr><th>Receipt Number</th><td class="right">${escapeHtml(payment.receipt_number || 'Pending')}</td></tr>
    <tr><th>Payment Reference</th><td class="right">${escapeHtml(payment.reference)}</td></tr>
    <tr><th>Business</th><td class="right">${escapeHtml(businessName)}</td></tr>
    <tr><th>Plan / Item</th><td class="right">${escapeHtml(payment.subscription_plans?.name || (payment.purpose ?? 'subscription').replace(/_/g, ' '))}</td></tr>
    <tr><th>Billing Cycle</th><td class="right">${escapeHtml(payment.billing_cycle)}</td></tr>
    <tr><th>Status</th><td class="right">${escapeHtml(String(payment.status || 'pending').toUpperCase())}</td></tr>
    <tr><th>Verification Source</th><td class="right">${escapeHtml(payment.verification_source || 'Pending')}</td></tr>
    <tr><th>Date Verified</th><td class="right">${escapeHtml(payment.verified_at ? formatDate(payment.verified_at) : formatDate(payment.created_at))}</td></tr>
    <tr class="total"><td>Amount Paid</td><td class="right">${escapeHtml(payment.currency)} ${Number(payment.amount).toFixed(2)}</td></tr>
  </table>
  <p class="muted" style="margin-top:24px;">Keep this receipt for your accounting and audit records.</p>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BFOS-Receipt-${payment.receipt_number || payment.reference}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function UsageBar({ label, used, limit, unit }: { label: string; used: number; limit: number | null; unit?: string }) {
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const barColor = pct >= 100 ? 'bg-red-600' : pct >= 90 ? 'bg-amber-600' : pct >= 80 ? 'bg-amber-500' : 'bg-[#0B7A53]';
  return (
    <div className="bg-white border border-[#DDE4E0] rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#080B09]">{label}</span>
        <span className="font-mono text-[#4B5852] tabular-nums">
          {used.toLocaleString()}{unit ? ` ${unit}` : ''} / {limit === null ? 'Custom' : `${limit.toLocaleString()}${unit ? ` ${unit}` : ''}`}
        </span>
      </div>
      {limit !== null && (
        <div className="h-2 rounded-full bg-[#EEF2F0] overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export const BillingView: React.FC<BillingViewProps> = ({
  supabase,
  business,
  entitlements,
  plans,
  activityPricing,
  payments,
  aiUsage,
  creditPackages,
  onRefresh,
}) => {
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(entitlements?.billingCycle ?? 'monthly');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [downgradeConfirm, setDowngradeConfirm] = useState<{ plan: SubscriptionPlan; warnings: string[] } | null>(null);

  const callApi = async <T,>(url: string, body?: Record<string, unknown>): Promise<T> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Your session expired. Please sign in again.');
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as T & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Billing request failed.');
    return json;
  };

  const handleCheckout = async (
    plan: SubscriptionPlan,
    purpose: 'subscription' | 'renewal' | 'upgrade',
    cycle: BillingCycle
  ) => {
    setBusyKey(`plan:${plan.id}`);
    setFeedback(null);
    try {
      const res = await callApi<{
        payment: PaymentTransaction;
        providerConfigured: boolean;
        authorizationUrl?: string;
        message?: string;
      }>('/api/billing/checkout', {
        businessId: business.id,
        planId: plan.id,
        billingCycle: cycle,
        purpose,
      });

      if (res.providerConfigured && res.authorizationUrl) {
        window.location.assign(res.authorizationUrl);
        return;
      }

      setFeedback({
        type: 'info',
        text: `${res.message || 'Pending reference created.'} Reference: ${res.payment.reference}`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to start checkout.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleBuyCreditPack = async (pack: CreditPackageRow) => {
    setBusyKey(`pack:${pack.id}`);
    setFeedback(null);
    try {
      const res = await callApi<{
        payment: PaymentTransaction;
        providerConfigured: boolean;
        authorizationUrl?: string;
        message?: string;
      }>('/api/billing/checkout', {
        businessId: business.id,
        creditPackageId: pack.id,
        billingCycle: 'monthly',
        purpose: 'ai_credit_pack',
      });
      if (res.providerConfigured && res.authorizationUrl) {
        window.location.assign(res.authorizationUrl);
        return;
      }
      setFeedback({
        type: 'info',
        text: `${res.message || 'Pending credit pack reference created.'} Reference: ${res.payment.reference}`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to start credit pack purchase.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleVerifyReference = async (reference: string) => {
    setBusyKey(`verify:${reference}`);
    setFeedback(null);
    try {
      const res = await callApi<{ ok: boolean; status: string; receiptNumber?: string; error?: string }>(
        '/api/billing/verify',
        { businessId: business.id, reference }
      );
      setFeedback({
        type: res.ok ? 'success' : 'error',
        text: res.ok
          ? `Payment verified successfully. Receipt: ${res.receiptNumber || reference}`
          : res.error || `Payment status: ${res.status}`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to verify payment.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleScheduleDowngrade = async (plan: SubscriptionPlan) => {
    setBusyKey(`down:${plan.id}`);
    setFeedback(null);
    try {
      await callApi('/api/billing/downgrade', {
        businessId: business.id,
        planId: plan.id,
        billingCycle: selectedCycle,
      });
      setDowngradeConfirm(null);
      setFeedback({
        type: 'success',
        text: `Downgrade to ${plan.name} scheduled for your next renewal. No existing records or branches will be deleted.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to schedule downgrade.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCancelRenewal = async (cancel: boolean) => {
    setBusyKey('cancel');
    setFeedback(null);
    try {
      await callApi('/api/billing/cancel-renewal', { businessId: business.id, cancel });
      setFeedback({
        type: 'success',
        text: cancel
          ? 'Renewal cancelled. Your current plan stays active until the end of the billing period.'
          : 'Renewal resumed for your current plan.',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update renewal setting.' });
    } finally {
      setBusyKey(null);
    }
  };

  const activeFeaturesList = useMemo(() => {
    if (!entitlements) return [];
    return Object.entries(entitlements.features)
      .filter(([, enabled]) => Boolean(enabled))
      .map(([code]) => FEATURE_LABELS[code] || (code ?? '').replace(/_/g, ' '));
  }, [entitlements]);

  const currentPlanPrice = entitlements
    ? entitlements.billingCycle === 'annual'
      ? entitlements.pricing.annualPrice
      : entitlements.pricing.monthlyPrice
    : null;

  const credit = entitlements?.aiCredits;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Subscription &amp; Billing</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Authoritative plan entitlements, shared AI credits, renewal lifecycle, and verified payment history for {business.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DDE4E0] bg-white hover:bg-[#F2F5F3] text-xs font-semibold text-[#080B09] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Status</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
              : 'bg-[#F2F5F3] border-[#DDE4E0] text-[#080B09]'
          }`}
        >
          {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Payment Gateway Honesty Notice */}
      {entitlements && !entitlements.paymentProviderConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>Live Payment Gateway Pending Credentials:</strong> Online Mobile Money and Card checkout uses{' '}
            {entitlements.paymentProviderName} once <span className="font-mono">MOOLRE_API_USER</span>,{' '}
            <span className="font-mono">MOOLRE_API_PUBKEY</span>, and{' '}
            <span className="font-mono">MOOLRE_ACCOUNT_NUMBER</span> are added to server Secrets. Selecting a plan below creates a real pending payment reference for verification—no payments are simulated or auto-approved.
          </div>
        </div>
      )}

      {/* Current Subscription Summary Card */}
      <div className="bg-[#032219] text-white rounded-2xl p-6 border border-[#064E3B] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs uppercase tracking-wider text-emerald-200/75 font-semibold">Current Plan</span>
              <span className="px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-semibold">
                {getStatusLabel(entitlements?.status ?? 'no_subscription')}
              </span>
              {entitlements?.cancelAtPeriodEnd && (
                <span className="px-2.5 py-0.5 rounded-md bg-amber-400/20 text-amber-200 text-[11px] font-semibold">
                  Ends at Period Close
                </span>
              )}
            </div>
            <h2 className="font-display text-3xl font-bold tracking-tight">
              {entitlements?.planName || 'No Active Plan Selected'}
            </h2>
            <p className="text-xs text-emerald-100/80">
              {currentPlanPrice !== null && entitlements?.billingCycle
                ? `${entitlements.pricing.currency} ${Number(currentPlanPrice).toLocaleString()} / ${entitlements.billingCycle === 'annual' ? 'year' : 'month'}`
                : 'Choose a plan below to activate full operational limits and monthly AI credits.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {entitlements?.planId && entitlements.status !== 'no_subscription' && !entitlements.hasCustomEnterprise && (
              <button
                type="button"
                disabled={busyKey === `plan:${entitlements.planId}`}
                onClick={() => {
                  const p = plans.find((x) => x.id === entitlements.planId);
                  if (p) void handleCheckout(p, 'renewal', entitlements.billingCycle ?? 'monthly');
                }}
                className="px-4 py-2 rounded-lg bg-[#0B7A53] hover:bg-[#10A370] text-white text-xs font-semibold cursor-pointer"
              >
                Renew Subscription
              </button>
            )}
            {entitlements?.subscriptionId && ['active', 'trialing', 'renewal_due'].includes(entitlements.status) && (
              <button
                type="button"
                disabled={busyKey === 'cancel'}
                onClick={() => void handleToggleCancelRenewal(!entitlements.cancelAtPeriodEnd)}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                {entitlements.cancelAtPeriodEnd ? 'Resume Renewal' : 'Cancel Renewal'}
              </button>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-4 pt-4 border-t border-white/10 text-xs">
          <div>
            <div className="text-emerald-200/70">Billing Interval</div>
            <div className="font-semibold capitalize mt-0.5">{entitlements?.billingCycle ?? '—'}</div>
          </div>
          <div>
            <div className="text-emerald-200/70">Start Date</div>
            <div className="font-semibold mt-0.5">{entitlements?.startedAt ? formatDate(entitlements.startedAt) : '—'}</div>
          </div>
          <div>
            <div className="text-emerald-200/70">Next Payment Due</div>
            <div className="font-semibold mt-0.5">{entitlements?.nextPaymentDueAt ? formatDate(entitlements.nextPaymentDueAt) : '—'}</div>
          </div>
          <div>
            <div className="text-emerald-200/70">Grace Period Ends</div>
            <div className="font-semibold mt-0.5">{entitlements?.gracePeriodEndAt ? formatDate(entitlements.gracePeriodEndAt) : '7-day policy'}</div>
          </div>
        </div>
      </div>

      {/* AI Credits Usage & Warning Banner */}
      {credit && (
        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-[#064E3B] text-white flex items-center justify-center">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#080B09]">Shared AI Credits</h3>
                <p className="text-xs text-[#5A6761]">
                  Shared across all authorized employees in {business.name}. Monthly allowance resets each cycle without rollover.
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-2xl font-bold text-[#064E3B] tabular-nums">
                {credit.remainingCredits.toLocaleString()} <span className="text-xs font-medium text-[#5A6761]">remaining</span>
              </div>
              <div className="text-[11px] text-[#5A6761]">
                {credit.usedCredits.toLocaleString()} used of {credit.totalCredits.toLocaleString()}
                {credit.cycleEnd ? ` · Resets ${formatDate(credit.cycleEnd)}` : ''}
              </div>
            </div>
          </div>

          <div className="h-3 rounded-full bg-[#EEF2F0] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                credit.warningLevel === '100%'
                  ? 'bg-red-600'
                  : credit.warningLevel === '90%'
                  ? 'bg-amber-600'
                  : credit.warningLevel === '80%'
                  ? 'bg-amber-500'
                  : 'bg-[#0B7A53]'
              }`}
              style={{ width: `${Math.min(100, credit.usagePercent)}%` }}
            />
          </div>

          {credit.warningLevel && (
            <div
              role="alert"
              className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-start gap-2 ${
                credit.warningLevel === '100%'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {credit.warningLevel === '100%'
                  ? `Monthly AI credits exhausted (100%). New AI queries are paused until ${credit.cycleEnd ? formatDate(credit.cycleEnd) : 'next cycle'}, or upgrade your plan. All accounting modules remain completely accessible.`
                  : `AI credit usage has reached ${credit.warningLevel} of your monthly allowance. You will never be automatically charged.`}
              </span>
            </div>
          )}

          {creditPackages.length > 0 && (
            <div className="pt-2 border-t border-[#EEF2F0]">
              <div className="text-xs font-bold text-[#080B09] mb-2">Optional AI Credit Top-Up Packs</div>
              <div className="grid sm:grid-cols-3 gap-3">
                {creditPackages.map((pack) => (
                  <div key={pack.id} className="border border-[#DDE4E0] rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#080B09]">{pack.name}</div>
                      <div className="text-[11px] text-[#5A6761]">{pack.credits.toLocaleString()} credits · {pack.currency} {Number(pack.price).toFixed(2)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `pack:${pack.id}`}
                      onClick={() => void handleBuyCreditPack(pack)}
                      className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Buy
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Resource Usage Meters */}
      {entitlements && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <UsageBar label="Active Branches" used={entitlements.usage.branchesUsed} limit={entitlements.limits.maxBranches} />
          <UsageBar label="Active Users" used={entitlements.usage.usersUsed} limit={entitlements.limits.maxUsers} />
          <UsageBar label="Monthly Transactions" used={entitlements.usage.transactionsUsedThisMonth} limit={entitlements.limits.maxTransactionsMonthly} />
          <UsageBar label="Document Storage" used={entitlements.usage.storageUsedMb} limit={entitlements.limits.storageLimitMb} unit="MB" />
        </div>
      )}

      {/* Available Subscription Plans */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#080B09]">Plans &amp; Upgrades</h2>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white border border-[#DDE4E0]">
            {(['monthly', 'annual'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCycle(c)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                  selectedCycle === c ? 'bg-[#064E3B] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
                }`}
              >
                {c === 'annual' ? 'Annual (Save 2 mo)' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          {plans.map((plan) => {
            const isCurrent = entitlements?.planId === plan.id;
            const targetPrice = selectedCycle === 'annual' ? plan.annual_price : plan.monthly_price;
            const isUpgrade = (entitlements?.tierRank ?? 0) < (plan.tier_rank || plan.sort_order);
            const isDowngrade = isCurrent === false && (entitlements?.tierRank ?? 0) > (plan.tier_rank || plan.sort_order);
            const proration =
              isUpgrade && !plan.is_custom_price && targetPrice !== null && entitlements?.status === 'active'
                ? calculateUpgradeProration({
                    currentPlanPrice: currentPlanPrice,
                    currentPeriodStart: entitlements.currentPeriodStart,
                    currentPeriodEnd: entitlements.currentPeriodEnd,
                    targetPlanPrice: Number(targetPrice),
                  })
                : null;

            return (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl p-5 border flex flex-col justify-between gap-4 ${
                  isCurrent ? 'border-[#064E3B] ring-2 ring-[#064E3B]/15' : 'border-[#DDE4E0]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#080B09]">{plan.name}</h3>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-[#064E3B]">
                        Current
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="font-mono text-2xl font-bold text-[#080B09] tabular-nums">
                      {plan.is_custom_price || targetPrice === null
                        ? 'Custom'
                        : `${plan.billing_currency} ${Number(targetPrice).toLocaleString()}`}
                    </div>
                    <div className="text-[11px] text-[#5A6761]">
                      {plan.is_custom_price ? 'Tailored quotation' : `per ${selectedCycle === 'annual' ? 'year' : 'month'}`}
                    </div>
                    {proration && proration.prorationCredit > 0 && (
                      <div className="text-[11px] text-[#064E3B] font-medium mt-1">
                        Estimated today after credit: {plan.billing_currency} {proration.amountDue.toFixed(2)}
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[#4B5852] leading-relaxed">{plan.description}</p>

                  <ul className="space-y-1.5 text-xs text-[#2A3731] pt-2 border-t border-[#EEF2F0]">
                    <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#0B7A53]" /><span>{plan.max_branches ?? 'Custom'} branch(es)</span></li>
                    <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#0B7A53]" /><span>{plan.max_users ?? 'Custom'} users</span></li>
                    <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#0B7A53]" /><span>{plan.max_transactions_monthly ? `${plan.max_transactions_monthly.toLocaleString()} tx/mo` : 'Custom volume'}</span></li>
                    <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#0B7A53]" /><span>{plan.monthly_ai_credits ? `${plan.monthly_ai_credits.toLocaleString()} AI credits/mo` : 'Custom AI capacity'}</span></li>
                  </ul>
                </div>

                <div>
                  {plan.is_custom_price ? (
                    <div className="text-center py-2 px-3 rounded-lg bg-[#F2F5F3] border border-[#DDE4E0] text-xs font-semibold text-[#080B09]">
                      Contact SamTeck Digital
                    </div>
                  ) : isCurrent && entitlements?.billingCycle === selectedCycle ? (
                    <button
                      type="button"
                      disabled={busyKey === `plan:${plan.id}`}
                      onClick={() => void handleCheckout(plan, 'renewal', selectedCycle)}
                      className="w-full py-2 px-3 rounded-lg border border-[#064E3B] text-[#064E3B] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
                    >
                      Renew {selectedCycle === 'annual' ? 'Annual' : 'Monthly'}
                    </button>
                  ) : isDowngrade && entitlements ? (
                    <button
                      type="button"
                      onClick={() => setDowngradeConfirm({ plan, warnings: getDowngradeWarnings(entitlements, plan) })}
                      className="w-full py-2 px-3 rounded-lg border border-[#DDE4E0] text-[#080B09] text-xs font-semibold hover:bg-[#F2F5F3] cursor-pointer"
                    >
                      Schedule Downgrade
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === `plan:${plan.id}`}
                      onClick={() => void handleCheckout(plan, isUpgrade && entitlements?.status === 'active' ? 'upgrade' : 'subscription', selectedCycle)}
                      className="w-full py-2 px-3 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer"
                    >
                      {busyKey === `plan:${plan.id}`
                        ? 'Preparing...'
                        : isCurrent
                        ? `Switch to ${selectedCycle === 'annual' ? 'Annual' : 'Monthly'}`
                        : isUpgrade
                        ? `Upgrade to ${plan.name}`
                        : `Select ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Downgrade Warning Confirmation */}
      {downgradeConfirm && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-amber-900">
              Confirm Scheduled Downgrade to {downgradeConfirm.plan.name}
            </h3>
            <button type="button" onClick={() => setDowngradeConfirm(null)} className="text-amber-800 cursor-pointer">
              <XCircle className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-amber-900">
            Takes effect at your next renewal. No existing branches, users, invoices, or accounting records will ever be deleted.
          </p>
          {downgradeConfirm.warnings.length > 0 && (
            <ul className="space-y-1 text-xs text-amber-900 list-disc pl-5">
              {downgradeConfirm.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busyKey === `down:${downgradeConfirm.plan.id}`}
              onClick={() => void handleScheduleDowngrade(downgradeConfirm.plan)}
              className="px-4 py-2 rounded-lg bg-amber-800 text-white text-xs font-semibold cursor-pointer"
            >
              Confirm Downgrade at Renewal
            </button>
            <button
              type="button"
              onClick={() => setDowngradeConfirm(null)}
              className="px-4 py-2 rounded-lg border border-amber-400 text-amber-900 text-xs font-semibold cursor-pointer"
            >
              Keep Current Plan
            </button>
          </div>
        </div>
      )}

      {/* Included Features & AI Credit Cost Schedule */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-3">
          <h3 className="font-display text-base font-bold text-[#080B09]">Included Plan Features</h3>
          {activeFeaturesList.length === 0 ? (
            <p className="text-xs text-[#5A6761]">Select a subscription plan to activate module entitlements.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              {activeFeaturesList.map((label) => (
                <div key={label} className="flex items-center gap-2 text-[#2A3731]">
                  <Check className="h-3.5 w-3.5 text-[#0B7A53] shrink-0" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-3">
          <h3 className="font-display text-base font-bold text-[#080B09]">AI Credit Activity Rates</h3>
          <div className="divide-y divide-[#EEF2F0] text-xs">
            {activityPricing.map((row) => (
              <div key={row.activity_code} className="py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-[#080B09]">{row.display_name}</span>
                <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                  {row.credits_cost} {row.credits_cost === 1 ? 'credit' : 'credits'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Payment History & Downloadable Receipts */}
      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DDE4E0] flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-[#064E3B]" />
          <h3 className="font-display text-base font-bold text-[#080B09]">Payment History &amp; Receipts</h3>
        </div>
        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5A6761]">No subscription payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Purpose / Plan</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 whitespace-nowrap text-[#4B5852]">{formatDate(p.created_at)}</td>
                    <td className="px-5 py-3 font-mono text-[#080B09]">{p.reference}</td>
                    <td className="px-5 py-3 capitalize">{p.subscription_plans?.name || (p.purpose ?? 'subscription').replace(/_/g, ' ')} ({p.billing_cycle || 'monthly'})</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums">
                      {p.currency} {Number(p.amount).toFixed(2)}
                    </td>
                    <td className="px-5 py-3 capitalize font-semibold">
                      <span className={p.status === 'verified' ? 'text-[#064E3B]' : p.status === 'failed' || p.status === 'suspicious' ? 'text-red-700' : 'text-amber-700'}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {p.status === 'verified' ? (
                        <button
                          type="button"
                          onClick={() => downloadPaymentReceipt(p, business.name)}
                          className="inline-flex items-center gap-1 text-[#064E3B] font-semibold hover:underline cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          <span>Receipt</span>
                        </button>
                      ) : p.status === 'pending' && entitlements?.paymentProviderConfigured ? (
                        <button
                          type="button"
                          disabled={busyKey === `verify:${p.reference}`}
                          onClick={() => void handleVerifyReference(p.reference)}
                          className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
                        >
                          Verify Status
                        </button>
                      ) : (
                        <span className="text-[#5A6761]">{p.status === 'pending' ? 'Awaiting Verification' : '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* AI Usage History */}
      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
          AI Usage History
        </div>
        {aiUsage.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5A6761]">No AI requests logged yet for this business.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-5 py-3">When</th>
                  <th className="px-5 py-3">Activity</th>
                  <th className="px-5 py-3">Summary</th>
                  <th className="px-5 py-3 text-right">Credits</th>
                  <th className="px-5 py-3 text-right">Tokens</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {aiUsage.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 whitespace-nowrap text-[#4B5852]">{formatRelativeTime(log.created_at)}</td>
                    <td className="px-5 py-3 capitalize font-medium">{(log.activity_type || 'financial_query').replace(/_/g, ' ')}</td>
                    <td className="px-5 py-3 text-[#4B5852] truncate max-w-xs">{log.prompt_summary || '—'}</td>
                    <td className="px-5 py-3 text-right font-mono font-bold tabular-nums">{log.credits_consumed ?? 0}</td>
                    <td className="px-5 py-3 text-right font-mono text-[#5A6761] tabular-nums">{(log.input_tokens || 0) + (log.output_tokens || 0)}</td>
                    <td className="px-5 py-3 capitalize font-semibold">{log.status || 'completed'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
