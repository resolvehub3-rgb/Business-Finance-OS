import React, { useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  AccountingPeriod,
  AccountType,
  Branch,
  Business,
  ChartAccount,
  JournalEntryRecord,
  JournalEntryType,
  JournalLineInput,
  JournalLineRecord,
} from '../../types/domain';
import {
  buildTrialBalance,
  getNormalBalanceForType,
  validateJournalLines,
} from '../../lib/accounting';
import { formatDate, formatMoney } from '../../lib/format';

interface AccountingViewProps {
  supabase: SupabaseClient;
  business: Business;
  branches: Branch[];
  selectedBranchId: string | 'all';
  accounts: ChartAccount[];
  periods: AccountingPeriod[];
  journalEntries: JournalEntryRecord[];
  journalLines: JournalLineRecord[];
  onRefresh: () => Promise<void>;
}

type AccountingTab = 'journals' | 'coa' | 'ledger' | 'trial_balance' | 'periods';

export const AccountingView: React.FC<AccountingViewProps> = ({
  supabase,
  business,
  branches,
  selectedBranchId,
  accounts,
  periods,
  journalEntries,
  journalLines,
  onRefresh,
}) => {
  const [tab, setTab] = useState<AccountingTab>('journals');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Journal form state
  const defaultBranchId = selectedBranchId !== 'all' ? selectedBranchId : branches[0]?.id ?? '';
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [entryType, setEntryType] = useState<JournalEntryType>('manual');
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [lines, setLines] = useState<JournalLineInput[]>([
    { account_id: '', debit: '', credit: '' },
    { account_id: '', debit: '', credit: '' },
  ]);

  // Add Account state
  const [acctCode, setAcctCode] = useState('');
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState<AccountType>('expense');
  const [acctCategory, setAcctCategory] = useState('Operating Expenses');

  // Ledger filter
  const [ledgerAccountId, setLedgerAccountId] = useState(accounts[0]?.id ?? '');

  // Add Period state
  const [periodName, setPeriodName] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  const validation = useMemo(() => validateJournalLines(lines), [lines]);

  const trialBalance = useMemo(
    () =>
      buildTrialBalance(
        journalLines
          .filter((l) => {
            const parent = journalEntries.find((e) => e.id === l.journal_entry_id);
            if (!parent || parent.status !== 'posted') return false;
            if (selectedBranchId !== 'all' && parent.branch_id !== selectedBranchId) return false;
            return true;
          })
          .map((l) => {
            const acct = l.chart_of_accounts ?? accounts.find((a) => a.id === l.account_id);
            const parent = journalEntries.find((e) => e.id === l.journal_entry_id);
            return {
              accountId: l.account_id,
              code: acct?.code ?? '',
              name: acct?.name ?? 'Unknown',
              accountType: acct?.account_type ?? 'expense',
              normalBalance: acct?.normal_balance ?? 'debit',
              debit: Number(l.debit),
              credit: Number(l.credit),
              isInterBranchElimination: parent?.is_inter_branch_elimination ?? false,
            };
          }),
        { consolidateBranches: selectedBranchId === 'all' }
      ),
    [journalLines, journalEntries, accounts, selectedBranchId]
  );

  const ledgerRows = useMemo(() => {
    const selectedAcct = accounts.find((a) => a.id === ledgerAccountId);
    if (!selectedAcct) return [];
    const matching = journalLines
      .filter((l) => {
        if (l.account_id !== ledgerAccountId) return false;
        const parent = journalEntries.find((e) => e.id === l.journal_entry_id);
        if (!parent || parent.status !== 'posted') return false;
        if (selectedBranchId !== 'all' && parent.branch_id !== selectedBranchId) return false;
        return true;
      })
      .map((l) => {
        const parent = journalEntries.find((e) => e.id === l.journal_entry_id)!;
        return {
          id: l.id,
          date: parent.entry_date,
          entryNumber: parent.entry_number,
          description: l.description || parent.description,
          debit: Number(l.debit),
          credit: Number(l.credit),
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    return matching.map((r) => {
      running += selectedAcct.normal_balance === 'debit' ? r.debit - r.credit : r.credit - r.debit;
      return { ...r, runningBalance: running };
    });
  }, [ledgerAccountId, journalLines, journalEntries, accounts, selectedBranchId]);

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!validation.valid) {
      setFeedback({ type: 'error', text: validation.errors[0] });
      return;
    }
    const targetBranch = branchId || branches[0]?.id;
    if (!targetBranch) {
      setFeedback({ type: 'error', text: 'Create a branch before posting journal entries.' });
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('post_journal_entry', {
        p_business_id: business.id,
        p_branch_id: targetBranch,
        p_entry_date: entryDate,
        p_entry_type: entryType,
        p_description: description.trim(),
        p_lines: lines.map((l) => ({
          account_id: l.account_id,
          description: l.description || null,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
        })),
        p_reference: reference.trim() || null,
        p_source_module: 'manual_journal',
        p_currency: business.base_currency,
      });
      if (error) throw error;
      setDescription('');
      setReference('');
      setLines([
        { account_id: '', debit: '', credit: '' },
        { account_id: '', debit: '', credit: '' },
      ]);
      setFeedback({ type: 'success', text: 'Balanced journal entry posted atomically to the General Ledger.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post journal entry.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (entryId: string) => {
    const reason = window.prompt('Enter the reason for reversing this posted journal entry:');
    if (!reason?.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('reverse_journal_entry', {
        p_entry_id: entryId,
        p_reversal_date: new Date().toISOString().slice(0, 10),
        p_reason: reason.trim(),
      });
      if (error) throw error;
      setFeedback({ type: 'success', text: 'Reversing journal entry posted. Original entry preserved for audit trail.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Reversal failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('chart_of_accounts').insert({
        business_id: business.id,
        code: acctCode.trim(),
        name: acctName.trim(),
        account_type: acctType,
        category: acctCategory.trim() || 'General',
        normal_balance: getNormalBalanceForType(acctType),
        status: 'active',
      });
      if (error) throw error;
      setAcctCode('');
      setAcctName('');
      setFeedback({ type: 'success', text: 'Account added to Chart of Accounts.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not add account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('accounting_periods').insert({
        business_id: business.id,
        name: periodName.trim(),
        start_date: periodStart,
        end_date: periodEnd,
        status: 'open',
      });
      if (error) throw error;
      setPeriodName('');
      setPeriodStart('');
      setPeriodEnd('');
      setFeedback({ type: 'success', text: 'Accounting period created.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create period.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLockPeriod = async (periodId: string, newStatus: 'locked' | 'open') => {
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase
        .from('accounting_periods')
        .update({
          status: newStatus,
          closed_at: newStatus === 'locked' ? new Date().toISOString() : null,
        })
        .eq('id', periodId);
      if (error) throw error;
      setFeedback({ type: 'success', text: `Accounting period marked as ${newStatus}.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update period.' });
    } finally {
      setBusy(false);
    }
  };

  const scopedEntries = journalEntries.filter(
    (e) => selectedBranchId === 'all' || e.branch_id === selectedBranchId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Accounting Engine</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Double-entry journals, Chart of Accounts, General Ledger, Trial Balance, and period locks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-lg border border-[#DDE4E0]">
          {[
            { id: 'journals', label: 'Journal Entries' },
            { id: 'coa', label: 'Chart of Accounts' },
            { id: 'ledger', label: 'General Ledger' },
            { id: 'trial_balance', label: 'Trial Balance' },
            { id: 'periods', label: 'Periods' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AccountingTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-[#064E3B] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2 border ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
          }`}
        >
          {feedback.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === 'journals' && (
        <div className="space-y-6">
          <form onSubmit={handlePostJournal} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#080B09]">Post Balanced Journal Entry</h2>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  validation.valid ? 'text-[#064E3B]' : 'text-amber-700'
                }`}
              >
                Dr {formatMoney(validation.totalDebit, business.base_currency)} / Cr{' '}
                {formatMoney(validation.totalCredit, business.base_currency)}
              </span>
            </div>

            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#4B5852] mb-1">Entry Date</label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4B5852] mb-1">Branch</label>
                <select
                  value={branchId || defaultBranchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4B5852] mb-1">Type</label>
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as JournalEntryType)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white"
                >
                  <option value="manual">Manual</option>
                  <option value="opening">Opening Balance</option>
                  <option value="adjusting">Adjusting</option>
                  <option value="period_end">Period End</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4B5852] mb-1">Reference</label>
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Optional ref"
                  className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Description *</label>
              <input
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the accounting entry"
                className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm"
              />
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    aria-label={`Line ${idx + 1} Account`}
                    value={line.account_id}
                    onChange={(e) =>
                      setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, account_id: e.target.value } : l)))
                    }
                    className="col-span-5 px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs bg-white"
                  >
                    <option value="">Select account...</option>
                    {accounts.filter((a) => a.status === 'active').map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Line ${idx + 1} Debit`}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Debit"
                    value={line.debit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, debit: e.target.value, credit: e.target.value ? '' : l.credit } : l))
                      )
                    }
                    className="col-span-3 px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums"
                  />
                  <input
                    aria-label={`Line ${idx + 1} Credit`}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Credit"
                    value={line.credit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, credit: e.target.value, debit: e.target.value ? '' : l.debit } : l))
                      )
                    }
                    className="col-span-3 px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label={`Remove line ${idx + 1}`}
                    disabled={lines.length <= 2}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center text-[#5A6761] hover:text-red-700 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { account_id: '', debit: '', credit: '' }])}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Line</span>
              </button>
              <button
                type="submit"
                disabled={busy || !validation.valid}
                className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Posting...' : 'Post Journal Entry'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
              Journal Register ({scopedEntries.length})
            </div>
            {scopedEntries.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5A6761]">
                No journal entries posted yet. Submit a balanced entry above to populate the General Ledger.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                    <tr>
                      <th className="px-5 py-3">Entry #</th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Description</th>
                      <th className="px-5 py-3 text-right">Debit</th>
                      <th className="px-5 py-3 text-right">Credit</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F0]">
                    {scopedEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#F8FAF9]">
                        <td className="px-5 py-3 font-mono font-medium text-[#080B09] whitespace-nowrap">
                          {entry.entry_number}
                        </td>
                        <td className="px-5 py-3 text-[#4B5852] whitespace-nowrap">{formatDate(entry.entry_date)}</td>
                        <td className="px-5 py-3 capitalize text-[#4B5852]">{entry.entry_type.replace('_', ' ')}</td>
                        <td className="px-5 py-3 text-[#080B09]">{entry.description}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-medium">
                          {formatMoney(entry.total_debit, entry.currency)}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums font-medium">
                          {formatMoney(entry.total_credit, entry.currency)}
                        </td>
                        <td className="px-5 py-3 capitalize font-medium text-[#064E3B]">{entry.status}</td>
                        <td className="px-5 py-3 text-right">
                          {entry.status === 'posted' && (
                            <button
                              type="button"
                              onClick={() => handleReverse(entry.id)}
                              className="inline-flex items-center gap-1 text-amber-700 hover:underline font-medium cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Reverse</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'coa' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateAccount} className="bg-white border border-[#DDE4E0] rounded-xl p-5 grid sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Code</label>
              <input required value={acctCode} onChange={(e) => setAcctCode(e.target.value)} placeholder="e.g. 6800" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Account Name</label>
              <input required value={acctName} onChange={(e) => setAcctName(e.target.value)} placeholder="Software Subscriptions" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Type</label>
              <select value={acctType} onChange={(e) => setAcctType(e.target.value as AccountType)} className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                <option value="asset">Asset</option>
                <option value="liability">Liability</option>
                <option value="equity">Equity</option>
                <option value="revenue">Revenue</option>
                <option value="cogs">Cost of Goods Sold</option>
                <option value="expense">Expense</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Category</label>
              <input value={acctCategory} onChange={(e) => setAcctCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <button type="submit" disabled={busy} className="py-2 px-4 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer">
              Add Account
            </button>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Account Name</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Normal Balance</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {accounts.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F8FAF9]">
                      <td className="px-5 py-3 font-mono font-semibold text-[#080B09]">{a.code}</td>
                      <td className="px-5 py-3 font-medium text-[#080B09]">{a.name}</td>
                      <td className="px-5 py-3 capitalize text-[#4B5852]">{a.account_type}</td>
                      <td className="px-5 py-3 text-[#4B5852]">{a.category}</td>
                      <td className="px-5 py-3 capitalize text-[#4B5852]">{a.normal_balance}</td>
                      <td className="px-5 py-3 capitalize text-[#064E3B] font-medium">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DDE4E0] flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#080B09]">Account General Ledger</h2>
            <select
              value={ledgerAccountId}
              onChange={(e) => setLedgerAccountId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-xs bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          </div>
          {ledgerRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5A6761]">
              No posted ledger movements for the selected account.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Entry #</th>
                    <th className="px-5 py-3">Description</th>
                    <th className="px-5 py-3 text-right">Debit</th>
                    <th className="px-5 py-3 text-right">Credit</th>
                    <th className="px-5 py-3 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {ledgerRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F8FAF9]">
                      <td className="px-5 py-3 text-[#4B5852] whitespace-nowrap">{formatDate(row.date)}</td>
                      <td className="px-5 py-3 font-mono text-[#080B09]">{row.entryNumber}</td>
                      <td className="px-5 py-3 text-[#080B09]">{row.description}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{formatMoney(row.debit, business.base_currency)}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{formatMoney(row.credit, business.base_currency)}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-[#080B09]">
                        {formatMoney(row.runningBalance, business.base_currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'trial_balance' && (
        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DDE4E0] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#080B09]">Trial Balance</h2>
              <p className="text-xs text-[#4B5852]">
                {selectedBranchId === 'all' ? 'Consolidated across branches (inter-branch eliminated)' : 'Branch-scoped ledger'}
              </p>
            </div>
            <span className={`text-xs font-semibold ${trialBalance.isBalanced ? 'text-[#064E3B]' : 'text-red-700'}`}>
              {trialBalance.isBalanced ? 'Balanced' : 'Out of balance'}
            </span>
          </div>
          {trialBalance.rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5A6761]">No posted entries to build a trial balance yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Account</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3 text-right">Total Debit</th>
                    <th className="px-5 py-3 text-right">Total Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {trialBalance.rows.map((row) => (
                    <tr key={row.accountId}>
                      <td className="px-5 py-3 font-mono text-[#080B09]">{row.code}</td>
                      <td className="px-5 py-3 font-medium text-[#080B09]">{row.name}</td>
                      <td className="px-5 py-3 capitalize text-[#4B5852]">{row.accountType}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{formatMoney(row.debitTotal, business.base_currency)}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{formatMoney(row.creditTotal, business.base_currency)}</td>
                    </tr>
                  ))}
                  <tr className="bg-[#F2F5F3] font-bold text-[#080B09]">
                    <td colSpan={3} className="px-5 py-3">Totals</td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatMoney(trialBalance.totalDebits, business.base_currency)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatMoney(trialBalance.totalCredits, business.base_currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'periods' && (
        <div className="space-y-5">
          <form onSubmit={handleCreatePeriod} className="bg-white border border-[#DDE4E0] rounded-xl p-5 grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Period Name</label>
              <input required value={periodName} onChange={(e) => setPeriodName(e.target.value)} placeholder="e.g. January 2027" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">Start Date</label>
              <input type="date" required value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5852] mb-1">End Date</label>
              <input type="date" required value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <button type="submit" disabled={busy} className="py-2 px-4 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer">
              Add Period
            </button>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Start</th>
                  <th className="px-5 py-3">End</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {periods.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-semibold text-[#080B09]">{p.name}</td>
                    <td className="px-5 py-3 text-[#4B5852]">{formatDate(p.start_date)}</td>
                    <td className="px-5 py-3 text-[#4B5852]">{formatDate(p.end_date)}</td>
                    <td className="px-5 py-3 capitalize font-medium text-[#064E3B]">{p.status}</td>
                    <td className="px-5 py-3 text-right">
                      {p.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => handleLockPeriod(p.id, 'locked')}
                          className="inline-flex items-center gap-1 text-amber-700 hover:underline font-medium cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>Lock Period</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleLockPeriod(p.id, 'open')}
                          className="text-[#064E3B] hover:underline font-medium cursor-pointer"
                        >
                          Reopen
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
