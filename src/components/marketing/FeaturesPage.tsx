import React from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckSquare,
  FileBarChart2,
  Landmark,
  LayoutDashboard,
  PlugZap,
  Receipt,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { PublicRoutePath } from '../../lib/marketing';

interface FeaturesPageProps {
  onNavigate: (path: PublicRoutePath) => void;
}

const FEATURE_CATEGORIES = [
  {
    icon: LayoutDashboard,
    title: 'Financial Command Centre',
    status: 'Available',
    summary:
      'A unified overview displaying revenue, operating expenses, net profit, cash balance, recent activities, and branch performance trends.',
    bullets: [
      'Real-time Apache ECharts visualisations with honest empty states',
      'Global workspace and branch scope filtering',
      'Notification bell for financial and subscription alerts',
      'Direct quick-ask triggers into the AI Financial Assistant',
    ],
  },
  {
    icon: BookOpen,
    title: 'Double-Entry Accounting',
    status: 'Available',
    summary:
      'Core accounting built on PostgreSQL NUMERIC(19, 4) decimal precision so every entry balances before posting.',
    bullets: [
      'Customisable Chart of Accounts with IFRS-aligned starter structure',
      'Asset, Liability, Equity, Revenue, COGS, and Expense classifications',
      'Open/closed accounting period management',
      'Zero fabricated opening balances on new workspaces',
    ],
  },
  {
    icon: FileBarChart2,
    title: 'General Ledger and Journals',
    status: 'Available',
    summary:
      'Structured journal entry creation backed by atomic database RPCs and immutability triggers.',
    bullets: [
      'Server-enforced debit = credit validation before posting',
      'Immutable posted journal records to preserve audit integrity',
      'Controlled reversal entries instead of destructive deletes',
      'Branch attribution on every journal line',
    ],
  },
  {
    icon: Landmark,
    title: 'Cash and Banking Management',
    status: 'Available',
    summary:
      'Manage bank accounts, petty cash, and Ghanaian mobile money classifications in one structured register.',
    bullets: [
      'MTN MoMo, Telecel Cash, AT Money, cash, and bank account types',
      'Atomic inter-account fund transfers logged to the ledger',
      'Live cash-and-bank balance aggregation per branch',
    ],
  },
  {
    icon: Receipt,
    title: 'Invoicing and Receivables',
    status: 'Available',
    summary:
      'Track customer sales invoices, due dates, partial payments, and overdue receivable exposure.',
    bullets: [
      'Customer directory linked directly to invoices',
      'Exclusive and inclusive tax calculation support',
      'Atomic payment recording that updates invoice balances and ledger',
      'Overdue invoice visibility and ageing buckets',
    ],
  },
  {
    icon: Wallet,
    title: 'Expenses and Payables',
    status: 'Available',
    summary:
      'Keep supplier bills, operating expenses, categories, and upcoming obligations clearly organised.',
    bullets: [
      'Supplier directory and bill status tracking',
      'Expense recording with branch and category attribution',
      'Accounts payable balance visibility and ageing reports',
    ],
  },
  {
    icon: CheckSquare,
    title: 'Payment Reconciliation',
    status: 'Available',
    summary:
      'Validate bank and mobile money CSV statements before reconciling balances.',
    bullets: [
      'Structured CSV parser that surfaces invalid rows instead of skipping silently',
      'Duplicate statement line detection',
      'Side-by-side cash and ledger account matching workflow',
    ],
  },
  {
    icon: BarChart3,
    title: 'Financial Reporting',
    status: 'Available',
    summary:
      'Generate clear, exportable financial statements directly from posted journal lines.',
    bullets: [
      'Profit & Loss Statement and Balance Sheet',
      'Trial Balance with inter-branch elimination on consolidated view',
      'AR/AP Ageing summaries',
      'Formula-safe CSV downloads for spreadsheets and auditors',
    ],
  },
  {
    icon: TrendingUp,
    title: 'Budgeting and Forecasting',
    status: 'Plan-Controlled',
    summary:
      'Compare financial budgets against actual ledger results where enabled on your subscription plan.',
    bullets: [
      'Fiscal-year budget tracking per workspace',
      'Plan entitlement gating handled centrally on backend and UI',
      'Clear upgrade prompts when unlocked on higher plans',
    ],
  },
  {
    icon: Building2,
    title: 'Multi-Branch Management',
    status: 'Plan-Controlled',
    summary:
      'Run multiple branches under one business entity while isolating operational performance and limits.',
    bullets: [
      'Server-enforced branch limits driven by active subscription plan',
      'Branch-level revenue and expense comparisons',
      'Consolidated view excluding inter-branch eliminations',
    ],
  },
  {
    icon: PlugZap,
    title: 'Business Operations & Integrations',
    status: 'Foundation',
    summary:
      'Secure webhook foundation and document storage supporting connected workflows.',
    bullets: [
      'Idempotent HMAC-SHA256 webhook endpoint for SamTill POS (requires secret)',
      'Private Supabase document storage bucket scoped by business',
      'Tax code configuration per business workspace',
    ],
  },
  {
    icon: Sparkles,
    title: 'AI Financial Intelligence',
    status: 'Available (Credits)',
    summary:
      'Ask natural-language questions about your posted ledger numbers and receive clear, structured plain-English briefings.',
    bullets: [
      'Strictly scoped to your authorised business and selected branch',
      'Formatted with bold headings and clear explanations—never raw markdown symbols',
      'Shared monthly AI credit pool with automatic refund on request failure',
      '80%, 90%, and 100% credit usage alerts',
    ],
  },
  {
    icon: ShieldCheck,
    title: 'User Permissions & Financial Controls',
    status: 'Available',
    summary:
      'Protect financial integrity with role permissions, database isolation, and immutable logs.',
    bullets: [
      'PostgreSQL Row Level Security isolating every tenant workspace',
      'Segregation-of-duties logic preventing unauthorized self-approval',
      'Immutable audit logs and subscription lifecycle event history',
      'Dedicated SamTeck Super Admin oversight dashboard keeping tenant ledgers private',
    ],
  },
];

export const FeaturesPage: React.FC<FeaturesPageProps> = ({ onNavigate }) => (
  <div className="bg-white">
    <section className="bg-[#032219] text-white py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl space-y-4">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Platform Features</div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
          Every core financial workflow, honestly documented
        </h1>
        <p className="text-base text-emerald-100/80 leading-relaxed max-w-2xl">
          Every capability listed below reflects actual modules implemented inside Business Finance OS—including plan
          entitlements and integration foundations clearly labelled where external credentials are required.
        </p>
      </div>
    </section>

    <section className="py-16 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {FEATURE_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <article
              key={cat.title}
              className="border border-[#DDE4E0] rounded-xl p-6 bg-white flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="h-10 w-10 rounded-lg bg-[#F2F5F3] border border-[#DDE4E0] flex items-center justify-center text-[#064E3B] shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-[#064E3B] bg-[#F2F5F3] border border-[#DDE4E0] px-2.5 py-0.5 rounded-md">
                    {cat.status}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-[#080B09]">{cat.title}</h2>
                <p className="text-sm text-[#4B5852] leading-relaxed">{cat.summary}</p>
                <ul className="space-y-2 pt-1 text-xs text-[#2A3731]">
                  {cat.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#0B7A53] shrink-0" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-14 rounded-2xl bg-[#F2F5F3] border border-[#DDE4E0] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-xl">
          <h2 className="font-display text-xl font-bold text-[#080B09]">See which features come with each plan</h2>
          <p className="text-sm text-[#4B5852]">
            Plan limits and feature access are driven directly from the live Business Finance OS entitlement engine.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] cursor-pointer"
          >
            <span>Compare Plans</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="px-5 py-2.5 rounded-lg border border-[#DDE4E0] bg-white text-[#080B09] text-sm font-semibold hover:bg-[#E9EFEC] cursor-pointer"
          >
            Get Started
          </button>
        </div>
      </div>
    </section>
  </div>
);
