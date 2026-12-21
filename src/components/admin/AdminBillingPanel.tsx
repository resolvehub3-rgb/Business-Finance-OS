import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Business } from '../../types/domain';
import type {
  AiActivityPricingRow,
  BillingSettings,
  BusinessSubscription,
  PaymentTransaction,
  SubscriptionPlan,
} from '../../types/subscription';
import { getStatusLabel } from '../../lib/entitlements';
import { formatDate, formatRelativeTime } from '../../lib/format';

interface AdminBillingPanelProps {
  supabase: SupabaseClient;
  businesses: Business[];
  onRefreshParent: () => Promise<void>;
}

type AdminTab = 'plans' | 'subscriptions' | 'payments' | 'ai_pricing' | 'settings';

export const AdminBillingPanel: React.FC<AdminBillingPanelProps> = ({
  supabase,
  businesses,
  onRefreshParent,
}) => {
  const [tab, setTab] = useState<AdminTab>('plans');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<BusinessSubscription[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [activityPricing, setActivityPricing] = useState<AiActivityPricingRow[]>([]);
  const [settings, setSettings] = useState<BillingSettings | null>(null);
  const [creditAccounts, setCreditAccounts] = useState<
    Array<{ business_id: string; allowance_credits: number; purchased_credits: number; used_credits: number; cycle_end: string }>
  >([]);

  // Filters
  const [subFilterStatus, setSubFilterStatus] = useState('all');
  const [payFilterStatus, setPayFilterStatus] = useState('all');
  const [paySearch, setPaySearch] = useState('');

  // Plan editor
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pMonthly, setPMonthly] = useState('');
  const [pAnnual, setPAnnual] = useState('');
  const [pBranches, setPBranches] = useState('');
  const [pUsers, setPUsers] = useState('');
  const [pTxLimit, setPTxLimit] = useState('');
  const [pAiCredits, setPAiCredits] = useState('');
  const [pStorageMb, setPStorageMb] = useState('');
  const [pCustomPrice, setPCustomPrice] = useState(false);

  // Manual payment verification modal state
  const [manualVerifyTx, setManualVerifyTx] = useState<PaymentTransaction | null>(null);
  const [evidenceNote, setEvidenceNote] = useState('');

  // Assign/Enterprise override state
  const [overrideBizId, setOverrideBizId] = useState('');
  const [ovrMaxBranches, setOvrMaxBranches] = useState('');
  const [ovrMaxUsers, setOvrMaxUsers] = useState('');
  const [ovrAiCredits, setOvrAiCredits] = useState('');
  const [ovrCustomMonthly, setOvrCustomMonthly] = useState('');
  const [ovrNotes, setOvrNotes] = useState('');

  // Lifecycle settings state
  const [graceDays, setGraceDays] = useState('7');
  const [refundOnFailure, setRefundOnFailure] = useState(true);
  const [topupsEnabled, setTopupsEnabled] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [plRes, subRes, payRes, aiRes, setRes, caRes] = await Promise.all([
        supabase.from('subscription_plans').select('*').order('sort_order'),
        supabase.from('subscriptions').select('*, businesses(name), subscription_plans(name, code)').order('updated_at', { ascending: false }),
        supabase.from('payment_transactions').select('*, businesses(name), subscription_plans(name, code)').order('created_at', { ascending: false }).limit(100),
        supabase.from('ai_activity_pricing').select('*').order('credits_cost'),
        supabase.from('subscription_billing_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('ai_credit_accounts').select('business_id, allowance_credits, purchased_credits, used_credits, cycle_end'),
      ]);

      setPlans((plRes.data ?? []) as SubscriptionPlan[]);
      setSubscriptions((subRes.data ?? []) as BusinessSubscription[]);
      setPayments((payRes.data ?? []) as PaymentTransaction[]);
      setActivityPricing((aiRes.data ?? []) as AiActivityPricingRow[]);
      const cfg = (setRes.data ?? null) as BillingSettings | null;
      setSettings(cfg);
      if (cfg) {
        setGraceDays(String(cfg.default_grace_period_days));
        setRefundOnFailure(Boolean(cfg.refund_on_ai_failure));
        setTopupsEnabled(Boolean(cfg.credit_topups_enabled));
      }
      setCreditAccounts((caRes.data ?? []) as typeof creditAccounts);

      const errMsg = [plRes.error?.message, subRes.error?.message, payRes.error?.message].find(Boolean);
      if (errMsg) {
        setFeedback({ type: 'error', text: errMsg });
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const callAdminApi = async <T,>(url: string, body: Record<string, unknown>): Promise<T> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Session expired.');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as T & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Admin operation failed.');
    return json;
  };

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPCode('');
    setPName('');
    setPMonthly('');
    setPAnnual('');
    setPBranches('');
    setPUsers('');
    setPTxLimit('');
    setPAiCredits('');
    setPStorageMb('');
    setPCustomPrice(false);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const payload = {
        code: pCode.trim().toLowerCase(),
        name: pName.trim(),
        billing_currency: 'GHS',
        monthly_price: pCustomPrice || !pMonthly ? null : Number(pMonthly),
        annual_price: pCustomPrice || !pAnnual ? null : Number(pAnnual),
        max_branches: pBranches ? Number(pBranches) : null,
        max_users: pUsers ? Number(pUsers) : null,
        max_transactions_monthly: pTxLimit ? Number(pTxLimit) : null,
        monthly_ai_credits: pAiCredits ? Number(pAiCredits) : null,
        max_ai_requests_monthly: pAiCredits ? Number(pAiCredits) : null,
        storage_limit_mb: pStorageMb ? Number(pStorageMb) : null,
        is_custom_price: pCustomPrice,
      };
      if (editingPlanId) {
        const { error } = await supabase.from('subscription_plans').update(payload).eq('id', editingPlanId);
        if (error) throw error;
        setFeedback({ type: 'success', text: `Plan "${pName}" updated.` });
      } else {
        const { error } = await supabase.from('subscription_plans').insert({ ...payload, is_active: true });
        if (error) throw error;
        setFeedback({ type: 'success', text: `Plan "${pName}" created.` });
      }
      resetPlanForm();
      await loadAll();
      await onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save plan.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePlanActive = async (plan: SubscriptionPlan) => {
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('subscription_plans').update({ is_active: !plan.is_active }).eq('id', plan.id);
      if (error) throw error;
      setFeedback({ type: 'success', text: `${plan.name} ${plan.is_active ? 'deactivated' : 'activated'}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to toggle plan.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateActivityCost = async (code: string, credits: number) => {
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('ai_activity_pricing').update({ credits_cost: credits }).eq('activity_code', code);
      if (error) throw error;
      setFeedback({ type: 'success', text: `Updated credit cost for ${code}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update activity cost.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualVerifyTx) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await callAdminApi<{ receipt_number?: string }>('/api/admin/payments/verify-manual', {
        paymentId: manualVerifyTx.id,
        evidenceNote: evidenceNote.trim(),
      });
      setManualVerifyTx(null);
      setEvidenceNote('');
      setFeedback({ type: 'success', text: `Payment verified with audit record. Receipt: ${res.receipt_number || 'issued'}.` });
      await loadAll();
      await onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Manual verification failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubAction = async (
    businessId: string,
    action: 'suspend' | 'reactivate' | 'extend_days' | 'assign_plan',
    extra?: { days?: number; planId?: string; reason?: string }
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      await callAdminApi('/api/admin/subscriptions/action', {
        businessId,
        action,
        reason: extra?.reason || `Super Admin action: ${action}`,
        days: extra?.days,
        planId: extra?.planId,
      });
      setFeedback({ type: 'success', text: `Subscription action "${action}" applied and audited.` });
      await loadAll();
      await onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Subscription action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEnterpriseOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideBizId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await callAdminApi('/api/admin/subscriptions/action', {
        businessId: overrideBizId,
        action: 'save_enterprise_override',
        reason: ovrNotes.trim() || 'Enterprise custom entitlement update',
        override: {
          max_branches: ovrMaxBranches ? Number(ovrMaxBranches) : null,
          max_users: ovrMaxUsers ? Number(ovrMaxUsers) : null,
          monthly_ai_credits: ovrAiCredits ? Number(ovrAiCredits) : null,
          custom_monthly_price: ovrCustomMonthly ? Number(ovrCustomMonthly) : null,
          billing_arrangement_notes: ovrNotes.trim() || null,
        },
      });
      setFeedback({ type: 'success', text: 'Enterprise custom entitlements saved and audited.' });
      setOvrNotes('');
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save override.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase
        .from('subscription_billing_settings')
        .update({
          default_grace_period_days: Number(graceDays) || 7,
          refund_on_ai_failure: refundOnFailure,
          credit_topups_enabled: topupsEnabled,
        })
        .eq('id', 1);
      if (error) throw error;
      setFeedback({ type: 'success', text: 'Global billing & grace period settings updated.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update settings.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRunLifecycle = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await callAdminApi<{
        reminders_sent?: number;
        entered_grace_period?: number;
        suspended?: number;
        ai_cycles_checked?: number;
      }>('/api/admin/lifecycle/run', {});
      setFeedback({
        type: 'success',
        text: `Lifecycle run complete: ${res.reminders_sent ?? 0} reminders, ${res.entered_grace_period ?? 0} entered grace period, ${res.suspended ?? 0} suspended, ${res.ai_cycles_checked ?? 0} AI cycles checked.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Lifecycle run failed.' });
    } finally {
      setBusy(false);
    }
  };

  const filteredSubs = subscriptions.filter((s) => subFilterStatus === 'all' || s.status === subFilterStatus);
  const filteredPayments = payments.filter((p) => {
    if (payFilterStatus !== 'all' && p.status !== payFilterStatus) return false;
    const q = paySearch.trim().toLowerCase();
    if (!q) return true;
    return p.reference.toLowerCase().includes(q) || (p.businesses?.name || '').toLowerCase().includes(q);
  });

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'plans', label: 'Plans & Limits', icon: Plus },
    { id: 'subscriptions', label: 'Subscriptions', icon: ShieldCheck },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'ai_pricing', label: 'AI Credits & Rates', icon: Sparkles },
    { id: 'settings', label: 'Lifecycle & Settings', icon: Settings2 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-white border border-[#DDE4E0] p-1 rounded-xl">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === t.id ? 'bg-[#064E3B] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
          }`}
        >
          {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-5">
          <form onSubmit={handleSavePlan} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#080B09]">
                {editingPlanId ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
              </h2>
              {editingPlanId && (
                <button type="button" onClick={resetPlanForm} className="text-xs font-medium text-[#4B5852] hover:underline cursor-pointer">
                  Cancel Edit
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <input required value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="Code (e.g. starter)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs font-mono" />
              <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Plan Name" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs" />
              <input disabled={pCustomPrice} type="number" step="0.01" min="0" value={pMonthly} onChange={(e) => setPMonthly(e.target.value)} placeholder="Monthly GHS" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input disabled={pCustomPrice} type="number" step="0.01" min="0" value={pAnnual} onChange={(e) => setPAnnual(e.target.value)} placeholder="Annual GHS" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <label className="flex items-center gap-2 text-xs text-[#080B09] px-2">
                <input type="checkbox" checked={pCustomPrice} onChange={(e) => setPCustomPrice(e.target.checked)} className="accent-[#064E3B]" />
                <span>Custom quote</span>
              </label>
              <input type="number" min="1" value={pBranches} onChange={(e) => setPBranches(e.target.value)} placeholder="Max Branches" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="1" value={pUsers} onChange={(e) => setPUsers(e.target.value)} placeholder="Max Users" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="1" value={pTxLimit} onChange={(e) => setPTxLimit(e.target.value)} placeholder="Tx / Month" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="0" value={pAiCredits} onChange={(e) => setPAiCredits(e.target.value)} placeholder="AI Credits / Mo" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="1" value={pStorageMb} onChange={(e) => setPStorageMb(e.target.value)} placeholder="Storage MB" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer">
              {editingPlanId ? 'Update Plan' : 'Add Plan'}
            </button>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Monthly / Annual</th>
                  <th className="px-4 py-3">Branches / Users</th>
                  <th className="px-4 py-3">Tx/mo · AI Credits</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {plans.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-[#080B09]">{p.name} <span className="font-mono text-[11px] text-[#5A6761]">({p.code})</span></td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {p.is_custom_price ? 'Custom Quote' : `${p.billing_currency} ${p.monthly_price ?? '—'} / ${p.annual_price ?? '—'}`}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{p.max_branches ?? 'Custom'} / {p.max_users ?? 'Custom'}</td>
                    <td className="px-4 py-3 tabular-nums">{p.max_transactions_monthly?.toLocaleString() ?? 'Custom'} · {p.monthly_ai_credits?.toLocaleString() ?? 'Custom'}</td>
                    <td className="px-4 py-3 font-semibold">{p.is_active ? <span className="text-[#064E3B]">Active</span> : <span className="text-[#5A6761]">Inactive</span>}</td>
                    <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlanId(p.id);
                          setPCode(p.code);
                          setPName(p.name);
                          setPMonthly(p.monthly_price !== null ? String(p.monthly_price) : '');
                          setPAnnual(p.annual_price !== null ? String(p.annual_price) : '');
                          setPBranches(p.max_branches !== null ? String(p.max_branches) : '');
                          setPUsers(p.max_users !== null ? String(p.max_users) : '');
                          setPTxLimit(p.max_transactions_monthly !== null ? String(p.max_transactions_monthly) : '');
                          setPAiCredits(p.monthly_ai_credits !== null ? String(p.monthly_ai_credits) : '');
                          setPStorageMb(p.storage_limit_mb !== null ? String(p.storage_limit_mb) : '');
                          setPCustomPrice(Boolean(p.is_custom_price));
                        }}
                        className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button type="button" onClick={() => void handleTogglePlanActive(p)} className="text-[#4B5852] font-semibold hover:underline cursor-pointer">
                        {p.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'subscriptions' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={subFilterStatus}
              onChange={(e) => setSubFilterStatus(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              {['active', 'trialing', 'renewal_due', 'past_due', 'grace_period', 'suspended', 'expired', 'cancelled'].map((st) => (
                <option key={st} value={st}>{getStatusLabel(st as BusinessSubscription['status'])}</option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-x-auto">
            {filteredSubs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6761]">No business subscriptions found for this filter.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Plan / Cycle</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Period End</th>
                    <th className="px-4 py-3">AI Credits Used</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {filteredSubs.map((s) => {
                    const ca = creditAccounts.find((c) => c.business_id === s.business_id);
                    return (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-semibold text-[#080B09]">{s.businesses?.name || s.business_id}</td>
                        <td className="px-4 py-3 capitalize">{s.subscription_plans?.name || '—'} · {s.billing_cycle}</td>
                        <td className="px-4 py-3 font-semibold">{getStatusLabel(s.status)}</td>
                        <td className="px-4 py-3 text-[#4B5852]">{s.current_period_end ? formatDate(s.current_period_end) : '—'}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">{ca ? `${ca.used_credits}/${ca.allowance_credits + ca.purchased_credits}` : '—'}</td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button type="button" disabled={busy} onClick={() => void handleSubAction(s.business_id, 'extend_days', { days: 30 })} className="text-[#064E3B] font-semibold hover:underline cursor-pointer">
                            +30d
                          </button>
                          {s.status === 'suspended' ? (
                            <button type="button" disabled={busy} onClick={() => void handleSubAction(s.business_id, 'reactivate')} className="text-[#064E3B] font-semibold hover:underline cursor-pointer">
                              Reactivate
                            </button>
                          ) : (
                            <button type="button" disabled={busy} onClick={() => void handleSubAction(s.business_id, 'suspend')} className="text-red-700 font-semibold hover:underline cursor-pointer">
                              Suspend
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Enterprise Custom Entitlements Editor */}
          <form onSubmit={handleSaveEnterpriseOverride} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#080B09]">Configure Enterprise Custom Entitlements</h3>
            <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <select required value={overrideBizId} onChange={(e) => setOverrideBizId(e.target.value)} className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs bg-white">
                <option value="">Select business...</option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input type="number" min="1" value={ovrMaxBranches} onChange={(e) => setOvrMaxBranches(e.target.value)} placeholder="Max Branches" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="1" value={ovrMaxUsers} onChange={(e) => setOvrMaxUsers(e.target.value)} placeholder="Max Users" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="0" value={ovrAiCredits} onChange={(e) => setOvrAiCredits(e.target.value)} placeholder="Monthly AI Credits" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
              <input type="number" min="0" step="0.01" value={ovrCustomMonthly} onChange={(e) => setOvrCustomMonthly(e.target.value)} placeholder="Custom GHS/mo" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums" />
            </div>
            <input value={ovrNotes} onChange={(e) => setOvrNotes(e.target.value)} placeholder="Contract / billing arrangement notes (audit logged)" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs" />
            <button type="submit" disabled={busy || !overrideBizId} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer">
              Save Enterprise Entitlements
            </button>
          </form>
        </div>
      )}

      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input value={paySearch} onChange={(e) => setPaySearch(e.target.value)} placeholder="Search reference or business..." className="px-3.5 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs flex-1 min-w-[200px]" />
            <select value={payFilterStatus} onChange={(e) => setPayFilterStatus(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs">
              <option value="all">All Payments</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="suspicious">Suspicious</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          {manualVerifyTx && (
            <form onSubmit={handleManualVerify} className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-3">
              <div className="text-xs font-bold text-amber-900">
                Controlled Manual Verification — {manualVerifyTx.reference} ({manualVerifyTx.currency} {Number(manualVerifyTx.amount).toFixed(2)})
              </div>
              <p className="text-[11px] text-amber-900">
                Manual verification is recorded permanently in the immutable audit trail. Enter bank transfer / MoMo transaction proof details below.
              </p>
              <input required minLength={6} value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} placeholder="e.g. Verified MTN MoMo ref 88421094 on SamTeck statement" className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white text-xs" />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer">
                  Confirm &amp; Activate
                </button>
                <button type="button" onClick={() => { setManualVerifyTx(null); setEvidenceNote(''); }} className="px-4 py-2 rounded-lg border border-amber-400 text-xs font-semibold cursor-pointer">
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-x-auto">
            {filteredPayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6761]">No payment records yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status / Source</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 whitespace-nowrap text-[#4B5852]">{formatRelativeTime(p.created_at)}</td>
                      <td className="px-4 py-3 font-semibold">{p.businesses?.name || p.business_id}</td>
                      <td className="px-4 py-3 font-mono">{p.reference}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.currency} {Number(p.amount).toFixed(2)}</td>
                      <td className="px-4 py-3 capitalize font-semibold">{p.status}{p.verification_source ? ` · ${p.verification_source}` : ''}</td>
                      <td className="px-4 py-3 text-right">
                        {p.status === 'pending' && (
                          <button type="button" onClick={() => setManualVerifyTx(p)} className="text-[#064E3B] font-semibold hover:underline cursor-pointer">
                            Verify w/ Evidence
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'ai_pricing' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
            Configurable AI Activity Credit Charges
          </div>
          <div className="divide-y divide-[#EEF2F0]">
            {activityPricing.map((row) => (
              <div key={row.activity_code} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-[#080B09]">{row.display_name}</div>
                  <div className="text-[#5A6761]">{row.description}</div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    defaultValue={row.credits_cost}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0 && v !== row.credits_cost) {
                        void handleUpdateActivityCost(row.activity_code, v);
                      }
                    }}
                    className="w-20 px-2.5 py-1.5 rounded-lg border border-[#DDE4E0] font-mono text-right tabular-nums"
                  />
                  <span className="text-[#5A6761]">credits</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <form onSubmit={handleSaveSettings} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4 text-xs">
            <h3 className="font-display text-base font-bold text-[#080B09]">Lifecycle &amp; Grace Period Policy</h3>
            <div>
              <label className="block font-semibold text-[#080B09] mb-1">Default Grace Period (Days)</label>
              <input type="number" min="0" max="60" value={graceDays} onChange={(e) => setGraceDays(e.target.value)} className="w-32 px-3 py-2 rounded-lg border border-[#DDE4E0] tabular-nums" />
            </div>
            <div className="text-[#4B5852]">
              Reminder schedule: <strong>{(settings?.reminder_days_before ?? [7, 3, 0]).join(', ')} days</strong> before renewal due date.
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={refundOnFailure} onChange={(e) => setRefundOnFailure(e.target.checked)} className="accent-[#064E3B]" />
              <span>Refund reserved AI credits when provider execution fails</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={topupsEnabled} onChange={(e) => setTopupsEnabled(e.target.checked)} className="accent-[#064E3B]" />
              <span>Allow optional AI credit package purchases</span>
            </label>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white font-semibold cursor-pointer">
              Save Policy
            </button>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#080B09]">Run Subscription Lifecycle Engine</h3>
            <p className="text-xs text-[#4B5852] leading-relaxed">
              Idempotently checks renewal reminders (7, 3, 0 days), starts grace periods for overdue plans, suspends expired accounts into read-only mode (preserving all historical records), and resets monthly AI allowances including active annual subscriptions.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunLifecycle()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Lifecycle Check Now</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
