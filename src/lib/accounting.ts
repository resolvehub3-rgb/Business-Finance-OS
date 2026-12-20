/**
 * Pure, deterministic double-entry accounting & financial engine helpers.
 * Uses exact integer scaling (10^4 = 4 decimal places) matching PostgreSQL NUMERIC(19, 4)
 * to eliminate IEEE-754 floating-point drift in monetary calculations.
 *
 * NOTE: Authoritative posting and validation MUST still run inside PostgreSQL RPCs
 * (`post_journal_entry`, `reverse_journal_entry`, `record_invoice_payment`, etc.).
 */

import type { AccountType, JournalLineInput, NormalBalance } from '../types/domain';

const SCALE = 10_000;

export function toScaled(value: number | string): bigint {
  const raw = typeof value === 'number' ? value.toFixed(4) : String(value).trim();
  if (!raw) return 0n;
  const normalized = raw.replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid monetary value: "${value}"`);
  }
  const negative = normalized.startsWith('-');
  const abs = negative ? normalized.slice(1) : normalized;
  const [intPart, fracPart = ''] = abs.split('.');
  const paddedFrac = (fracPart + '0000').slice(0, 4);
  // Half-up rounding if > 4 decimals supplied
  let scaled = BigInt(intPart) * BigInt(SCALE) + BigInt(paddedFrac);
  if (fracPart.length > 4 && Number(fracPart[4]) >= 5) {
    scaled += 1n;
  }
  return negative ? -scaled : scaled;
}

export function fromScaled(scaled: bigint): number {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / BigInt(SCALE);
  const fracPart = (abs % BigInt(SCALE)).toString().padStart(4, '0');
  const num = Number(`${intPart}.${fracPart}`);
  return negative ? -num : num;
}

export function roundMoney(value: number | string): number {
  const scaled = toScaled(value);
  // Round to 2 decimal places (half-up)
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const cents = (abs + 50n) / 100n;
  const result = Number(cents) / 100;
  return negative ? -result : result;
}

export interface JournalValidationResult {
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  errors: string[];
}

export function validateJournalLines(lines: JournalLineInput[]): JournalValidationResult {
  const errors: string[] = [];
  if (lines.length < 2) {
    errors.push('A journal entry requires at least two lines (debit and credit).');
  }

  let totalDebitScaled = 0n;
  let totalCreditScaled = 0n;

  lines.forEach((line, idx) => {
    const label = `Line ${idx + 1}`;
    if (!line.account_id) {
      errors.push(`${label}: Account is required.`);
    }

    let dScaled = 0n;
    let cScaled = 0n;
    try {
      dScaled = toScaled(line.debit ?? 0);
      cScaled = toScaled(line.credit ?? 0);
    } catch {
      errors.push(`${label}: Invalid numeric debit or credit amount.`);
      return;
    }

    if (dScaled < 0n || cScaled < 0n) {
      errors.push(`${label}: Negative debit or credit values are not permitted.`);
    }
    if (dScaled > 0n && cScaled > 0n) {
      errors.push(`${label}: Enter either a debit or a credit, not both on one line.`);
    }
    if (dScaled === 0n && cScaled === 0n) {
      errors.push(`${label}: Amount must be greater than zero.`);
    }

    totalDebitScaled += dScaled;
    totalCreditScaled += cScaled;
  });

  const diffScaled = totalDebitScaled - totalCreditScaled;
  if (totalDebitScaled === 0n && totalCreditScaled === 0n && lines.length >= 2) {
    errors.push('Total journal value must be greater than zero.');
  } else if (diffScaled !== 0n) {
    errors.push(
      `Journal does not balance. Difference: ${fromScaled(diffScaled < 0n ? -diffScaled : diffScaled).toFixed(2)}.`
    );
  }

  return {
    valid: errors.length === 0,
    totalDebit: fromScaled(totalDebitScaled),
    totalCredit: fromScaled(totalCreditScaled),
    difference: fromScaled(diffScaled),
    errors,
  };
}

export function getNormalBalanceForType(type: AccountType): NormalBalance {
  return type === 'asset' || type === 'cogs' || type === 'expense' ? 'debit' : 'credit';
}

export function computeAccountBalance(
  normalBalance: NormalBalance,
  debitTotal: number,
  creditTotal: number
): number {
  const d = toScaled(debitTotal);
  const c = toScaled(creditTotal);
  const bal = normalBalance === 'debit' ? d - c : c - d;
  return fromScaled(bal);
}

export interface InvoiceLineCalcInput {
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  taxRatePercent?: number;
  taxInclusive?: boolean;
}

export interface InvoiceLineCalcResult {
  grossAmount: number;
  netAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export function calculateInvoiceLine(input: InvoiceLineCalcInput): InvoiceLineCalcResult {
  const qtyScaled = toScaled(input.quantity);
  const priceScaled = toScaled(input.unitPrice);
  const discountScaled = toScaled(input.discountAmount ?? 0);
  const rateScaled = toScaled(input.taxRatePercent ?? 0);

  const grossScaled = (qtyScaled * priceScaled) / BigInt(SCALE);
  const afterDiscountScaled = grossScaled > discountScaled ? grossScaled - discountScaled : 0n;

  if (rateScaled <= 0n) {
    const net = roundMoney(fromScaled(afterDiscountScaled));
    return { grossAmount: roundMoney(fromScaled(grossScaled)), netAmount: net, taxAmount: 0, lineTotal: net };
  }

  if (input.taxInclusive) {
    // tax = amount * (rate / (100 + rate))
    const divisor = BigInt(100 * SCALE) + rateScaled;
    const taxScaled = (afterDiscountScaled * rateScaled) / divisor;
    const netScaled = afterDiscountScaled - taxScaled;
    return {
      grossAmount: roundMoney(fromScaled(grossScaled)),
      netAmount: roundMoney(fromScaled(netScaled)),
      taxAmount: roundMoney(fromScaled(taxScaled)),
      lineTotal: roundMoney(fromScaled(afterDiscountScaled)),
    };
  }

  const taxScaled = (afterDiscountScaled * rateScaled) / BigInt(100 * SCALE);
  const totalScaled = afterDiscountScaled + taxScaled;
  return {
    grossAmount: roundMoney(fromScaled(grossScaled)),
    netAmount: roundMoney(fromScaled(afterDiscountScaled)),
    taxAmount: roundMoney(fromScaled(taxScaled)),
    lineTotal: roundMoney(fromScaled(totalScaled)),
  };
}

export function calculateCurrencyConversion(
  amount: number,
  exchangeRate: number
): number {
  if (exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }
  const aScaled = toScaled(amount);
  const rScaled = toScaled(exchangeRate);
  return roundMoney(fromScaled((aScaled * rScaled) / BigInt(SCALE)));
}

export type AgeingBucket = 'current' | '1_30' | '31_60' | '61_90' | '90_plus';

export function getAgeingBucket(dueDate: string, asOfDate: string): AgeingBucket {
  const due = new Date(`${dueDate.slice(0, 10)}T00:00:00Z`).getTime();
  const asOf = new Date(`${asOfDate.slice(0, 10)}T00:00:00Z`).getTime();
  const diffDays = Math.floor((asOf - due) / 86_400_000);
  if (diffDays <= 0) return 'current';
  if (diffDays <= 30) return '1_30';
  if (diffDays <= 60) return '31_60';
  if (diffDays <= 90) return '61_90';
  return '90_plus';
}

export function isInvoiceOverdue(status: string, dueDate: string, balanceDue: number, todayIso: string): boolean {
  if (!['issued', 'partially_paid'].includes(status)) return false;
  if (balanceDue <= 0) return false;
  return dueDate.slice(0, 10) < todayIso.slice(0, 10);
}

export function canApproveTransaction(params: {
  hasApprovePermission: boolean;
  enforceSegregationOfDuties: boolean;
  requestedByUserId: string;
  currentUserId: string;
}): { allowed: boolean; reason?: string } {
  if (!params.hasApprovePermission) {
    return { allowed: false, reason: 'You do not have permission to approve transactions.' };
  }
  if (params.enforceSegregationOfDuties && params.requestedByUserId === params.currentUserId) {
    return {
      allowed: false,
      reason: 'Segregation of duties prevents approving a transaction you submitted.',
    };
  }
  return { allowed: true };
}

export interface StatementLineDraft {
  lineDate: string;
  description: string;
  reference: string;
  amount: number;
  balance: number | null;
  fingerprint: string;
}

export interface StatementParseResult {
  validLines: StatementLineDraft[];
  errors: Array<{ row: number; message: string; raw: string }>;
  duplicateCount: number;
}

function splitCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Strict CSV bank/Mobile Money statement parser.
 * Never silently discards invalid rows; reports every error with row number.
 */
export function parseBankStatementCsv(csvText: string): StatementParseResult {
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      validLines: [],
      errors: [{ row: 1, message: 'CSV must contain a header row and at least one transaction row.', raw: '' }],
      duplicateCount: 0,
    };
  }

  const headers = splitCsvRow(rawLines[0]).map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const descIdx = headers.findIndex((h) => h.includes('desc') || h.includes('narration') || h.includes('detail'));
  const refIdx = headers.findIndex((h) => h.includes('ref'));
  const amountIdx = headers.findIndex((h) => h === 'amount' || h.includes('amount'));
  const debitIdx = headers.findIndex((h) => h.includes('debit') || h.includes('withdraw'));
  const creditIdx = headers.findIndex((h) => h.includes('credit') || h.includes('deposit'));
  const balanceIdx = headers.findIndex((h) => h.includes('balance'));

  if (dateIdx === -1 || descIdx === -1 || (amountIdx === -1 && debitIdx === -1 && creditIdx === -1)) {
    return {
      validLines: [],
      errors: [
        {
          row: 1,
          message: 'CSV requires date, description, and amount (or debit/credit) columns.',
          raw: rawLines[0],
        },
      ],
      duplicateCount: 0,
    };
  }

  const seenFingerprints = new Set<string>();
  const validLines: StatementLineDraft[] = [];
  const errors: Array<{ row: number; message: string; raw: string }> = [];
  let duplicateCount = 0;

  for (let i = 1; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const rowNum = i + 1;
    const cols = splitCsvRow(raw);
    const dateVal = cols[dateIdx] ?? '';
    const descVal = cols[descIdx] ?? '';
    const refVal = refIdx >= 0 ? cols[refIdx] ?? '' : '';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      errors.push({ row: rowNum, message: `Invalid date "${dateVal}". Use YYYY-MM-DD format.`, raw });
      continue;
    }
    if (!descVal) {
      errors.push({ row: rowNum, message: 'Description is required.', raw });
      continue;
    }

    let amountVal = NaN;
    if (amountIdx >= 0 && cols[amountIdx]) {
      amountVal = Number(cols[amountIdx].replace(/,/g, ''));
    } else {
      const dr = debitIdx >= 0 && cols[debitIdx] ? Number(cols[debitIdx].replace(/,/g, '')) : 0;
      const cr = creditIdx >= 0 && cols[creditIdx] ? Number(cols[creditIdx].replace(/,/g, '')) : 0;
      if (Number.isNaN(dr) || Number.isNaN(cr)) {
        errors.push({ row: rowNum, message: 'Invalid debit or credit number.', raw });
        continue;
      }
      amountVal = cr - dr;
    }

    if (Number.isNaN(amountVal) || amountVal === 0) {
      errors.push({ row: rowNum, message: 'Transaction amount must be a valid non-zero number.', raw });
      continue;
    }

    const balanceVal =
      balanceIdx >= 0 && cols[balanceIdx]
        ? Number(cols[balanceIdx].replace(/,/g, ''))
        : null;
    if (balanceVal !== null && Number.isNaN(balanceVal)) {
      errors.push({ row: rowNum, message: 'Invalid balance number.', raw });
      continue;
    }

    const roundedAmount = roundMoney(amountVal);
    const fingerprint = `${dateVal}|${roundedAmount.toFixed(2)}|${descVal.toLowerCase()}|${refVal.toLowerCase()}`;
    if (seenFingerprints.has(fingerprint)) {
      duplicateCount++;
      continue;
    }
    seenFingerprints.add(fingerprint);

    validLines.push({
      lineDate: dateVal,
      description: descVal,
      reference: refVal,
      amount: roundedAmount,
      balance: balanceVal !== null ? roundMoney(balanceVal) : null,
      fingerprint,
    });
  }

  return { validLines, errors, duplicateCount };
}

export interface TrialBalanceLineInput {
  accountId: string;
  code: string;
  name: string;
  accountType: AccountType;
  normalBalance: NormalBalance;
  debit: number;
  credit: number;
  isInterBranchElimination?: boolean;
}

export interface TrialBalanceSummary {
  rows: Array<{
    accountId: string;
    code: string;
    name: string;
    accountType: AccountType;
    debitTotal: number;
    creditTotal: number;
    balance: number;
  }>;
  totalDebits: number;
  totalCredits: number;
  isBalanced: boolean;
}

export function buildTrialBalance(
  lines: TrialBalanceLineInput[],
  options?: { consolidateBranches?: boolean }
): TrialBalanceSummary {
  const map = new Map<
    string,
    {
      accountId: string;
      code: string;
      name: string;
      accountType: AccountType;
      normalBalance: NormalBalance;
      debitScaled: bigint;
      creditScaled: bigint;
    }
  >();

  for (const line of lines) {
    // Eliminate inter-branch clearing movements during consolidated reporting
    if (options?.consolidateBranches && line.isInterBranchElimination) {
      continue;
    }
    const existing = map.get(line.accountId);
    const d = toScaled(line.debit);
    const c = toScaled(line.credit);
    if (existing) {
      existing.debitScaled += d;
      existing.creditScaled += c;
    } else {
      map.set(line.accountId, {
        accountId: line.accountId,
        code: line.code,
        name: line.name,
        accountType: line.accountType,
        normalBalance: line.normalBalance,
        debitScaled: d,
        creditScaled: c,
      });
    }
  }

  let totalDebitScaled = 0n;
  let totalCreditScaled = 0n;

  const rows = Array.from(map.values())
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((entry) => {
      totalDebitScaled += entry.debitScaled;
      totalCreditScaled += entry.creditScaled;
      const balanceScaled =
        entry.normalBalance === 'debit'
          ? entry.debitScaled - entry.creditScaled
          : entry.creditScaled - entry.debitScaled;
      return {
        accountId: entry.accountId,
        code: entry.code,
        name: entry.name,
        accountType: entry.accountType,
        debitTotal: fromScaled(entry.debitScaled),
        creditTotal: fromScaled(entry.creditScaled),
        balance: fromScaled(balanceScaled),
      };
    });

  return {
    rows,
    totalDebits: fromScaled(totalDebitScaled),
    totalCredits: fromScaled(totalCreditScaled),
    isBalanced: totalDebitScaled === totalCreditScaled,
  };
}
