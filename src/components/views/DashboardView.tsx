import React, { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  ArrowRight,
  Building2,
  CircleDollarSign,
  Download,
  Landmark,
  Receipt,
  TrendingUp,
  Wallet,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import type {
  Branch,
  Business,
  FinancialAccount,
  InvoiceRecord,
  JournalEntryRecord,
  JournalLineRecord,
  NotificationRecord,
  SupplierBillRecord,
} from '../../types/domain';
import { downloadCsv, formatMoney, formatRelativeTime } from '../../lib/format';
import { EChartBox } from '../EChartBox';

interface DashboardViewProps {
  business: Business;
  branches: Branch[];
  selectedBranchId: string | 'all';
  journalEntries: JournalEntryRecord[];
  journalLines: JournalLineRecord[];
  financialAccounts: FinancialAccount[];
  invoices: InvoiceRecord[];
  supplierBills: SupplierBillRecord[];
  notifications: NotificationRecord[];
  userName: string;
  onNavigate: (view: string) => void;
  onAskAi: (question: string) => void;
}

type PeriodKey = '7d' | '1m' | '3m' | '6m' | '1y' | 'all';

export const DashboardView: React.FC<DashboardViewProps> = ({
  business,
  branches,
  selectedBranchId,
  journalEntries,
  journalLines,
  financialAccounts,
  invoices,
  supplierBills,
  notifications,
  userName,
  onNavigate,
  onAskAi,
}) => {
  const [period, setPeriod] = useState<PeriodKey>('1m');
  const currency = business.base_currency;

  const { startDate } = useMemo(() => {
    const now = new Date();
    if (period === 'all') return { startDate: '' };
    const d = new Date(now);
    if (period === '7d') d.setDate(d.getDate() - 7);
    if (period === '1m') d.setMonth(d.getMonth() - 1);
    if (period === '3m') d.setMonth(d.getMonth() - 3);
    if (period === '6m') d.setMonth(d.getMonth() - 6);
    if (period === '1y') d.setFullYear(d.getFullYear() - 1);
    return { startDate: d.toISOString().slice(0, 10) };
  }, [period]);

  const metrics = useMemo(() => {
    const postedEntries = journalEntries.filter((e) => {
      if (e.status !== 'posted') return false;
      if (selectedBranchId !== 'all' && e.branch_id !== selectedBranchId) return false;
      if (selectedBranchId === 'all' && e.is_inter_branch_elimination) return false;
      if (startDate && e.entry_date < startDate) return false;
      return true;
    });

    const entryMap = new Map(postedEntries.map((e) => [e.id, e]));
    let revenue = 0;
    let cogs = 0;
    let expenses = 0;
    let cashBalance = 0;
    const trendMap = new Map<string, { revenue: number; expenses: number }>();
    const expenseCatMap = new Map<string, number>();
    const branchPerfMap = new Map<string, number>();

    for (const line of journalLines) {
      const entry = entryMap.get(line.journal_entry_id);
      if (!entry) continue;
      const acct = line.chart_of_accounts;
      if (!acct) continue;

      const debit = Number(line.debit ?? 0);
      const credit = Number(line.credit ?? 0);
      const bucket = trendMap.get(entry.entry_date) ?? { revenue: 0, expenses: 0 };

      if (acct.account_type === 'revenue') {
        const val = credit - debit;
        revenue += val;
        bucket.revenue += val;
        branchPerfMap.set(entry.branch_id, (branchPerfMap.get(entry.branch_id) ?? 0) + val);
      } else if (acct.account_type === 'cogs') {
        const val = debit - credit;
        cogs += val;
        bucket.expenses += val;
      } else if (acct.account_type === 'expense') {
        const val = debit - credit;
        expenses += val;
        bucket.expenses += val;
        expenseCatMap.set(acct.name, (expenseCatMap.get(acct.name) ?? 0) + val);
      }
      trendMap.set(entry.entry_date, bucket);
    }

    // Cash balance is cumulative across all posted entries (Balance Sheet account)
    const allCashEntries = new Set(
      journalEntries
        .filter((e) => e.status === 'posted' && (selectedBranchId === 'all' || e.branch_id === selectedBranchId))
        .map((e) => e.id)
    );
    for (const line of journalLines) {
      if (!allCashEntries.has(line.journal_entry_id)) continue;
      const acct = line.chart_of_accounts;
      if (acct && acct.account_type === 'asset' && ['1000', '1010', '1020', '1030'].includes(acct.code)) {
        cashBalance += Number(line.debit ?? 0) - Number(line.credit ?? 0);
      }
    }

    const totalExpenses = cogs + expenses;
    const netProfit = revenue - totalExpenses;

    const todayIso = new Date().toISOString().slice(0, 10);
    const scopedInvoices = invoices.filter((i) => selectedBranchId === 'all' || i.branch_id === selectedBranchId);
    const outstandingAr = scopedInvoices
      .filter((i) => ['issued', 'partially_paid'].includes(i.status))
      .reduce((s, i) => s + Number(i.balance_due ?? 0), 0);
    const overdueCount = scopedInvoices.filter(
      (i) => ['issued', 'partially_paid'].includes(i.status) && i.due_date < todayIso && Number(i.balance_due) > 0
    ).length;

    const scopedBills = supplierBills.filter((b) => selectedBranchId === 'all' || b.branch_id === selectedBranchId);
    const outstandingAp = scopedBills
      .filter((b) => ['approved', 'partially_paid'].includes(b.status))
      .reduce((s, b) => s + Number(b.balance_due ?? 0), 0);

    const trendDates = Array.from(trendMap.keys()).sort();
    const trendRevenue = trendDates.map((d) => Number((trendMap.get(d)?.revenue ?? 0).toFixed(2)));
    const trendExpenses = trendDates.map((d) => Number((trendMap.get(d)?.expenses ?? 0).toFixed(2)));

    const expenseCategories = Array.from(expenseCatMap.entries())
      .filter(([, val]) => val > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }));

    const branchPerf = branches
      .filter((b) => selectedBranchId === 'all' || b.id === selectedBranchId)
      .map((b) => ({
        id: b.id,
        name: b.name,
        revenue: Number((branchPerfMap.get(b.id) ?? 0).toFixed(2)),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      postedCount: postedEntries.length,
      revenue,
      totalExpenses,
      netProfit,
      cashBalance,
      outstandingAr,
      overdueCount,
      outstandingAp,
      trendDates,
      trendRevenue,
      trendExpenses,
      expenseCategories,
      branchPerf,
    };
  }, [journalEntries, journalLines, invoices, supplierBills, branches, selectedBranchId, startDate]);

  const trendOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { data: ['Revenue', 'Expenses'], top: 0, right: 0 },
      grid: { left: 56, right: 16, top: 38, bottom: 28 },
      xAxis: {
        type: 'category',
        data: metrics.trendDates,
        axisLine: { lineStyle: { color: '#DDE4E0' } },
        axisLabel: { color: '#4B5852', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#EEF2F0' } },
        axisLabel: { color: '#4B5852', fontSize: 11 },
      },
      series: [
        {
          name: 'Revenue',
          type: 'line',
          smooth: true,
          data: metrics.trendRevenue,
          itemStyle: { color: '#0B7A53' },
          lineStyle: { width: 2.5, color: '#0B7A53' },
          areaStyle: { color: 'rgba(11, 122, 83, 0.12)' },
        },
        {
          name: 'Expenses',
          type: 'line',
          smooth: true,
          data: metrics.trendExpenses,
          itemStyle: { color: '#080B09' },
          lineStyle: { width: 2, color: '#080B09' },
        },
      ],
    }),
    [metrics.trendDates, metrics.trendRevenue, metrics.trendExpenses]
  );

  const donutOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: 'item' },
      series: [
        {
          name: 'Expenses',
          type: 'pie',
          radius: ['52%', '76%'],
          avoidLabelOverlap: true,
          label: { show: false },
          color: ['#064E3B', '#0B7A53', '#10B981', '#D97706', '#2563EB', '#64748B'],
          data: metrics.expenseCategories,
        },
      ],
    }),
    [metrics.expenseCategories]
  );

  const handleExportSummary = () => {
    downloadCsv(
      `bfos-dashboard-${business.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
      ['Metric', 'Currency', 'Value'],
      [
        ['Total Revenue', currency, metrics.revenue.toFixed(2)],
        ['Total Expenses', currency, metrics.totalExpenses.toFixed(2)],
        ['Net Profit', currency, metrics.netProfit.toFixed(2)],
        ['Cash & Bank Balance', currency, metrics.cashBalance.toFixed(2)],
        ['Accounts Receivable', currency, metrics.outstandingAr.toFixed(2)],
        ['Accounts Payable', currency, metrics.outstandingAp.toFixed(2)],
      ]
    );
  };

  const maxBranchRev = Math.max(1, ...metrics.branchPerf.map((b) => b.revenue));

  const setupIncomplete = financialAccounts.length === 0 || metrics.postedCount === 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09] tracking-tight">
            Financial Overview
          </h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Welcome, {userName}. Authoritative figures from posted PostgreSQL ledger entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-[#DDE4E0]">
            {(['7d', '1m', '3m', '6m', '1y', 'all'] as PeriodKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md uppercase transition-colors cursor-pointer ${
                  period === key ? 'bg-[#0B7A53] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
                }`}
              >
                {key === 'all' ? 'All' : key}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Total Revenue',
            value: formatMoney(metrics.revenue, currency),
            sub: `${metrics.postedCount} posted entries`,
            icon: TrendingUp,
            iconBg: 'bg-[#064E3B]',
          },
          {
            label: 'Total Expenses',
            value: formatMoney(metrics.totalExpenses, currency),
            sub: 'Operating & COGS',
            icon: Wallet,
            iconBg: 'bg-[#080B09]',
          },
          {
            label: 'Net Profit',
            value: formatMoney(metrics.netProfit, currency),
            sub: metrics.netProfit >= 0 ? 'Positive net position' : 'Net deficit in period',
            icon: CircleDollarSign,
            iconBg: 'bg-[#0B7A53]',
          },
          {
            label: 'Cash Balance',
            value: formatMoney(metrics.cashBalance, currency),
            sub: `${financialAccounts.length} cash/bank/MoMo accounts`,
            icon: Landmark,
            iconBg: 'bg-[#064E3B]',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex items-center gap-4"
            >
              <div className={`h-12 w-12 rounded-xl ${kpi.iconBg} text-white flex items-center justify-center shrink-0`}>
                <Icon className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#4B5852]">{kpi.label}</div>
                <div className="text-xl font-bold text-[#080B09] tabular-nums mt-0.5 truncate">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[#5A6761] mt-0.5">{kpi.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Progressive Setup Notice when no transactions posted yet */}
      {setupIncomplete && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-2xl">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#080B09]">
                Your ledger has no posted transactions yet
              </h2>
              <p className="text-xs text-[#4B5852] mt-0.5 leading-relaxed">
                Business Finance OS displays zero instead of fabricated figures. Complete setup by adding a Cash, Bank,
                or Mobile Money account and posting your first balanced journal or sales invoice.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('banking')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DDE4E0] text-xs font-semibold text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Financial Account</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accounting')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer"
            >
              <span>Post First Journal</span>
            </button>
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8 bg-white border border-[#DDE4E0] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#080B09]">
              Revenue &amp; Expenses Trend
            </h2>
            <span className="text-xs text-[#5A6761]">Posted journal entries</span>
          </div>
          {metrics.trendDates.length > 0 ? (
            <EChartBox option={trendOption} height={270} />
          ) : (
            <div className="h-[270px] flex flex-col items-center justify-center text-center border border-dashed border-[#DDE4E0] rounded-lg bg-[#F8FAF9] px-6">
              <TrendingUp className="h-7 w-7 text-[#5A6761]/50 mb-2" />
              <div className="text-sm font-medium text-[#080B09]">No trend data for this period</div>
              <p className="text-xs text-[#5A6761] mt-1">
                Post revenue or expense entries to plot real performance over time.
              </p>
            </div>
          )}
        </div>

        <div className="xl:col-span-4 bg-white border border-[#DDE4E0] rounded-xl p-6 flex flex-col">
          <h2 className="font-display text-base font-bold text-[#080B09] mb-4">
            Expense Categories
          </h2>
          {metrics.expenseCategories.length > 0 ? (
            <div className="flex-1 flex flex-col justify-between">
              <EChartBox option={donutOption} height={180} />
              <div className="mt-3 space-y-2">
                {metrics.expenseCategories.map((cat) => (
                  <div key={cat.name} className="flex items-center justify-between text-xs">
                    <span className="text-[#37433E] truncate pr-2">{cat.name}</span>
                    <span className="font-semibold text-[#080B09] tabular-nums">
                      {formatMoney(cat.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center border border-dashed border-[#DDE4E0] rounded-lg bg-[#F8FAF9] px-4">
              <Receipt className="h-7 w-7 text-[#5A6761]/50 mb-2" />
              <div className="text-sm font-medium text-[#080B09]">No expenses recorded</div>
              <p className="text-xs text-[#5A6761] mt-1">
                Approved operating expenses will break down here by account.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Grid: Branch Performance, Recent Activity, AI Assistant Card */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-4 bg-white border border-[#DDE4E0] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#080B09]">Branch Performance</h2>
            <button
              type="button"
              onClick={() => onNavigate('branches')}
              className="text-xs font-semibold text-[#064E3B] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {metrics.branchPerf.length === 0 ? (
            <p className="text-xs text-[#5A6761]">No branches configured.</p>
          ) : (
            <div className="space-y-4">
              {metrics.branchPerf.map((b) => {
                const pct = metrics.revenue > 0 ? (b.revenue / metrics.revenue) * 100 : 0;
                return (
                  <div key={b.id}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-[#080B09] flex items-center gap-1.5 truncate">
                        <Building2 className="h-3.5 w-3.5 text-[#064E3B]" />
                        {b.name}
                      </span>
                      <span className="font-semibold text-[#080B09] tabular-nums whitespace-nowrap">
                        {formatMoney(b.revenue, currency)} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF2F0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#064E3B]"
                        style={{ width: `${Math.max(0, (b.revenue / maxBranchRev) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-[#DDE4E0] grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-[#5A6761]">Receivables (AR)</div>
              <div className="font-bold text-[#080B09] tabular-nums mt-0.5">
                {formatMoney(metrics.outstandingAr, currency)}
              </div>
              {metrics.overdueCount > 0 && (
                <div className="text-red-700 font-medium mt-0.5">{metrics.overdueCount} overdue</div>
              )}
            </div>
            <div>
              <div className="text-[#5A6761]">Payables (AP)</div>
              <div className="font-bold text-[#080B09] tabular-nums mt-0.5">
                {formatMoney(metrics.outstandingAp, currency)}
              </div>
            </div>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-[#DDE4E0] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#080B09]">Recent Activities</h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-semibold text-[#064E3B] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Audit Log</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5A6761]">
              No system events recorded yet. Actions like posting journals and recording payments appear here live.
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="flex items-start justify-between gap-3 pb-3 border-b border-[#EEF2F0] last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#080B09] truncate">{n.title}</div>
                    <div className="text-xs text-[#5A6761] line-clamp-1 mt-0.5">{n.body}</div>
                  </div>
                  <span className="text-[11px] text-[#5A6761] whitespace-nowrap shrink-0">
                    {formatRelativeTime(n.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Financial Assistant Quick Card */}
        <div className="xl:col-span-4 bg-[#032219] text-white border border-[#064E3B] rounded-xl p-5 flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-white">AI Financial Assistant</h2>
              <p className="text-xs text-emerald-200/75 mt-0.5">
                Grounded strictly in your posted ledger
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-end gap-4">
            <img
              src="/assets/aistudio/robot_db224d58.jpeg"
              alt="AI Financial Assistant Mascot"
              className="w-28 h-28 object-cover rounded-xl shrink-0 border border-white/10"
              referrerPolicy="no-referrer"
            />
            <div className="flex-1 space-y-2">
              {[
                'How is my profit this month?',
                'Which branch performs best?',
                'Show me my top expenses',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onAskAi(prompt)}
                  className="w-full text-left px-3 py-2 rounded-lg bg-[#0B7A53]/45 hover:bg-[#0B7A53] text-xs font-medium text-white border border-emerald-400/25 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
