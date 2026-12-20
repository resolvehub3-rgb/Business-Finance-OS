export const CURRENCY_OPTIONS = [
  { code: 'GHS', symbol: 'GH₵', label: 'Ghanaian Cedi (GHS)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
  { code: 'NGN', symbol: '₦', label: 'Nigerian Naira (NGN)' },
  { code: 'KES', symbol: 'KSh', label: 'Kenyan Shilling (KES)' },
  { code: 'ZAR', symbol: 'R', label: 'South African Rand (ZAR)' },
  { code: 'XOF', symbol: 'CFA', label: 'West African CFA (XOF)' },
] as const;

export const COUNTRY_OPTIONS = [
  { code: 'GH', name: 'Ghana', defaultCurrency: 'GHS', defaultTimeZone: 'Africa/Accra' },
  { code: 'NG', name: 'Nigeria', defaultCurrency: 'NGN', defaultTimeZone: 'Africa/Lagos' },
  { code: 'KE', name: 'Kenya', defaultCurrency: 'KES', defaultTimeZone: 'Africa/Nairobi' },
  { code: 'ZA', name: 'South Africa', defaultCurrency: 'ZAR', defaultTimeZone: 'Africa/Johannesburg' },
  { code: 'GB', name: 'United Kingdom', defaultCurrency: 'GBP', defaultTimeZone: 'Europe/London' },
  { code: 'US', name: 'United States', defaultCurrency: 'USD', defaultTimeZone: 'America/New_York' },
  { code: 'OTHER', name: 'Other International Market', defaultCurrency: 'USD', defaultTimeZone: 'UTC' },
] as const;

export const INDUSTRY_OPTIONS = [
  'Retail & Trade',
  'Wholesale & Distribution',
  'Professional Services',
  'Hospitality & Food',
  'Manufacturing',
  'Construction & Real Estate',
  'Technology & Software',
  'Healthcare & Pharmacy',
  'Logistics & Transport',
  'Education',
  'Agriculture & Agribusiness',
  'Other',
] as const;

export function getCurrencySymbol(code: string): string {
  const match = CURRENCY_OPTIONS.find((c) => c.code === code.toUpperCase());
  return match ? match.symbol : `${code.toUpperCase()} `;
}

export function formatMoney(amount: number | string | null | undefined, currency = 'GHS'): string {
  const numeric = Number(amount ?? 0);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  const symbol = getCurrencySymbol(currency);
  return safe < 0 ? `-${symbol} ${formatted}` : `${symbol} ${formatted}`;
}

export function formatCompactMoney(amount: number, currency = 'GHS'): string {
  const symbol = getCurrencySymbol(currency);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${symbol} ${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${symbol} ${(abs / 1_000).toFixed(1)}K`;
  return formatMoney(amount, currency);
}

export function formatDate(dateStr: string | null | undefined, timeZone?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: dateStr.includes('T') ? timeZone : 'UTC',
  }).format(parsed);
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  // Neutralize formula injection in spreadsheet applications
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getExpenseClassificationLabel(classification: string): string {
  const map: Record<string, string> = {
    operating_expense: 'Operating Expense',
    inventory_purchase: 'Inventory Purchase (Asset)',
    asset_acquisition: 'Fixed Asset Acquisition',
    prepayment: 'Prepayment (Asset)',
    loan_repayment: 'Loan Repayment (Liability)',
    owner_withdrawal: 'Owner Withdrawal (Equity)',
  };
  return map[classification] ?? classification;
}

export function getFinancialAccountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    cash: 'Cash on Hand',
    petty_cash: 'Petty Cash',
    bank: 'Bank Account',
    mtn_momo: 'MTN Mobile Money',
    telecel_cash: 'Telecel Cash',
    at_money: 'AT Money',
    other: 'Other Account',
  };
  return map[type] ?? type;
}
