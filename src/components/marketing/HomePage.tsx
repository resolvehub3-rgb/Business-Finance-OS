import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Landmark,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { FAQ_ENTRIES, FORMAT_GHS, type PublicPlanRecord, type PublicRoutePath } from '../../lib/marketing';

interface HomePageProps {
  plans: PublicPlanRecord[];
  plansLoading: boolean;
  onNavigate: (path: PublicRoutePath) => void;
  onSelectPlan: (planCode: string, cycle: 'monthly' | 'annual') => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  plans,
  plansLoading,
  onNavigate,
  onSelectPlan,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');

  const coreCapabilities = [
    {
      icon: BookOpen,
      title: 'Double-Entry Accounting',
      desc: 'Structured Chart of Accounts, General Ledger, balanced journals, accounting periods, and immutable posted entries.',
    },
    {
      icon: Landmark,
      title: 'Cash & Banking Control',
      desc: 'Track bank, cash, and mobile money accounts alongside statement validation and CSV reconciliation workflows.',
    },
    {
      icon: Receipt,
      title: 'Invoicing & Expenses',
      desc: 'Issue customer invoices, track supplier bills, log operating expenses, and keep receivables and payables organised.',
    },
    {
      icon: BarChart3,
      title: 'Reports & Analytics',
      desc: 'Real-time Profit & Loss, Balance Sheet, Trial Balance, and AR/AP ageing statements with formula-safe CSV exports.',
    },
    {
      icon: Building2,
      title: 'Multi-Branch Visibility',
      desc: 'Monitor revenue and expenses per branch, switch scopes effortlessly, and eliminate inter-branch transfers on consolidation.',
    },
    {
      icon: Sparkles,
      title: 'AI Financial Intelligence',
      desc: 'Ask clear business questions grounded strictly in your verified ledger data—with shared monthly AI credit tracking.',
    },
  ];

  const useCases = [
    {
      title: 'Small & Growing Businesses',
      desc: 'Replace scattered spreadsheets with structured double-entry records, reliable statements, and simple daily visibility.',
    },
    {
      title: 'Retail & Trading Operations',
      desc: 'Keep suppliers, sales invoices, cash accounts, and multi-outlet performance aligned under one financial ledger.',
    },
    {
      title: 'Service Businesses',
      desc: 'Monitor client receivables, overdue balances, project expenses, and net profit margins in real time.',
    },
    {
      title: 'Multi-Branch Leadership',
      desc: 'Compare branch performance side-by-side while enforcing role permissions and approval controls across teams.',
    },
  ];

  const workflowSteps = [
    {
      step: '01',
      title: 'Create Your Account',
      desc: 'Register with your work email and verify your address using secure authentication.',
    },
    {
      step: '02',
      title: 'Set Up Your Business',
      desc: 'Configure your legal entity, base currency, financial year, first branch, and optional IFRS-aligned Chart of Accounts.',
    },
    {
      step: '03',
      title: 'Choose a Plan & Pay',
      desc: 'Pick Starter, Growth, or Professional—or request an Enterprise quotation. Subscriptions activate only after verified payment.',
    },
    {
      step: '04',
      title: 'Run Smarter Finance',
      desc: 'Enter your command centre with plan entitlements, audit trails, live reports, and AI financial intelligence enabled.',
    },
  ];

  return (
    <div className="bg-white">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#032219] via-[#042F23] to-[#064E3B] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 lg:pt-22 lg:pb-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">
              <span>Business Finance OS · SamTeck Digital</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-white">
              Take Control of Your Business Finances. Make Smarter Decisions.
            </h1>

            <p className="text-base sm:text-lg text-emerald-100/85 leading-relaxed max-w-xl">
              Manage accounting, monitor cash flow, track business performance and gain intelligent financial insights
              with one powerful financial operating system.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#0B7A53] hover:bg-[#10A370] text-white text-sm font-semibold transition-colors cursor-pointer shadow-lg shadow-black/20"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/features')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-white/10 hover:bg-white/16 border border-white/20 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>Explore Features</span>
              </button>
            </div>

            <div className="pt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-emerald-100/75">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Double-entry PostgreSQL ledger
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Multi-branch ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Role-based security &amp; audit trail
              </span>
            </div>
          </div>

          {/* Framed Product Preview */}
          <div className="lg:col-span-6">
            <figure className="rounded-2xl border border-white/15 bg-[#032219]/60 p-2 sm:p-3 shadow-2xl shadow-black/35">
              <img
                src="/assets/aistudio/Business_Finance_OS_Dashboard_e74a80e4.png"
                alt="Business Finance OS Financial Overview dashboard preview"
                className="w-full h-auto rounded-xl border border-white/10"
              />
              <figcaption className="mt-2.5 text-center text-[11px] text-emerald-200/70">
                Illustrative interface preview — figures shown are conceptual, not live customer data.
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* 2. Trusted Financial Management Introduction */}
      <section className="py-16 sm:py-20 bg-[#F2F5F3] border-b border-[#DDE4E0]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09] tracking-tight">
            One platform. Complete financial visibility. Smarter business decisions.
          </h2>
          <p className="text-base text-[#4B5852] leading-relaxed">
            Built by SamTeck Digital, Business Finance OS gives owners, accountants, and management teams a single
            authoritative system for maintaining accurate records, supervising cash balances, comparing branch results,
            and understanding what the numbers actually mean.
          </p>
        </div>
      </section>

      {/* 3. Core Platform Capabilities */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">Core Capabilities</div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#080B09] tracking-tight">
              Built for disciplined financial operations
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/features')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer self-start md:self-auto"
          >
            <span>View all features</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {coreCapabilities.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white border border-[#DDE4E0] rounded-xl p-6 hover:border-[#064E3B]/40 transition-colors"
              >
                <div className="h-11 w-11 rounded-lg bg-[#F2F5F3] border border-[#DDE4E0] flex items-center justify-center text-[#064E3B] mb-4">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-base font-bold text-[#080B09]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#4B5852] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4–7. Deep-Dive Alternating Bands (Accounting, Cash/Banking, Invoicing, Reporting & Branches) */}
      <section className="py-16 sm:py-20 bg-[#F2F5F3] border-y border-[#DDE4E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20">
          {/* Accounting & Cash */}
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">
                Accounting &amp; Cash Control
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09] tracking-tight">
                Balanced books, bank accounts, and mobile money wallets together
              </h2>
              <p className="text-sm sm:text-base text-[#4B5852] leading-relaxed">
                Every journal entry is validated for double-entry accuracy and written atomically to PostgreSQL. Track
                operating cash, bank accounts, and Ghanaian mobile money classifications (MTN MoMo, Telecel Cash, AT
                Money) alongside CSV reconciliation checks that catch duplicate or invalid rows before posting.
              </p>
              <ul className="space-y-2.5 text-sm text-[#2A3731]">
                {[
                  'IFRS-aligned Chart of Accounts starter setup with zero fabricated balances',
                  'Immutable posted journal entries with structured reversal workflows',
                  'Inter-account transfers and cash-balance visibility by branch',
                  'Customer invoices, supplier bills, and operating expense tracking',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-[#0B7A53] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
              {[
                { icon: BookOpen, label: 'General Ledger', text: 'Atomic double-entry posting with strict decimal precision.' },
                { icon: Wallet, label: 'Payables & Expenses', text: 'Track supplier bills, approvals, due dates, and categories.' },
                { icon: FileText, label: 'Sales Invoicing', text: 'Issue clean invoices, manage customer balances, and log payments.' },
                { icon: Building2, label: 'Branch Scoping', text: 'Filter revenue, expenses, and ledgers by branch or group.' },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="bg-white border border-[#DDE4E0] rounded-xl p-5 space-y-2">
                    <Icon className="h-5 w-5 text-[#064E3B]" />
                    <div className="font-display text-sm font-bold text-[#080B09]">{card.label}</div>
                    <p className="text-xs text-[#4B5852] leading-relaxed">{card.text}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Governance & Reporting Preview */}
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1">
              <figure className="rounded-2xl border border-[#DDE4E0] bg-white p-2.5 shadow-sm">
                <img
                  src="/assets/aistudio/Business_Finance_OS_Dashboard_1_2d87eb52.png"
                  alt="Business Finance OS Platform oversight and reporting interface preview"
                  className="w-full h-auto rounded-xl border border-[#EEF2F0]"
                  loading="lazy"
                />
                <figcaption className="mt-2 text-center text-[11px] text-[#5A6761]">
                  Illustrative oversight &amp; analytics preview — sample layout only.
                </figcaption>
              </figure>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2 space-y-5">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">
                Reporting &amp; Multi-Branch Governance
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09] tracking-tight">
                Clear financial statements with administrative oversight
              </h2>
              <p className="text-sm sm:text-base text-[#4B5852] leading-relaxed">
                Generate Profit &amp; Loss, Balance Sheet, Trial Balance, and AR/AP Ageing reports straight from your
                posted ledger. Keep branch managers focused on their assigned locations while owners and administrators
                review consolidated performance and audit logs.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/features')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer"
              >
                <span>Explore reporting &amp; governance capabilities</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 8. AI Financial Intelligence Showcase */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#032219] text-white overflow-hidden grid lg:grid-cols-12 items-center border border-[#064E3B]">
          <div className="lg:col-span-7 p-8 sm:p-12 space-y-5">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">
              AI Financial Intelligence
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
              Ask plain-language questions about your real ledger numbers
            </h2>
            <p className="text-sm sm:text-base text-emerald-100/80 leading-relaxed max-w-xl">
              Every query is scoped strictly to your authorised business and selected branch. Receive clear, structured
              briefings explaining revenue, expenses, profitability, overdue invoices, and branch comparisons—with
              transparent shared monthly AI credit tracking.
            </p>
            <div className="grid sm:grid-cols-2 gap-3 pt-2 text-xs text-emerald-100/85">
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                “Which branch performed best and how do expenses compare?”
              </div>
              <div className="rounded-lg bg-white/8 border border-white/10 p-3">
                “Explain my revenue and net profit for the current period.”
              </div>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0B7A53] hover:bg-[#10A370] text-sm font-semibold text-white cursor-pointer"
              >
                <span>Start Using AI Intelligence</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 h-full flex items-center justify-center p-8 lg:p-10 bg-gradient-to-br from-[#042F23] to-[#064E3B]">
            <img
              src="/assets/aistudio/robot_db224d58.jpeg"
              alt="Business Finance OS AI Financial Assistant"
              className="w-full max-w-sm rounded-2xl border border-white/15 shadow-2xl object-cover"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* 9. Business Use Cases */}
      <section className="py-16 sm:py-20 bg-[#F2F5F3] border-y border-[#DDE4E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">Solutions</div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09]">
              Designed for businesses at every stage
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {useCases.map((uc) => (
              <div key={uc.title} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-2.5">
                <h3 className="font-display text-base font-bold text-[#080B09]">{uc.title}</h3>
                <p className="text-sm text-[#4B5852] leading-relaxed">{uc.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8">
            <button
              type="button"
              onClick={() => onNavigate('/solutions')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer"
            >
              <span>See all business solutions</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 10. How It Works */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">How It Works</div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09]">
            From sign-up to verified workspace in four clear steps
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {workflowSteps.map((s) => (
            <div key={s.step} className="border-t-2 border-[#064E3B] pt-5 space-y-2">
              <div className="font-mono text-xs font-bold text-[#0B7A53]">STEP {s.step}</div>
              <h3 className="font-display text-base font-bold text-[#080B09]">{s.title}</h3>
              <p className="text-sm text-[#4B5852] leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 11. Security & Financial Control */}
      <section className="py-16 bg-[#F2F5F3] border-y border-[#DDE4E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-6">
          {[
            {
              icon: ShieldCheck,
              title: 'Row-Level Workspace Isolation',
              desc: 'PostgreSQL RLS ensures every business workspace and branch sees only its authorised records—even when requests hit the API directly.',
            },
            {
              icon: Lock,
              title: 'Verified Billing & Entitlements',
              desc: 'Prices, upgrade proration, payment signatures, and resource limits are enforced strictly on the server and database, never trusted from the browser.',
            },
            {
              icon: Users,
              title: 'Segregation of Duties & Audit Trail',
              desc: 'Control user roles and approval workflows while preserving immutable audit logs and historical records even if a subscription enters read-only mode.',
            },
          ].map((sec) => {
            const Icon = sec.icon;
            return (
              <div key={sec.title} className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-3">
                <div className="h-10 w-10 rounded-lg bg-[#064E3B] text-white flex items-center justify-center">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-base font-bold text-[#080B09]">{sec.title}</h3>
                <p className="text-sm text-[#4B5852] leading-relaxed">{sec.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 12. Subscription Plan Preview (Live from /api/public/plans) */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="space-y-2 max-w-xl">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">Subscription Plans</div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09]">
              Transparent plans that grow with your business
            </h2>
          </div>

          <div className="inline-flex rounded-lg border border-[#DDE4E0] bg-[#F2F5F3] p-1 self-start">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingCycle === 'monthly' ? 'bg-white text-[#064E3B] shadow-sm' : 'text-[#4B5852]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingCycle === 'annual' ? 'bg-white text-[#064E3B] shadow-sm' : 'text-[#4B5852]'
              }`}
            >
              Annual
            </button>
          </div>
        </div>

        {plansLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 rounded-xl border border-[#DDE4E0] bg-[#F2F5F3]/60 animate-pulse" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <div className="rounded-xl border border-[#DDE4E0] bg-[#F2F5F3] p-8 text-center space-y-3">
            <p className="text-sm text-[#4B5852]">
              Live subscription pricing is loaded directly from the Business Finance OS database. Visit the Pricing page
              for full configuration details or contact SamTeck Digital.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/pricing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
            >
              <span>View Pricing Page</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {plans.map((plan) => {
              const price = billingCycle === 'annual' ? plan.annual_price : plan.monthly_price;
              const isHighlighted = plan.code === 'growth';
              const isEnterprise = plan.is_custom_price || price === null;
              return (
                <div
                  key={plan.id}
                  className={`rounded-xl border p-6 flex flex-col justify-between ${
                    isHighlighted
                      ? 'border-[#064E3B] bg-[#032219] text-white shadow-lg shadow-[#064E3B]/15'
                      : 'border-[#DDE4E0] bg-white text-[#080B09]'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <div className={`font-display text-lg font-bold ${isHighlighted ? 'text-white' : 'text-[#080B09]'}`}>
                        {plan.name}
                      </div>
                      <p className={`text-xs mt-1 ${isHighlighted ? 'text-emerald-100/75' : 'text-[#4B5852]'}`}>
                        {plan.description || 'Structured financial management.'}
                      </p>
                    </div>

                    <div className="font-display text-2xl font-extrabold tabular-nums">
                      {isEnterprise ? (
                        'Custom'
                      ) : (
                        <>
                          {FORMAT_GHS(price, plan.billing_currency)}
                          <span className={`text-xs font-medium ml-1 ${isHighlighted ? 'text-emerald-200/75' : 'text-[#5A6761]'}`}>
                            /{billingCycle === 'annual' ? 'year' : 'month'}
                          </span>
                        </>
                      )}
                    </div>

                    <ul className={`space-y-2 text-xs ${isHighlighted ? 'text-emerald-100/85' : 'text-[#37433D]'}`}>
                      <li className="flex items-center gap-2">
                        <Check className={`h-3.5 w-3.5 shrink-0 ${isHighlighted ? 'text-emerald-400' : 'text-[#0B7A53]'}`} />
                        <span>{plan.max_branches === null ? 'Custom branches' : `Up to ${plan.max_branches} branch${plan.max_branches === 1 ? '' : 'es'}`}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className={`h-3.5 w-3.5 shrink-0 ${isHighlighted ? 'text-emerald-400' : 'text-[#0B7A53]'}`} />
                        <span>{plan.max_users === null ? 'Custom users' : `Up to ${plan.max_users} user${plan.max_users === 1 ? '' : 's'}`}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className={`h-3.5 w-3.5 shrink-0 ${isHighlighted ? 'text-emerald-400' : 'text-[#0B7A53]'}`} />
                        <span>
                          {plan.monthly_ai_credits === null
                            ? 'Custom AI credits'
                            : `${plan.monthly_ai_credits.toLocaleString()} AI credits/mo`}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isEnterprise ? onNavigate('/enterprise') : onSelectPlan(plan.code, billingCycle)
                    }
                    className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-[#0B7A53] hover:bg-[#10A370] text-white'
                        : 'bg-[#064E3B] hover:bg-[#08634A] text-white'
                    }`}
                  >
                    {isEnterprise ? 'Request Quotation' : `Choose ${plan.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer"
          >
            <span>Compare all plan entitlements and limits</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 13. FAQ Preview */}
      <section className="py-16 sm:py-20 bg-[#F2F5F3] border-y border-[#DDE4E0]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B7A53]">FAQ</div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#080B09]">
              Common questions
            </h2>
          </div>

          <div className="space-y-3">
            {FAQ_ENTRIES.slice(0, 5).map((item, idx) => {
              const expanded = openFaq === idx;
              return (
                <div key={item.question} className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpenFaq(expanded ? null : idx)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <span className="font-display text-sm font-bold text-[#080B09]">{item.question}</span>
                    <ChevronDown className={`h-4 w-4 text-[#064E3B] shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                  {expanded && (
                    <div className="px-5 pb-4 text-sm text-[#4B5852] leading-relaxed border-t border-[#EEF2F0] pt-3">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => onNavigate('/faq')}
              className="text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer"
            >
              Read all frequently asked questions
            </button>
          </div>
        </div>
      </section>

      {/* 14. Final Registration CTA */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#064E3B] text-white px-6 py-14 sm:px-14 text-center space-y-5">
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight max-w-2xl mx-auto">
            Ready to bring structure and clarity to your business finances?
          </h2>
          <p className="text-sm sm:text-base text-emerald-100/85 max-w-xl mx-auto leading-relaxed">
            Create your account, set up your isolated business workspace, and select the plan that fits your team.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-white text-[#064E3B] text-sm font-bold hover:bg-[#F2F5F3] transition-colors cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg border border-white/25 text-white text-sm font-semibold hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>Talk to SamTeck Digital</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
