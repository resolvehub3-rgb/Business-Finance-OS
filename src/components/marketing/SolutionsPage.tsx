import React from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Compass,
  Info,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { PublicRoutePath } from '../../lib/marketing';

interface SolutionsPageProps {
  onNavigate: (path: PublicRoutePath) => void;
}

const AUDIENCES = [
  {
    icon: Compass,
    title: 'Small Businesses',
    challenge: 'Operating from notebooks, WhatsApp receipts, and unverified spreadsheets makes it hard to know true profit.',
    solution:
      'Start cleanly with an IFRS-aligned Chart of Accounts, simple invoice and expense recording, live Profit & Loss, and a clear cash balance.',
  },
  {
    icon: TrendingUp,
    title: 'Growing Businesses',
    challenge: 'Rising transaction volume increases the risk of missed supplier bills, late customer collections, and manual errors.',
    solution:
      'Move to balanced double-entry accounting, AR/AP ageing visibility, CSV reconciliation checks, budgets, and AI financial analysis.',
  },
  {
    icon: Store,
    title: 'Retail & Trading Businesses',
    challenge: 'Tracking multiple suppliers, credit customers, bank transfers, and mobile money collections across outlets.',
    solution:
      'Keep cash, bank, MTN MoMo, Telecel Cash, and AT Money accounts organised, track payables and receivables, and connect external POS feeds via webhook.',
  },
  {
    icon: Briefcase,
    title: 'Service Businesses',
    challenge: 'Understanding which expenses erode margins and following up on overdue client invoices promptly.',
    solution:
      'Issue structured invoices, record payments atomically against customer balances, inspect expense categories, and query the AI assistant for margin insights.',
  },
  {
    icon: Building2,
    title: 'Multi-Branch Businesses',
    challenge: 'Managers struggle to compare outlet performance accurately or prevent inter-branch transfers from skewing group revenue.',
    solution:
      'Scope dashboards, journals, and AI queries by branch—while consolidated reports automatically apply inter-branch eliminations.',
  },
  {
    icon: Users,
    title: 'Business Owners & Management Teams',
    challenge: 'Delegating financial entry without losing oversight, approval controls, or audit accountability.',
    solution:
      'Use role-based permissions, immutable audit trails, posted journal locking, and plain-English AI financial briefings shared across your workspace.',
  },
];

export const SolutionsPage: React.FC<SolutionsPageProps> = ({ onNavigate }) => (
  <div className="bg-white">
    <section className="bg-[#032219] text-white py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Solutions</div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight max-w-3xl">
          Financial control built around how real businesses operate
        </h1>
        <p className="text-base text-emerald-100/80 max-w-2xl leading-relaxed">
          Whether you are moving off spreadsheets or overseeing several branches, Business Finance OS brings structure
          and clarity without overwhelming your team.
        </p>
      </div>
    </section>

    <section className="py-16 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {AUDIENCES.map((a) => {
          const Icon = a.icon;
          return (
            <div key={a.title} className="border border-[#DDE4E0] rounded-xl p-6 space-y-4 bg-white">
              <div className="h-11 w-11 rounded-lg bg-[#064E3B] text-white flex items-center justify-center">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-bold text-[#080B09]">{a.title}</h2>
              <div className="space-y-2 text-sm">
                <div>
                  <span className="font-semibold text-[#080B09]">Challenge: </span>
                  <span className="text-[#4B5852]">{a.challenge}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#064E3B]">How it helps: </span>
                  <span className="text-[#37433D]">{a.solution}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scope Transparency Note */}
      <div className="rounded-xl border border-[#DDE4E0] bg-[#F2F5F3] p-6 flex items-start gap-3">
        <Info className="h-5 w-5 text-[#064E3B] shrink-0 mt-0.5" />
        <div className="text-sm text-[#37433D] leading-relaxed">
          <strong className="text-[#080B09]">Clear product scope:</strong> Business Finance OS is a financial accounting,
          reporting, and intelligence platform. It is not a point-of-sale checkout terminal, core banking system, or
          payroll processing service. Retail and trading businesses can connect supported POS systems through our
          webhook foundation.
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DDE4E0] pt-8">
        <div>
          <h2 className="font-display text-xl font-bold text-[#080B09]">Need tailored limits or multi-entity governance?</h2>
          <p className="text-sm text-[#4B5852] mt-1">Talk with SamTeck Digital about an Enterprise configuration.</p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/enterprise')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] cursor-pointer"
          >
            <span>Enterprise Enquiry</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="px-5 py-2.5 rounded-lg border border-[#DDE4E0] text-[#080B09] text-sm font-semibold hover:bg-[#F2F5F3] cursor-pointer"
          >
            View Pricing
          </button>
        </div>
      </div>
    </section>
  </div>
);
