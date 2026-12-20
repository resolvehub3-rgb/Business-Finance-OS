import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Printer } from 'lucide-react';
import type {
  Branch,
  Business,
  Customer,
  ExpenseClassification,
  ExpenseRecord,
  FinancialAccount,
  InvoiceRecord,
  Supplier,
  SupplierBillRecord,
} from '../../types/domain';
import { calculateInvoiceLine, isInvoiceOverdue } from '../../lib/accounting';
import { formatDate, formatMoney, getExpenseClassificationLabel } from '../../lib/format';

interface OperationsViewProps {
  supabase: SupabaseClient;
  business: Business;
  branches: Branch[];
  financialAccounts: FinancialAccount[];
  customers: Customer[];
  suppliers: Supplier[];
  invoices: InvoiceRecord[];
  supplierBills: SupplierBillRecord[];
  expenses: ExpenseRecord[];
  mode: 'sales' | 'payables' | 'contacts';
  onRefresh: () => Promise<void>;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  supabase,
  business,
  branches,
  financialAccounts,
  customers,
  suppliers,
  invoices,
  supplierBills,
  expenses,
  mode,
  onRefresh,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Customer / Supplier creation
  const [contactType, setContactType] = useState<'customer' | 'supplier'>('customer');
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');

  // Quick Invoice creation
  const [invCustomerId, setInvCustomerId] = useState('');
  const [invDueDate, setInvDueDate] = useState(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const [invItemDesc, setInvItemDesc] = useState('');
  const [invQty, setInvQty] = useState('1');
  const [invPrice, setInvPrice] = useState('');
  const [invTaxRate, setInvTaxRate] = useState('0');
  const [invTaxInclusive, setInvTaxInclusive] = useState(false);

  // Expense creation with proper classification
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expClass, setExpClass] = useState<ExpenseClassification>('operating_expense');

  const todayIso = new Date().toISOString().slice(0, 10);

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const table = contactType === 'customer' ? 'customers' : 'suppliers';
      const { error } = await supabase.from(table).insert({
        business_id: business.id,
        branch_id: branches[0]?.id ?? null,
        name: cName.trim(),
        company_name: cCompany.trim() || null,
        email: cEmail.trim() || null,
        phone: cPhone.trim() || null,
      });
      if (error) throw error;
      setCName('');
      setCCompany('');
      setCEmail('');
      setCPhone('');
      setFeedback({ type: 'success', text: `${contactType === 'customer' ? 'Customer' : 'Supplier'} added.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save contact.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invCustomerId || !branches[0]) {
      setFeedback({ type: 'error', text: 'Select a customer before creating an invoice.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const calc = calculateInvoiceLine({
        quantity: Number(invQty),
        unitPrice: Number(invPrice),
        taxRatePercent: Number(invTaxRate),
        taxInclusive: invTaxInclusive,
      });
      const invNum = `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const { data: inv, error } = await supabase
        .from('invoices')
        .insert({
          business_id: business.id,
          branch_id: branches[0].id,
          customer_id: invCustomerId,
          invoice_number: invNum,
          issue_date: todayIso,
          due_date: invDueDate,
          currency: business.base_currency,
          subtotal: calc.netAmount,
          tax_total: calc.taxAmount,
          total_amount: calc.lineTotal,
          amount_paid: 0,
          balance_due: calc.lineTotal,
          status: 'issued',
        })
        .select('id')
        .single();
      if (error) throw error;

      const { error: itemErr } = await supabase.from('invoice_items').insert({
        invoice_id: inv.id,
        description: invItemDesc.trim(),
        quantity: Number(invQty),
        unit_price: Number(invPrice),
        tax_rate: Number(invTaxRate),
        tax_inclusive: invTaxInclusive,
        tax_amount: calc.taxAmount,
        line_total: calc.lineTotal,
      });
      if (itemErr) throw itemErr;

      setInvItemDesc('');
      setInvPrice('');
      setFeedback({ type: 'success', text: `Invoice ${invNum} issued. Record payment to mark it paid.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (inv: InvoiceRecord) => {
    if (!financialAccounts.length) {
      setFeedback({ type: 'error', text: 'Add a financial account in Cash & Banking before recording payments.' });
      return;
    }
    const amtStr = window.prompt(`Enter payment amount (Balance due: ${inv.balance_due}):`, String(inv.balance_due));
    if (!amtStr) return;
    const amt = Number(amtStr);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('record_invoice_payment', {
        p_business_id: business.id,
        p_invoice_id: inv.id,
        p_financial_account_id: financialAccounts[0].id,
        p_payment_date: todayIso,
        p_amount: amt,
        p_payment_method: 'bank_transfer',
      });
      if (error) throw error;
      setFeedback({ type: 'success', text: 'Payment allocated and posted atomically to Cash/AR ledger.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Payment recording failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branches[0]) return;
    setBusy(true);
    setFeedback(null);
    try {
      const expNum = `EXP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const { error } = await supabase.from('expenses').insert({
        business_id: business.id,
        branch_id: branches[0].id,
        expense_number: expNum,
        expense_date: expDate,
        classification: expClass,
        description: expDesc.trim(),
        amount: Number(expAmount),
        currency: business.base_currency,
        status: 'draft',
      });
      if (error) throw error;
      setExpDesc('');
      setExpAmount('');
      setFeedback({ type: 'success', text: `Recorded ${expNum} as ${getExpenseClassificationLabel(expClass)} (Draft).` });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save expense.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">
            {mode === 'sales' ? 'Sales & Invoicing' : mode === 'payables' ? 'Expenses & Payables' : 'Contacts Directory'}
          </h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            {mode === 'sales'
              ? 'Issue invoices with configurable tax pricing and controlled payment allocation.'
              : mode === 'payables'
              ? 'Properly classify outflows (operating expenses, inventory, assets, prepayments, loans, owner drawings).'
              : 'Manage business customers and suppliers.'}
          </p>
        </div>
        {mode === 'sales' && (
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DDE4E0] bg-white text-xs font-semibold text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Register</span>
          </button>
        )}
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

      {mode === 'sales' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateInvoice} className="no-print bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#080B09]">Issue Sales Invoice</h2>
            <div className="grid sm:grid-cols-4 gap-3">
              <select required value={invCustomerId} onChange={(e) => setInvCustomerId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <input required value={invItemDesc} onChange={(e) => setInvItemDesc(e.target.value)} placeholder="Line item description" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <input required type="number" step="0.01" min="0.01" value={invQty} onChange={(e) => setInvQty(e.target.value)} placeholder="Qty" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
              <input required type="number" step="0.01" min="0" value={invPrice} onChange={(e) => setInvPrice(e.target.value)} placeholder="Unit price" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <input type="date" value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <input type="number" step="0.01" min="0" max="100" value={invTaxRate} onChange={(e) => setInvTaxRate(e.target.value)} placeholder="Tax %" className="w-24 px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
              <label className="flex items-center gap-2 text-xs text-[#4B5852]">
                <input type="checkbox" checked={invTaxInclusive} onChange={(e) => setInvTaxInclusive(e.target.checked)} className="accent-[#064E3B]" />
                Tax Inclusive
              </label>
              <button type="submit" disabled={busy || customers.length === 0} className="ml-auto px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer">
                Issue Invoice
              </button>
            </div>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            {invoices.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5A6761]">No sales invoices issued yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                    <tr>
                      <th className="px-5 py-3">Invoice #</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Due Date</th>
                      <th className="px-5 py-3 text-right">Total</th>
                      <th className="px-5 py-3 text-right">Balance Due</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right no-print">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F0]">
                    {invoices.map((inv) => {
                      const overdue = isInvoiceOverdue(inv.status, inv.due_date, Number(inv.balance_due), todayIso);
                      return (
                        <tr key={inv.id}>
                          <td className="px-5 py-3 font-mono font-medium">{inv.invoice_number}</td>
                          <td className="px-5 py-3">{inv.customers?.name ?? 'Customer'}</td>
                          <td className="px-5 py-3">{formatDate(inv.due_date)}</td>
                          <td className="px-5 py-3 text-right tabular-nums">{formatMoney(inv.total_amount, inv.currency)}</td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold">{formatMoney(inv.balance_due, inv.currency)}</td>
                          <td className="px-5 py-3 font-semibold capitalize">
                            <span className={overdue ? 'text-red-700' : inv.status === 'paid' ? 'text-[#064E3B]' : 'text-amber-700'}>
                              {overdue ? 'Overdue' : inv.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right no-print">
                            {['issued', 'partially_paid'].includes(inv.status) && (
                              <button type="button" onClick={() => handleRecordPayment(inv)} className="text-[#064E3B] font-semibold hover:underline cursor-pointer">
                                Record Payment
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {mode === 'payables' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateExpense} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#080B09]">Record Outflow / Expense (Draft)</h2>
            <div className="grid sm:grid-cols-4 gap-3">
              <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <select value={expClass} onChange={(e) => setExpClass(e.target.value as ExpenseClassification)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm bg-white">
                <option value="operating_expense">Operating Expense</option>
                <option value="inventory_purchase">Inventory Purchase (Asset)</option>
                <option value="asset_acquisition">Fixed Asset Acquisition</option>
                <option value="prepayment">Prepayment (Asset)</option>
                <option value="loan_repayment">Loan Repayment (Liability)</option>
                <option value="owner_withdrawal">Owner Withdrawal (Equity)</option>
              </select>
              <input required type="number" step="0.01" min="0.01" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="Amount" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
              <input required type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer">
              Save Draft Outflow
            </button>
          </form>

          <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DDE4E0] font-display text-base font-bold text-[#080B09]">
              Recorded Outflows ({expenses.length}) &amp; Supplier Bills ({supplierBills.length})
            </div>
            {expenses.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5A6761]">No expenses or outflows recorded yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                  <tr>
                    <th className="px-5 py-3">Ref #</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Classification</th>
                    <th className="px-5 py-3">Description</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-5 py-3 font-mono font-medium">{ex.expense_number}</td>
                      <td className="px-5 py-3">{formatDate(ex.expense_date)}</td>
                      <td className="px-5 py-3">{getExpenseClassificationLabel(ex.classification)}</td>
                      <td className="px-5 py-3">{ex.description}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold">{formatMoney(ex.amount, ex.currency)}</td>
                      <td className="px-5 py-3 capitalize">{ex.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {mode === 'contacts' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateContact} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-base font-bold text-[#080B09]">Add Contact</h2>
              <div className="flex gap-1 bg-[#F2F5F3] p-1 rounded-lg">
                <button type="button" onClick={() => setContactType('customer')} className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${contactType === 'customer' ? 'bg-white text-[#080B09]' : 'text-[#5A6761]'}`}>Customer</button>
                <button type="button" onClick={() => setContactType('supplier')} className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${contactType === 'supplier' ? 'bg-white text-[#080B09]' : 'text-[#5A6761]'}`}>Supplier</button>
              </div>
            </div>
            <div className="grid sm:grid-cols-4 gap-3">
              <input required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Contact name *" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <input value={cCompany} onChange={(e) => setCCompany(e.target.value)} placeholder="Company name" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="Email" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
              <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="Phone" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] cursor-pointer">
              Save {contactType === 'customer' ? 'Customer' : 'Supplier'}
            </button>
          </form>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <h3 className="font-display text-sm font-bold text-[#080B09] mb-3">Customers ({customers.length})</h3>
              {customers.length === 0 ? <p className="text-xs text-[#5A6761]">No customers added yet.</p> : (
                <ul className="divide-y divide-[#EEF2F0] text-xs">
                  {customers.map((c) => (
                    <li key={c.id} className="py-2.5 flex justify-between">
                      <div>
                        <div className="font-semibold text-[#080B09]">{c.name}</div>
                        <div className="text-[#5A6761]">{c.company_name || c.email || '—'}</div>
                      </div>
                      <span className="text-[#4B5852]">{c.phone || '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <h3 className="font-display text-sm font-bold text-[#080B09] mb-3">Suppliers ({suppliers.length})</h3>
              {suppliers.length === 0 ? <p className="text-xs text-[#5A6761]">No suppliers added yet.</p> : (
                <ul className="divide-y divide-[#EEF2F0] text-xs">
                  {suppliers.map((s) => (
                    <li key={s.id} className="py-2.5 flex justify-between">
                      <div>
                        <div className="font-semibold text-[#080B09]">{s.name}</div>
                        <div className="text-[#5A6761]">{s.company_name || s.email || '—'}</div>
                      </div>
                      <span className="text-[#4B5852]">{s.phone || '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
