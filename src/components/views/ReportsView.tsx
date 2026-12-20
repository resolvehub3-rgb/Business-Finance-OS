import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type {
  BudgetRecord,
  Business,
  ChartAccount,
  InvoiceRecord,
  JournalEntryRecord,
  JournalLineRecord,
  SupplierBillRecord,
} from '../../types/domain';
import { getAgeingBucket } from '../../lib/accounting';
import { downloadCsv, formatMoney } from '../../lib/format';

interface ReportsViewProps {
  business: Business;
  selectedBranchId: string | 'all';
  accounts: ChartAccount[];
  journalEntries: JournalEntryRecord[];
  journalLines: JournalLineRecord[];
  invoices: InvoiceRecord[];
  supplierBills: SupplierBillRecord[];
  budgets: BudgetRecord[];
  mode: 'reports' | 'budgets';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  business,
  selectedBranchId,
  accounts,
  journalEntries,
  journalLines,
  invoices,
  supplierBills,
  budgets,
  mode,
}) => {
  const [reportTab, setReportTab] = useState<'pnl' | 'balance_sheet' | 'ageing'>('pnl');
  const currency = business.base_currency;
  const todayIso = new Date().toISOString().slice(0, 10);

  const statementData = useMemo(() => {
    const validEntries = new Set(
      journalEntries
        .filter((e) => {
          if (e.status !== 'posted') return false;
          if (selectedBranchId !== 'all' && e.branch_id !== selectedBranchId) return false;
          if (selectedBranchId === 'all' && e.is_inter_branch_elimination) return false;
          return true;
        })
        .map((e) => e.id)
    );

    const balances = new Map<string, number>();
    for (const line of journalLines) {
      if (!validEntries.has(line.journal_entry_id)) continue;
      const acct = line.chart_of_accounts ?? accounts.find((a) => a.id === line.account_id);
      if (!acct) continue;
      const delta =
        acct.normal_balance === 'debit'
          ? Number(line.debit) - Number(line.credit)
          : Number(line.credit) - Number(line.debit);
      balances.set(line.account_id, (balances.get(line.account_id) ?? 0) + delta);
    }

    const pickByType = (types: string[]) =>
      accounts
        .filter((a) => types.includes(a.account_type))
        .map((a) => ({ ...a, balance: balances.get(a.id) ?? 0 }))
        .filter((a) => Math.abs(a.balance) > 0.0001);

    const revenueRows = pickByType(['revenue']);
    const cogsRows = pickByType(['cogs']);
    const expenseRows = pickByType(['expense']);
    const assetRows = pickByType(['asset']);
    const liabilityRows = pickByType(['liability']);
    const equityRows = pickByType(['equity']);

    const totalRevenue = revenueRows.reduce((s, r) => s + r.balance, 0);
    const totalCogs = cogsRows.reduce((s, r) => s + r.balance, 0);
    const totalExpenses = expenseRows.reduce((s, r) => s + r.balance, 0);
    const netProfit = totalRevenue - totalCogs - totalExpenses;

    const totalAssets = assetRows.reduce((s, r) => s + r.balance, 0);
    const totalLiabilities = liabilityRows.reduce((s, r) => s + r.balance, 0);
    const totalEquity = equityRows.reduce((s, r) => s + r.balance, 0) + netProfit;

    // Ageing buckets
    const arBuckets = { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '90_plus': 0 };
    for (const inv of invoices) {
      if (!['issued', 'partially_paid'].includes(inv.status)) continue;
      if (selectedBranchId !== 'all' && inv.branch_id !== selectedBranchId) continue;
      arBuckets[getAgeingBucket(inv.due_date, todayIso)] += Number(inv.balance_due);
    }

    const apBuckets = { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '90_plus': 0 };
    for (const bill of supplierBills) {
      if (!['approved', 'partially_paid'].includes(bill.status)) continue;
      if (selectedBranchId !== 'all' && bill.branch_id !== selectedBranchId) continue;
      apBuckets[getAgeingBucket(bill.due_date, todayIso)] += Number(bill.balance_due);
    }

    return {
      revenueRows,
      cogsRows,
      expenseRows,
      assetRows,
      liabilityRows,
      equityRows,
      totalRevenue,
      totalCogs,
      grossProfit: totalRevenue - totalCogs,
      totalExpenses,
      netProfit,
      totalAssets,
      totalLiabilities,
      totalEquity,
      arBuckets,
      apBuckets,
    };
  }, [accounts, journalEntries, journalLines, invoices, supplierBills, selectedBranchId, todayIso]);

  const handleExport = () => {
    downloadCsv(
      `bfos-${reportTab}-${todayIso}.csv`,
      ['Section', 'Code', 'Account', 'Amount'],
      [
        ...statementData.revenueRows.map((r) => ['Revenue', r.code, r.name, r.balance.toFixed(2)]),
        ...statementData.cogsRows.map((r) => ['COGS', r.code, r.name, r.balance.toFixed(2)]),
        ...statementData.expenseRows.map((r) => ['Expenses', r.code, r.name, r.balance.toFixed(2)]),
        ['Summary', '', 'Net Profit', statementData.netProfit.toFixed(2)],
      ]
    );
  };

  if (mode === 'budgets') {
    const confirmedAr = Object.values(statementData.arBuckets).reduce((a, b) => a + b, 0);
    const confirmedAp = Object.values(statementData.apBuckets).reduce((a, b) => a + b, 0);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Budgets &amp; Cash-Flow Forecasts</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Distinguishes confirmed AR/AP obligations from planning estimates. Predictions are never presented as guaranteed results.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
            <div className="text-xs text-[#5A6761]">Confirmed Expected Inflows (Open AR)</div>
            <div className="text-xl font-bold text-[#064E3B] tabular-nums mt-1">{formatMoney(confirmedAr, currency)}</div>
          </div>
          <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
            <div className="text-xs text-[#5A6761]">Confirmed Expected Outflows (Open AP)</div>
            <div className="text-xl font-bold text-[#080B09] tabular-nums mt-1">{formatMoney(confirmedAp, currency)}</div>
          </div>
          <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
            <div className="text-xs text-[#5A6761]">Net Confirmed Position</div>
            <div className="text-xl font-bold text-[#080B09] tabular-nums mt-1">{formatMoney(confirmedAr - confirmedAp, currency)}</div>
          </div>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-[#080B09] mb-2">Configured Budgets ({budgets.length})</h2>
          {budgets.length === 0 ? (
            <p className="text-sm text-[#5A6761]">No budgets created yet. Define annual, quarterly, or monthly targets once your operating ledger is active.</p>
          ) : (
            <ul className="divide-y divide-[#EEF2F0] text-sm">
              {budgets.map((b) => (
                <li key={b.id} className="py-3 flex justify-between">
                  <span className="font-medium text-[#080B09]">{b.name} ({b.fiscal_year})</span>
                  <span className="text-xs text-[#4B5852] capitalize">{b.period_type} · {b.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Financial Reports</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Generated strictly from posted General Ledger entries.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-white p-1 rounded-lg border border-[#DDE4E0]">
            {[
              { id: 'pnl', label: 'Profit & Loss' },
              { id: 'balance_sheet', label: 'Balance Sheet' },
              { id: 'ageing', label: 'AR / AP Ageing' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportTab(t.id as 'pnl' | 'balance_sheet' | 'ageing')}
                className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  reportTab === t.id ? 'bg-[#064E3B] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {reportTab === 'pnl' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-[#080B09]">Profit &amp; Loss Statement</h2>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between font-semibold border-b border-[#DDE4E0] pb-2">
              <span>Total Revenue</span>
              <span className="tabular-nums text-[#064E3B]">{formatMoney(statementData.totalRevenue, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B5852]">Less: Cost of Goods Sold</span>
              <span className="tabular-nums">{formatMoney(statementData.totalCogs, currency)}</span>
            </div>
            <div className="flex justify-between font-semibold bg-[#F2F5F3] px-3 py-2 rounded-lg">
              <span>Gross Profit</span>
              <span className="tabular-nums">{formatMoney(statementData.grossProfit, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B5852]">Less: Operating Expenses</span>
              <span className="tabular-nums">{formatMoney(statementData.totalExpenses, currency)}</span>
            </div>
            <div className="flex justify-between text-base font-bold border-t-2 border-[#080B09] pt-3">
              <span>Net Profit</span>
              <span className={`tabular-nums ${statementData.netProfit >= 0 ? 'text-[#064E3B]' : 'text-red-700'}`}>
                {formatMoney(statementData.netProfit, currency)}
              </span>
            </div>
          </div>
        </div>
      )}

      {reportTab === 'balance_sheet' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-[#080B09]">Balance Sheet</h2>
          <div className="grid gap-6 md:grid-cols-2 text-sm">
            <div className="space-y-2">
              <div className="font-semibold text-[#064E3B] border-b border-[#DDE4E0] pb-1.5">Assets</div>
              {statementData.assetRows.map((a) => (
                <div key={a.id} className="flex justify-between text-xs">
                  <span>{a.code} — {a.name}</span>
                  <span className="tabular-nums">{formatMoney(a.balance, currency)}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold border-t border-[#DDE4E0] pt-2">
                <span>Total Assets</span>
                <span className="tabular-nums">{formatMoney(statementData.totalAssets, currency)}</span>
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-[#064E3B] border-b border-[#DDE4E0] pb-1.5">Liabilities &amp; Equity</div>
              {statementData.liabilityRows.map((l) => (
                <div key={l.id} className="flex justify-between text-xs">
                  <span>{l.code} — {l.name}</span>
                  <span className="tabular-nums">{formatMoney(l.balance, currency)}</span>
                </div>
              ))}
              {statementData.equityRows.map((eq) => (
                <div key={eq.id} className="flex justify-between text-xs">
                  <span>{eq.code} — {eq.name}</span>
                  <span className="tabular-nums">{formatMoney(eq.balance, currency)}</span>
                </div>
              ))}
              <div className="flex justify-between text-xs">
                <span>Current Period Earnings</span>
                <span className="tabular-nums">{formatMoney(statementData.netProfit, currency)}</span>
              </div>
              <div className="flex justify-between font-bold border-t border-[#DDE4E0] pt-2">
                <span>Total Liabilities &amp; Equity</span>
                <span className="tabular-nums">{formatMoney(statementData.totalLiabilities + statementData.totalEquity, currency)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportTab === 'ageing' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
              <tr>
                <th className="px-5 py-3">Schedule</th>
                <th className="px-5 py-3 text-right">Current</th>
                <th className="px-5 py-3 text-right">1–30 Days</th>
                <th className="px-5 py-3 text-right">31–60 Days</th>
                <th className="px-5 py-3 text-right">61–90 Days</th>
                <th className="px-5 py-3 text-right">90+ Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F0]">
              <tr>
                <td className="px-5 py-3.5 font-semibold text-[#080B09]">Accounts Receivable</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.arBuckets.current, currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.arBuckets['1_30'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.arBuckets['31_60'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.arBuckets['61_90'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums text-red-700 font-semibold">{formatMoney(statementData.arBuckets['90_plus'], currency)}</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-semibold text-[#080B09]">Accounts Payable</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.apBuckets.current, currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.apBuckets['1_30'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.apBuckets['31_60'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{formatMoney(statementData.apBuckets['61_90'], currency)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums text-red-700 font-semibold">{formatMoney(statementData.apBuckets['90_plus'], currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
