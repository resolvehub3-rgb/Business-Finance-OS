import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrialBalance,
  calculateCurrencyConversion,
  calculateInvoiceLine,
  canApproveTransaction,
  computeAccountBalance,
  fromScaled,
  getAgeingBucket,
  isInvoiceOverdue,
  parseBankStatementCsv,
  toScaled,
  validateJournalLines,
} from './accounting';

test('exact decimal scaling avoids floating point drift', () => {
  const sum = toScaled('0.10') + toScaled('0.20');
  assert.equal(fromScaled(sum), 0.3);
  assert.equal(fromScaled(toScaled('1250.3355') + toScaled('0.6645')), 1251);
});

test('validateJournalLines accepts balanced double-entry journals', () => {
  const result = validateJournalLines([
    { account_id: 'acc-cash', debit: '1500.50', credit: '0' },
    { account_id: 'acc-rev', debit: '0', credit: '1000.20' },
    { account_id: 'acc-tax', debit: '0', credit: '500.30' },
  ]);
  assert.equal(result.valid, true);
  assert.equal(result.totalDebit, 1500.5);
  assert.equal(result.totalCredit, 1500.5);
  assert.equal(result.difference, 0);
  assert.equal(result.errors.length, 0);
});

test('validateJournalLines rejects unbalanced, negative, and dual-sided lines', () => {
  const unbalanced = validateJournalLines([
    { account_id: 'a', debit: 100, credit: 0 },
    { account_id: 'b', debit: 0, credit: 99.5 },
  ]);
  assert.equal(unbalanced.valid, false);
  assert.equal(unbalanced.difference, 0.5);

  const dualSided = validateJournalLines([
    { account_id: 'a', debit: 50, credit: 50 },
    { account_id: 'b', debit: 0, credit: 0 },
  ]);
  assert.equal(dualSided.valid, false);
  assert.ok(dualSided.errors.length >= 2);
});

test('calculateInvoiceLine handles exclusive and inclusive tax accurately', () => {
  const excl = calculateInvoiceLine({
    quantity: 2,
    unitPrice: 100,
    discountAmount: 20,
    taxRatePercent: 15,
    taxInclusive: false,
  });
  assert.equal(excl.grossAmount, 200);
  assert.equal(excl.netAmount, 180);
  assert.equal(excl.taxAmount, 27);
  assert.equal(excl.lineTotal, 207);

  const incl = calculateInvoiceLine({
    quantity: 1,
    unitPrice: 115,
    taxRatePercent: 15,
    taxInclusive: true,
  });
  assert.equal(incl.netAmount, 100);
  assert.equal(incl.taxAmount, 15);
  assert.equal(incl.lineTotal, 115);
});

test('currency conversion preserves deterministic rounding', () => {
  assert.equal(calculateCurrencyConversion(100, 15.235), 1523.5);
  assert.throws(() => calculateCurrencyConversion(100, 0));
});

test('account normal balance calculations', () => {
  assert.equal(computeAccountBalance('debit', 5000, 1200), 3800);
  assert.equal(computeAccountBalance('credit', 500, 3000), 2500);
});

test('ageing buckets and overdue evaluation', () => {
  assert.equal(getAgeingBucket('2026-12-25', '2026-12-20'), 'current');
  assert.equal(getAgeingBucket('2026-12-01', '2026-12-20'), '1_30');
  assert.equal(getAgeingBucket('2026-11-01', '2026-12-20'), '31_60');
  assert.equal(getAgeingBucket('2026-10-01', '2026-12-20'), '61_90');
  assert.equal(getAgeingBucket('2026-08-01', '2026-12-20'), '90_plus');

  assert.equal(isInvoiceOverdue('issued', '2026-12-01', 250, '2026-12-20'), true);
  assert.equal(isInvoiceOverdue('paid', '2026-12-01', 0, '2026-12-20'), false);
  assert.equal(isInvoiceOverdue('draft', '2026-12-01', 250, '2026-12-20'), false);
});

test('segregation of duties blocks self-approval when enabled', () => {
  const blocked = canApproveTransaction({
    hasApprovePermission: true,
    enforceSegregationOfDuties: true,
    requestedByUserId: 'user-1',
    currentUserId: 'user-1',
  });
  assert.equal(blocked.allowed, false);

  const allowed = canApproveTransaction({
    hasApprovePermission: true,
    enforceSegregationOfDuties: true,
    requestedByUserId: 'user-1',
    currentUserId: 'user-2',
  });
  assert.equal(allowed.allowed, true);
});

test('parseBankStatementCsv surfaces invalid rows and duplicates without dropping silently', () => {
  const csv = [
    'Date,Description,Reference,Amount,Balance',
    '2026-12-01,MTN MoMo Collection,REF-101,1200.50,5200.50',
    '2026-12-01,MTN MoMo Collection,REF-101,1200.50,5200.50',
    'invalid-date,Bad Row,REF-102,50,5250.50',
    '2026-12-02,Bank Charge,REF-103,-15.00,5185.50',
  ].join('\n');

  const res = parseBankStatementCsv(csv);
  assert.equal(res.validLines.length, 2);
  assert.equal(res.duplicateCount, 1);
  assert.equal(res.errors.length, 1);
  assert.equal(res.errors[0].row, 4);
});

test('buildTrialBalance reconciles and eliminates inter-branch movements when consolidated', () => {
  const tb = buildTrialBalance(
    [
      { accountId: '1', code: '1000', name: 'Cash', accountType: 'asset', normalBalance: 'debit', debit: 1000, credit: 0 },
      { accountId: '2', code: '4000', name: 'Revenue', accountType: 'revenue', normalBalance: 'credit', debit: 0, credit: 1000 },
      { accountId: '3', code: '2900', name: 'Inter-Branch Clearing', accountType: 'liability', normalBalance: 'credit', debit: 500, credit: 0, isInterBranchElimination: true },
      { accountId: '4', code: '1020', name: 'Branch Bank', accountType: 'asset', normalBalance: 'debit', debit: 0, credit: 500, isInterBranchElimination: true },
    ],
    { consolidateBranches: true }
  );

  assert.equal(tb.isBalanced, true);
  assert.equal(tb.totalDebits, 1000);
  assert.equal(tb.totalCredits, 1000);
  assert.equal(tb.rows.length, 2);
});
