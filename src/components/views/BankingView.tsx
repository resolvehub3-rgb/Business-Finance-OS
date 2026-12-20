import React, { useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, ArrowLeftRight, CheckCircle2, Landmark, Upload } from 'lucide-react';
import type {
  Branch,
  Business,
  ChartAccount,
  FinancialAccount,
  FinancialAccountType,
  JournalEntryRecord,
  JournalLineRecord,
} from '../../types/domain';
import { parseBankStatementCsv, type StatementParseResult } from '../../lib/accounting';
import { formatMoney, getFinancialAccountTypeLabel } from '../../lib/format';

interface BankingViewProps {
  supabase: SupabaseClient;
  business: Business;
  branches: Branch[];
  accounts: ChartAccount[];
  financialAccounts: FinancialAccount[];
  journalEntries: JournalEntryRecord[];
  journalLines: JournalLineRecord[];
  mode: 'banking' | 'reconciliation';
  onRefresh: () => Promise<void>;
}

export const BankingView: React.FC<BankingViewProps> = ({
  supabase,
  business,
  branches,
  accounts,
  financialAccounts,
  journalEntries,
  journalLines,
  mode,
  onRefresh,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // New financial account state
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState<FinancialAccountType>('bank');
  const [institution, setInstitution] = useState('');
  const [maskedNumber, setMaskedNumber] = useState('');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [ledgerAcctId, setLedgerAcctId] = useState('');

  // Transfer state
  const [fromAcctId, setFromAcctId] = useState('');
  const [toAcctId, setToAcctId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [transferDesc, setTransferDesc] = useState('');

  // Reconciliation state
  const [reconAccountId, setReconAccountId] = useState(financialAccounts[0]?.id ?? '');
  const [parseResult, setParseResult] = useState<StatementParseResult | null>(null);
  const [fileName, setFileName] = useState('');

  const cashLedgerAccounts = useMemo(
    () => accounts.filter((a) => a.account_type === 'asset' && ['1000', '1010', '1020', '1030'].includes(a.code)),
    [accounts]
  );

  const ledgerBalances = useMemo(() => {
    const postedIds = new Set(journalEntries.filter((e) => e.status === 'posted').map((e) => e.id));
    const map = new Map<string, number>();
    for (const line of journalLines) {
      if (!postedIds.has(line.journal_entry_id)) continue;
      map.set(line.account_id, (map.get(line.account_id) ?? 0) + Number(line.debit) - Number(line.credit));
    }
    return map;
  }, [journalEntries, journalLines]);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const chosenLedger = ledgerAcctId || cashLedgerAccounts[0]?.id;
    const chosenBranch = branchId || branches[0]?.id;
    if (!chosenLedger || !chosenBranch) {
      setFeedback({ type: 'error', text: 'A cash/bank ledger account and branch are required.' });
      setBusy(false);
      return;
    }
    try {
      const { error } = await supabase.from('financial_accounts').insert({
        business_id: business.id,
        branch_id: chosenBranch,
        ledger_account_id: chosenLedger,
        name: acctName.trim(),
        account_type: acctType,
        institution_name: institution.trim() || null,
        account_number_masked: maskedNumber.trim() || null,
        currency: business.base_currency,
        provider_connection_status: 'manual',
      });
      if (error) throw error;
      setAcctName('');
      setInstitution('');
      setMaskedNumber('');
      setFeedback({ type: 'success', text: 'Financial account added (manual ledger tracking; no external provider connected).' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to add account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('transfer_funds', {
        p_business_id: business.id,
        p_from_account_id: fromAcctId,
        p_to_account_id: toAcctId,
        p_transfer_date: transferDate,
        p_amount: Number(transferAmount),
        p_description: transferDesc.trim() || 'Inter-account transfer',
      });
      if (error) throw error;
      setTransferAmount('');
      setTransferDesc('');
      setFeedback({ type: 'success', text: 'Funds transfer posted atomically with balanced double-entry journal.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Transfer failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatementFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    setParseResult(parseBankStatementCsv(text));
  };

  const handlePersistStatement = async () => {
    if (!parseResult || !reconAccountId || parseResult.validLines.length === 0) return;
    const acct = financialAccounts.find((a) => a.id === reconAccountId);
    if (!acct) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { data: imp, error: impErr } = await supabase
        .from('bank_statement_imports')
        .insert({
          business_id: business.id,
          branch_id: acct.branch_id,
          financial_account_id: acct.id,
          file_name: fileName || 'statement.csv',
          total_rows: parseResult.validLines.length + parseResult.errors.length + parseResult.duplicateCount,
          valid_rows: parseResult.validLines.length,
          invalid_rows: parseResult.errors.length,
          duplicate_rows: parseResult.duplicateCount,
          validation_errors: parseResult.errors,
        })
        .select('id')
        .single();
      if (impErr) throw impErr;

      const { error: lineErr } = await supabase.from('bank_statement_lines').upsert(
        parseResult.validLines.map((l) => ({
          import_id: imp.id,
          business_id: business.id,
          financial_account_id: acct.id,
          line_date: l.lineDate,
          description: l.description,
          reference: l.reference || null,
          amount: l.amount,
          balance: l.balance,
          fingerprint_hash: l.fingerprint,
          status: 'unmatched',
        })),
        { onConflict: 'financial_account_id,fingerprint_hash', ignoreDuplicates: true }
      );
      if (lineErr) throw lineErr;

      setFeedback({
        type: 'success',
        text: `Imported ${parseResult.validLines.length} validated rows. ${parseResult.errors.length} invalid rows and ${parseResult.duplicateCount} duplicates were flagged and never silently altered the ledger.`,
      });
      setParseResult(null);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Statement import failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#080B09]">
          {mode === 'banking' ? 'Cash, Banking & Mobile Money' : 'Payment & Reconciliation Centre'}
        </h1>
        <p className="text-sm text-[#4B5852] mt-0.5">
          {mode === 'banking'
            ? 'Manage Cash, Bank, MTN Mobile Money, Telecel Cash, and AT Money accounts. Ledger balances are clearly separated from statement and provider balances.'
            : 'Import CSV statements with strict validation, duplicate detection, and explicit error reporting.'}
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2 border ${
            feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
          }`}
        >
          {feedback.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {mode === 'banking' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {financialAccounts.length === 0 ? (
              <div className="sm:col-span-2 lg:col-span-3 bg-white border border-dashed border-[#DDE4E0] rounded-xl p-10 text-center">
                <Landmark className="h-8 w-8 text-[#5A6761]/50 mx-auto mb-2" />
                <div className="text-sm font-semibold text-[#080B09]">No financial accounts added yet</div>
                <p className="text-xs text-[#5A6761] mt-1">
                  Add your Cash on Hand, Bank, MTN Mobile Money, Telecel Cash, or AT Money account below.
                </p>
              </div>
            ) : (
              financialAccounts.map((fa) => (
                <div key={fa.id} className="bg-white border border-[#DDE4E0] rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#064E3B]">
                        {getFinancialAccountTypeLabel(fa.account_type)}
                      </div>
                      <h3 className="text-base font-bold text-[#080B09] mt-0.5">{fa.name}</h3>
                    </div>
                    <span className="text-[11px] font-medium text-[#5A6761] capitalize">
                      {fa.provider_connection_status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-[#EEF2F0] space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#5A6761]">Ledger Balance</span>
                      <span className="font-bold text-[#080B09] tabular-nums">
                        {formatMoney(ledgerBalances.get(fa.ledger_account_id) ?? 0, fa.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5A6761]">Imported Statement</span>
                      <span className="tabular-nums text-[#4B5852]">
                        {fa.imported_statement_balance !== null
                          ? formatMoney(fa.imported_statement_balance, fa.currency)
                          : 'Not imported'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5A6761]">Provider Balance</span>
                      <span className="text-[#4B5852]">
                        {fa.confirmed_provider_balance !== null
                          ? formatMoney(fa.confirmed_provider_balance, fa.currency)
                          : 'Not connected'}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <form onSubmit={handleAddAccount} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#080B09]">Add Financial Account</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required value={acctName} onChange={(e) => setAcctName(e.target.value)} placeholder="Account name (e.g. Main MTN MoMo)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
                <select value={acctType} onChange={(e) => setAcctType(e.target.value as FinancialAccountType)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                  <option value="cash">Cash on Hand</option>
                  <option value="petty_cash">Petty Cash</option>
                  <option value="bank">Bank Account</option>
                  <option value="mtn_momo">MTN Mobile Money</option>
                  <option value="telecel_cash">Telecel Cash</option>
                  <option value="at_money">AT Money</option>
                  <option value="other">Other</option>
                </select>
                <input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Institution (optional)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
                <input value={maskedNumber} onChange={(e) => setMaskedNumber(e.target.value)} placeholder="Masked # (e.g. ****1234)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
                <select value={branchId || branches[0]?.id || ''} onChange={(e) => setBranchId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <select value={ledgerAcctId || cashLedgerAccounts[0]?.id || ''} onChange={(e) => setLedgerAcctId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                  {cashLedgerAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer">
                Add Account
              </button>
            </form>

            <form onSubmit={handleTransfer} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-[#064E3B]" />
                <h2 className="font-display text-base font-bold text-[#080B09]">Transfer Funds</h2>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <select required value={fromAcctId} onChange={(e) => setFromAcctId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                  <option value="">From account...</option>
                  {financialAccounts.map((fa) => (
                    <option key={fa.id} value={fa.id}>{fa.name}</option>
                  ))}
                </select>
                <select required value={toAcctId} onChange={(e) => setToAcctId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                  <option value="">To account...</option>
                  {financialAccounts.map((fa) => (
                    <option key={fa.id} value={fa.id}>{fa.name}</option>
                  ))}
                </select>
                <input required type="number" step="0.01" min="0.01" value={transferAmount} onChange={(e) => setTransferAmount(e.target.value)} placeholder="Amount" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
                <input required type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              </div>
              <input value={transferDesc} onChange={(e) => setTransferDesc(e.target.value)} placeholder="Transfer description" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <button type="submit" disabled={busy || financialAccounts.length < 2} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer">
                Post Transfer
              </button>
            </form>
          </div>
        </>
      ) : (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#080B09] mb-1.5">Target Financial Account</label>
              <select
                value={reconAccountId || financialAccounts[0]?.id || ''}
                onChange={(e) => setReconAccountId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white"
              >
                {financialAccounts.length === 0 && <option value="">Add a financial account first</option>}
                {financialAccounts.map((fa) => (
                  <option key={fa.id} value={fa.id}>{fa.name} ({fa.currency})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#080B09] mb-1.5">Upload CSV Statement</label>
              <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-[#064E3B]/40 bg-[#F2F5F3] text-xs font-medium text-[#064E3B] cursor-pointer hover:bg-[#E9EFEC]">
                <Upload className="h-4 w-4" />
                <span>{fileName || 'Choose .csv statement (date, description, amount)'}</span>
                <input type="file" accept=".csv,text/csv" onChange={handleStatementFile} className="hidden" />
              </label>
            </div>
          </div>

          {parseResult && (
            <div className="space-y-4 pt-4 border-t border-[#DDE4E0]">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4">
                  <span className="font-semibold text-[#064E3B]">{parseResult.validLines.length} valid rows</span>
                  <span className="font-semibold text-amber-700">{parseResult.duplicateCount} duplicates</span>
                  <span className="font-semibold text-red-700">{parseResult.errors.length} errors</span>
                </div>
                <button
                  type="button"
                  disabled={busy || parseResult.validLines.length === 0 || !financialAccounts.length}
                  onClick={handlePersistStatement}
                  className="px-4 py-2 rounded-lg bg-[#064E3B] text-white font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer"
                >
                  Save Statement Lines
                </button>
              </div>

              {parseResult.errors.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800 space-y-1">
                  <div className="font-semibold">Validation errors (not silently discarded):</div>
                  {parseResult.errors.map((err) => (
                    <div key={`${err.row}-${err.message}`}>Row {err.row}: {err.message}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
