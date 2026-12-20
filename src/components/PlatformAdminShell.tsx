import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Crown,
  Download,
  FileBarChart2,
  History,
  Home,
  LogOut,
  Menu,
  PlugZap,
  RefreshCw,
  Shield,
  Users,
  X,
  Plus,
} from 'lucide-react';
import type {
  AuditLogRecord,
  Business,
  IntegrationEventRecord,
  IntegrationRecord,
  Profile,
  PublicAppConfig,
} from '../types/domain';
import { downloadCsv, formatDate, formatRelativeTime } from '../lib/format';
import { BrandMark } from './BrandMark';
import { EChartBox } from './EChartBox';

interface PlatformAdminShellProps {
  supabase: SupabaseClient;
  config: PublicAppConfig;
  profile: Profile | null;
  userEmail: string;
  hasBusinessWorkspaces: boolean;
  onOpenBusinessWorkspace: () => void;
  onCreateBusinessWorkspace: () => void;
  onSignOut: () => void;
}

type AdminNav =
  | 'overview'
  | 'businesses'
  | 'subscriptions'
  | 'analytics'
  | 'monitoring'
  | 'integrations'
  | 'users'
  | 'audit';

interface SubscriptionPlanRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  billing_currency: string;
  monthly_price: number | null;
  annual_price: number | null;
  max_users: number | null;
  max_branches: number | null;
  is_active: boolean;
}

interface SubscriptionRow {
  id: string;
  business_id: string;
  plan_id: string | null;
  billing_cycle: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  businesses?: { name: string } | null;
  subscription_plans?: { name: string; code: string } | null;
}

interface PlatformAdminRow {
  user_id: string;
  role: string;
  created_at: string;
}

export const PlatformAdminShell: React.FC<PlatformAdminShellProps> = ({
  supabase,
  config,
  profile,
  userEmail,
  hasBusinessWorkspaces,
  onOpenBusinessWorkspace,
  onCreateBusinessWorkspace,
  onSignOut,
}) => {
  const [activeNav, setActiveNav] = useState<AdminNav>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [healthStatus, setHealthStatus] = useState<'ok' | 'checking' | 'error'>('checking');
  const [searchQuery, setSearchQuery] = useState('');

  // Live database records (zero mock data)
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [platformAdmins, setPlatformAdmins] = useState<PlatformAdminRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<IntegrationEventRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // New subscription plan form
  const [planCode, setPlanCode] = useState('');
  const [planName, setPlanName] = useState('');
  const [planMonthly, setPlanMonthly] = useState('');
  const [planMaxBranches, setPlanMaxBranches] = useState('');
  const [planMaxUsers, setPlanMaxUsers] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setHealthStatus('checking');
    try {
      const [
        bizRes,
        profRes,
        paRes,
        planRes,
        subRes,
        intRes,
        ieRes,
        audRes,
        healthRes,
      ] = await Promise.all([
        supabase.from('businesses').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('platform_admins').select('*'),
        supabase.from('subscription_plans').select('*').order('sort_order'),
        supabase.from('subscriptions').select('*, businesses(name), subscription_plans(name, code)'),
        supabase.from('inventory_integrations').select('*'),
        supabase.from('integration_events').select('*').order('received_at', { ascending: false }).limit(50),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
        fetch('/api/health', { cache: 'no-store' }),
      ]);

      setBusinesses((bizRes.data ?? []) as Business[]);
      setProfiles((profRes.data ?? []) as Profile[]);
      setPlatformAdmins((paRes.data ?? []) as PlatformAdminRow[]);
      setPlans((planRes.data ?? []) as SubscriptionPlanRow[]);
      setSubscriptions((subRes.data ?? []) as SubscriptionRow[]);
      setIntegrations((intRes.data ?? []) as IntegrationRecord[]);
      setIntegrationEvents((ieRes.data ?? []) as IntegrationEventRecord[]);
      setAuditLogs((audRes.data ?? []) as AuditLogRecord[]);
      setHealthStatus(healthRes.ok ? 'ok' : 'error');

      const queryError = [
        bizRes.error?.message,
        profRes.error?.message,
        paRes.error?.message,
        planRes.error?.message,
        subRes.error?.message,
        intRes.error?.message,
        ieRes.error?.message,
        audRes.error?.message,
      ].find((m): m is string => Boolean(m));
      if (queryError) {
        setFeedback({ type: 'error', text: queryError });
      }
    } catch (err) {
      setHealthStatus('error');
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load platform metrics.' });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSubsCount = subscriptions.filter((s) => ['active', 'trialing'].includes(s.status)).length;
  const failedEvents = integrationEvents.filter((e) => e.status === 'failed');

  const industryDistribution = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of businesses) {
      const label = b.industry || 'Unspecified';
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, value }));
  }, [businesses]);

  const signupTrendOption = useMemo<echarts.EChartsOption>(() => {
    const map = new Map<string, number>();
    for (const b of businesses) {
      const day = b.created_at.slice(0, 10);
      map.set(day, (map.get(day) ?? 0) + 1);
    }
    const dates = Array.from(map.keys()).sort();
    const values = dates.map((d) => map.get(d) ?? 0);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 42, right: 16, top: 20, bottom: 28 },
      xAxis: { type: 'category', data: dates, axisLine: { lineStyle: { color: '#DDE4E0' } }, axisLabel: { fontSize: 11, color: '#4B5852' } },
      yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#EEF2F0' } }, axisLabel: { fontSize: 11, color: '#4B5852' } },
      series: [
        {
          name: 'New Businesses',
          type: 'line',
          smooth: true,
          data: values,
          itemStyle: { color: '#0B7A53' },
          lineStyle: { width: 2.5, color: '#0B7A53' },
          areaStyle: { color: 'rgba(11, 122, 83, 0.12)' },
        },
      ],
    };
  }, [businesses]);

  const donutOption = useMemo<echarts.EChartsOption>(() => ({
    tooltip: { trigger: 'item' },
    series: [
      {
        name: 'Industries',
        type: 'pie',
        radius: ['52%', '76%'],
        label: { show: false },
        color: ['#064E3B', '#0B7A53', '#10B981', '#D97706', '#2563EB', '#64748B'],
        data: industryDistribution,
      },
    ],
  }), [industryDistribution]);

  const handleToggleBusinessStatus = async (biz: Business) => {
    setBusy(true);
    setFeedback(null);
    try {
      const nextStatus = biz.status === 'active' ? 'suspended' : 'active';
      const { error } = await supabase
        .from('businesses')
        .update({ status: nextStatus })
        .eq('id', biz.id);
      if (error) throw error;
      setFeedback({ type: 'success', text: `${biz.name} marked as ${nextStatus}.` });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update business status. Ensure RLS migration 0005 is applied.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('subscription_plans').insert({
        code: planCode.trim().toLowerCase(),
        name: planName.trim(),
        monthly_price: planMonthly ? Number(planMonthly) : null,
        max_branches: planMaxBranches ? Number(planMaxBranches) : null,
        max_users: planMaxUsers ? Number(planMaxUsers) : null,
        billing_currency: 'GHS',
        is_active: true,
      });
      if (error) throw error;
      setPlanCode('');
      setPlanName('');
      setPlanMonthly('');
      setPlanMaxBranches('');
      setPlanMaxUsers('');
      setFeedback({ type: 'success', text: 'Subscription plan created.' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create plan.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = () => {
    downloadCsv(
      `bfos-platform-report-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Business', 'Industry', 'Country', 'Currency', 'Status', 'Created'],
      businesses.map((b) => [b.name, b.industry, b.country, b.base_currency, b.status, b.created_at])
    );
  };

  const filteredBusinesses = businesses.filter((b) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      (b.industry || '').toLowerCase().includes(q) ||
      b.country.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{ id: AdminNav; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Super Admin Dashboard', icon: Home },
    { id: 'businesses', label: 'Business Management', icon: Building2 },
    { id: 'subscriptions', label: 'Subscription Management', icon: CreditCard },
    { id: 'analytics', label: 'Platform Analytics', icon: FileBarChart2 },
    { id: 'monitoring', label: 'System Monitoring', icon: Activity },
    { id: 'integrations', label: 'Integrations', icon: PlugZap },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'audit', label: 'Audit Logs', icon: History },
  ];

  const sidebar = (
    <div className="h-full flex flex-col justify-between p-4 bg-[#032219] text-white">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="pb-4 border-b border-white/10 flex items-center justify-between">
          <BrandMark variant="light" subtitle="SamTeck Digital" />
          <button type="button" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-white/70 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Platform Admin navigation" className="mt-4 space-y-1 overflow-y-auto flex-1 pr-1 bfos-scroll-dark">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                  active ? 'bg-[#0B7A53] text-white' : 'text-emerald-100/75 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-4 space-y-3">
        <div className="rounded-xl bg-[#064E3B]/60 border border-emerald-400/20 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
              <Crown className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">Super Admin</div>
              <div className="text-[11px] text-emerald-200/75 truncate">Platform Administrator</div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            {hasBusinessWorkspaces && (
              <button
                type="button"
                onClick={onOpenBusinessWorkspace}
                className="w-full py-1.5 px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-medium text-white text-center cursor-pointer"
              >
                Open Business Workspace
              </button>
            )}
            <button
              type="button"
              onClick={onCreateBusinessWorkspace}
              className="w-full py-1.5 px-2.5 rounded-lg bg-[#0B7A53] hover:bg-[#10A370] text-[11px] font-medium text-white inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Create Business</span>
            </button>
          </div>
        </div>

        <div className="text-[11px] text-emerald-200/65 flex items-center justify-between px-1">
          <span>SamTeck Digital Ltd</span>
          <span>Live DB</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F2F5F3] flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebar}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{sidebar}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#DDE4E0] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button type="button" aria-label="Open menu" onClick={() => setMobileMenuOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-[#DDE4E0]">
              <Menu className="h-5 w-5" />
            </button>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search businesses, industries, countries..."
              className="w-full max-w-md px-3.5 py-2 rounded-lg bg-[#F2F5F3] border border-[#DDE4E0] text-xs focus:outline-none focus:border-[#064E3B]"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#064E3B]">
              <Shield className="h-3 w-3" />
              Super Admin
            </span>
            <button
              type="button"
              onClick={() => void loadData()}
              aria-label="Refresh platform data"
              className="p-2 rounded-lg border border-[#DDE4E0] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 text-[#080B09] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <div className="hidden md:block text-right leading-tight">
              <div className="text-xs font-semibold text-[#080B09]">{profile?.full_name || 'Super Admin'}</div>
              <div className="text-[10px] text-[#5A6761]">{userEmail}</div>
            </div>
            <button type="button" aria-label="Sign out" onClick={onSignOut} className="p-2 rounded-lg border border-[#DDE4E0] hover:bg-[#F2F5F3] text-[#4B5852] cursor-pointer">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#080B09] tracking-tight">
                {navItems.find((n) => n.id === activeNav)?.label}
              </h1>
              <p className="text-sm text-[#4B5852] mt-0.5">
                Live platform administration connected directly to Supabase PostgreSQL. Tenant ledger contents remain isolated.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Report</span>
            </button>
          </div>

          {feedback && (
            <div role={feedback.type === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'}`}>
              {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {(activeNav === 'overview' || activeNav === 'analytics') && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: 'Total Businesses', value: String(businesses.length), sub: `${businesses.filter((b) => b.status === 'active').length} active`, icon: Building2 },
                  { label: 'Total Users', value: String(profiles.length), sub: `${platformAdmins.length} platform admins`, icon: Users },
                  { label: 'Active Subscriptions', value: String(activeSubsCount), sub: `${plans.length} plans configured`, icon: CreditCard },
                  { label: 'Integration Failures', value: String(failedEvents.length), sub: `${integrationEvents.length} total events`, icon: AlertTriangle },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-[#064E3B] text-white flex items-center justify-center shrink-0">
                        <Icon className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[#4B5852]">{kpi.label}</div>
                        <div className="text-2xl font-bold text-[#080B09] tabular-nums">{kpi.value}</div>
                        <div className="text-[11px] text-[#5A6761]">{kpi.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-5 xl:grid-cols-12">
                <div className="xl:col-span-7 bg-white border border-[#DDE4E0] rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-[#080B09] mb-3">Business Registration Trend</h2>
                  {businesses.length > 0 ? (
                    <EChartBox option={signupTrendOption} height={250} />
                  ) : (
                    <div className="h-[250px] flex flex-col items-center justify-center border border-dashed border-[#DDE4E0] rounded-lg bg-[#F8FAF9] text-center px-6">
                      <Building2 className="h-7 w-7 text-[#5A6761]/50 mb-2" />
                      <div className="text-sm font-medium text-[#080B09]">No businesses registered yet</div>
                      <p className="text-xs text-[#5A6761] mt-1">Real registration trends will plot here as customers onboard.</p>
                    </div>
                  )}
                </div>

                <div className="xl:col-span-5 bg-white border border-[#DDE4E0] rounded-xl p-6 flex flex-col">
                  <h2 className="font-display text-base font-bold text-[#080B09] mb-3">Business Distribution</h2>
                  {industryDistribution.length > 0 ? (
                    <>
                      <EChartBox option={donutOption} height={180} />
                      <div className="mt-3 space-y-1.5 text-xs">
                        {industryDistribution.map((item) => (
                          <div key={item.name} className="flex justify-between">
                            <span className="text-[#4B5852]">{item.name}</span>
                            <span className="font-semibold tabular-nums text-[#080B09]">{item.value}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex-1 min-h-[230px] flex items-center justify-center border border-dashed border-[#DDE4E0] rounded-lg bg-[#F8FAF9] text-xs text-[#5A6761]">
                      No industry breakdown available yet.
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-[#080B09] mb-3">Platform Health</h2>
                  <div className="space-y-2.5 text-xs">
                    {[
                      { label: 'Database (Supabase)', ok: config.supabaseConfigured },
                      { label: 'API Services (/api/health)', ok: healthStatus === 'ok' },
                      { label: 'AI Intelligence (Gemini)', ok: config.aiConfigured },
                      { label: 'SamTill Webhook', ok: config.samtillWebhookConfigured },
                      { label: 'Service Role Configured', ok: config.supabaseServiceRoleConfigured },
                    ].map((s) => (
                      <div key={s.label} className="flex items-center justify-between py-1.5 border-b border-[#EEF2F0] last:border-0">
                        <span className="text-[#080B09] font-medium">{s.label}</span>
                        <span className={`font-semibold ${s.ok ? 'text-[#064E3B]' : 'text-amber-700'}`}>
                          {s.ok ? 'Operational' : 'Pending Config'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-[#080B09] mb-3">Recent Platform Activity</h2>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-[#5A6761] py-6">No audit events recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {auditLogs.slice(0, 6).map((log) => (
                        <div key={log.id} className="flex justify-between gap-3 py-1.5 border-b border-[#EEF2F0] last:border-0">
                          <span className="font-mono font-semibold text-[#064E3B]">{log.action}</span>
                          <span className="text-[#5A6761] whitespace-nowrap">{formatRelativeTime(log.created_at)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeNav === 'businesses' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
              {filteredBusinesses.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5A6761]">No business workspaces registered yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                      <tr>
                        <th className="px-5 py-3">Business</th>
                        <th className="px-5 py-3">Industry</th>
                        <th className="px-5 py-3">Country / Currency</th>
                        <th className="px-5 py-3">Created</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F0]">
                      {filteredBusinesses.map((b) => (
                        <tr key={b.id}>
                          <td className="px-5 py-3 font-semibold text-[#080B09]">{b.name}</td>
                          <td className="px-5 py-3 text-[#4B5852]">{b.industry}</td>
                          <td className="px-5 py-3 text-[#4B5852]">{b.country} · {b.base_currency}</td>
                          <td className="px-5 py-3 text-[#4B5852]">{formatDate(b.created_at)}</td>
                          <td className="px-5 py-3 capitalize font-semibold">
                            <span className={b.status === 'active' ? 'text-[#064E3B]' : 'text-red-700'}>{b.status}</span>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleBusinessStatus(b)}
                              className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
                            >
                              {b.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeNav === 'subscriptions' && (
            <div className="space-y-6">
              <form onSubmit={handleCreatePlan} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-[#080B09]">Configure Subscription Plan</h2>
                <div className="grid sm:grid-cols-5 gap-3">
                  <input required value={planCode} onChange={(e) => setPlanCode(e.target.value)} placeholder="Code (e.g. starter)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm font-mono" />
                  <input required value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Plan Name" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
                  <input type="number" step="0.01" min="0" value={planMonthly} onChange={(e) => setPlanMonthly(e.target.value)} placeholder="Monthly GHS" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
                  <input type="number" min="1" value={planMaxBranches} onChange={(e) => setPlanMaxBranches(e.target.value)} placeholder="Max Branches" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
                  <input type="number" min="1" value={planMaxUsers} onChange={(e) => setPlanMaxUsers(e.target.value)} placeholder="Max Users" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
                </div>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer">
                  Add Plan
                </button>
              </form>

              <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
                  Configured Plans ({plans.length}) · Active Subscriptions ({subscriptions.length})
                </div>
                {plans.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#5A6761]">No subscription plans configured yet. Prices are never hardcoded.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                      <tr>
                        <th className="px-5 py-3">Plan</th>
                        <th className="px-5 py-3">Code</th>
                        <th className="px-5 py-3">Monthly Price</th>
                        <th className="px-5 py-3">Limits</th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F0]">
                      {plans.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-3 font-semibold text-[#080B09]">{p.name}</td>
                          <td className="px-5 py-3 font-mono">{p.code}</td>
                          <td className="px-5 py-3 tabular-nums">{p.monthly_price !== null ? `${p.billing_currency} ${Number(p.monthly_price).toFixed(2)}` : 'Custom'}</td>
                          <td className="px-5 py-3 text-[#4B5852]">{p.max_branches ?? '∞'} branches · {p.max_users ?? '∞'} users</td>
                          <td className="px-5 py-3 font-semibold text-[#064E3B]">{p.is_active ? 'Active' : 'Inactive'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeNav === 'monitoring' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-[#EEF2F0]"><span>Express API Health</span><span className="font-semibold text-[#064E3B]">{healthStatus === 'ok' ? 'Healthy' : healthStatus}</span></div>
              <div className="flex justify-between py-2 border-b border-[#EEF2F0]"><span>Supabase Project Connection</span><span className="font-semibold text-[#064E3B]">{config.supabaseConfigured ? 'Connected' : 'Missing'}</span></div>
              <div className="flex justify-between py-2 border-b border-[#EEF2F0]"><span>Service Role Key (Server)</span><span className="font-semibold">{config.supabaseServiceRoleConfigured ? 'Configured' : 'Missing'}</span></div>
              <div className="flex justify-between py-2 border-b border-[#EEF2F0]"><span>Gemini AI Key (Server)</span><span className="font-semibold">{config.aiConfigured ? 'Configured' : 'Missing'}</span></div>
              <div className="flex justify-between py-2"><span>SamTill POS Webhook Secret</span><span className="font-semibold">{config.samtillWebhookConfigured ? 'Configured' : 'Not Connected'}</span></div>
            </div>
          )}

          {activeNav === 'integrations' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
                Integrations ({integrations.length}) &amp; Events ({integrationEvents.length})
              </div>
              {integrationEvents.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5A6761]">No integration events received yet.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                    <tr><th className="px-5 py-3">Event</th><th className="px-5 py-3">Ref</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Received</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F0]">
                    {integrationEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-5 py-3 font-mono">{ev.event_type}</td>
                        <td className="px-5 py-3 font-mono">{ev.source_reference || '—'}</td>
                        <td className="px-5 py-3 capitalize font-semibold">{ev.status}</td>
                        <td className="px-5 py-3 text-[#4B5852]">{formatRelativeTime(ev.received_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeNav === 'users' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Platform Role</th></tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {profiles.map((p) => {
                    const pa = platformAdmins.find((a) => a.user_id === p.id);
                    return (
                      <tr key={p.id}>
                        <td className="px-5 py-3 font-semibold text-[#080B09]">{p.full_name || '—'}</td>
                        <td className="px-5 py-3 text-[#4B5852]">{p.email}</td>
                        <td className="px-5 py-3 capitalize font-medium text-[#064E3B]">{pa ? pa.role.replace('_', ' ') : 'Tenant User'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeNav === 'audit' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
              {auditLogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5A6761]">No audit events recorded yet.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                    <tr><th className="px-5 py-3">When</th><th className="px-5 py-3">Action</th><th className="px-5 py-3">Entity</th><th className="px-5 py-3">Details</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F0]">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-5 py-3 text-[#4B5852] whitespace-nowrap">{formatRelativeTime(log.created_at)}</td>
                        <td className="px-5 py-3 font-mono font-semibold text-[#064E3B]">{log.action}</td>
                        <td className="px-5 py-3 text-[#4B5852]">{log.entity_type}</td>
                        <td className="px-5 py-3 font-mono text-[11px] text-[#4B5852] truncate max-w-md">{JSON.stringify(log.details)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
