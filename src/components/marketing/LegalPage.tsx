import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { PublicRoutePath } from '../../lib/marketing';

export type LegalDocKind = 'terms' | 'privacy' | 'billing' | 'refunds';

interface LegalPageProps {
  kind: LegalDocKind;
  onNavigate: (path: PublicRoutePath) => void;
}

const LEGAL_DOCS: Record<
  LegalDocKind,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  terms: {
    title: 'Terms of Service',
    subtitle: 'Draft terms governing access to Business Finance OS by SamTeck Digital.',
    sections: [
      {
        heading: '1. Platform Scope',
        body: 'Business Finance OS is a web-based accounting, financial reporting, multi-branch visibility, and AI financial intelligence platform operated by SamTeck Digital. It does not operate as a bank, licensed financial advisor, point-of-sale terminal, or payroll processor.',
      },
      {
        heading: '2. Accounts & Workspace Responsibility',
        body: 'Users must provide accurate registration information, verify their email address, and protect account credentials. Business owners and authorised administrators are responsible for the accuracy of journal entries, tax classifications, documents, and team permissions inside their workspace.',
      },
      {
        heading: '3. Acceptable Use & Isolation',
        body: 'Customers may not attempt to bypass subscription entitlements, circumvent database isolation rules, submit automated spam through public forms, or interfere with platform availability.',
      },
      {
        heading: '4. AI Financial Intelligence Notice',
        body: 'AI responses summarise the posted financial data available inside your authorised workspace scope. AI outputs are informational aids and do not constitute formal audit, legal, or tax advice.',
      },
      {
        heading: '5. Legal Review Notice',
        body: 'Jurisdiction, governing law, liability caps, and indemnification clauses must undergo final review by qualified legal counsel prior to commercial publication.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Draft explanation of how Business Finance OS handles account, business, and enquiry data.',
    sections: [
      {
        heading: '1. Data Collected',
        body: 'When you register or submit an enquiry, the platform stores account identity details (name, email, phone), business workspace configuration, financial records you enter, subscription/payment references, AI usage metadata, and Contact or Enterprise enquiry submissions.',
      },
      {
        heading: '2. Tenant Isolation',
        body: 'Financial records are isolated per business workspace using PostgreSQL Row Level Security. SamTeck Super Admin views platform health, business metadata, subscriptions, and enquiries without modifying customer ledgers.',
      },
      {
        heading: '3. Payment & Third-Party Processing',
        body: 'Online subscription billing connects to Moolre when configured. Secret credentials are kept strictly server-side, and payment confirmation relies on server-side status verification and signed webhooks. AI queries are processed via the configured server-side Gemini API integration.',
      },
      {
        heading: '4. Retention & Legal Review',
        body: 'Historical financial records are preserved even if a subscription enters read-only mode. Specific retention schedules, data subject rights timelines, and statutory disclosures require final legal review for your operating jurisdictions.',
      },
    ],
  },
  billing: {
    title: 'Subscription & Billing Policy',
    subtitle: 'Draft billing, entitlement, AI credit reset, and payment verification policy.',
    sections: [
      {
        heading: '1. Configurable Plans & Billing Cycles',
        body: 'Active plans (Starter, Growth, Professional, and custom Enterprise arrangements), prices, limits, and features are stored centrally in the subscription database and displayed live on the Pricing page.',
      },
      {
        heading: '2. Verified Payment Activation',
        body: 'Subscriptions activate or renew only after verified payment confirmation from the configured payment gateway (Moolre) or controlled offline verification by an authorised Super Admin with recorded evidence. Browser redirects alone never activate a plan.',
      },
      {
        heading: '3. AI Credit Allowance',
        body: 'AI credits belong to the business subscription and are shared among authorised users. Monthly allowances reset each billing month even for annual subscriptions. Credits consumed by failed AI requests are refunded automatically.',
      },
      {
        heading: '4. Renewal, Grace Period & Read-Only Mode',
        body: 'Renewal notices are issued ahead of expiry. Unpaid subscriptions transition through a configurable grace period (default 7 days). If still unpaid after grace expiry, the workspace becomes read-only while keeping existing records intact and exportable.',
      },
    ],
  },
  refunds: {
    title: 'Cancellation & Refund Policy',
    subtitle: 'Draft policy for cancelling renewals, downgrading plans, and refund enquiries.',
    sections: [
      {
        heading: '1. Cancelling Renewal',
        body: 'Workspace owners may cancel automatic renewal from the Subscription & Billing page. Access remains active until the end of the current paid period, after which the workspace transitions to read-only mode without deleting historical financial data.',
      },
      {
        heading: '2. Upgrades & Downgrades',
        body: 'Plan upgrades apply server-calculated proration credit for unused time remaining in the current billing period. Downgrades take effect at the next renewal date and warn if active branches, users, or features exceed the target plan.',
      },
      {
        heading: '3. Duplicate Payments & Refunds',
        body: 'Verified duplicate charges or erroneous verified billing transactions should be reported through the Contact page with the payment reference. Refund eligibility windows and statutory consumer terms require final legal review prior to publication.',
      },
    ],
  },
};

export const LegalPage: React.FC<LegalPageProps> = ({ kind, onNavigate }) => {
  const doc = LEGAL_DOCS[kind];

  return (
    <div className="bg-white">
      <section className="bg-[#032219] text-white py-14 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Legal (Draft)</div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">{doc.title}</h1>
          <p className="text-sm sm:text-base text-emerald-100/80">{doc.subtitle}</p>
        </div>
      </section>

      <section className="py-14 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-2.5 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            <strong>Draft Policy Notice:</strong> This policy reflects the actual technical behavior of Business Finance
            OS. Terms relating to jurisdiction, liability, statutory tax compliance, and refund windows require final
            legal review before commercial publication.
          </span>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {([
            ['terms', '/legal/terms', 'Terms of Service'],
            ['privacy', '/legal/privacy', 'Privacy Policy'],
            ['billing', '/legal/billing', 'Subscription & Billing'],
            ['refunds', '/legal/refunds', 'Cancellation & Refunds'],
          ] as Array<[LegalDocKind, PublicRoutePath, string]>).map(([k, path, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => onNavigate(path)}
              className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                k === kind
                  ? 'bg-[#064E3B] text-white border-[#064E3B]'
                  : 'bg-[#F2F5F3] text-[#37433D] border-[#DDE4E0] hover:bg-[#E9EFEC]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-6">
          {doc.sections.map((s) => (
            <section key={s.heading} className="border-b border-[#EEF2F0] pb-6 last:border-0 space-y-2">
              <h2 className="font-display text-lg font-bold text-[#080B09]">{s.heading}</h2>
              <p className="text-sm text-[#4B5852] leading-relaxed">{s.body}</p>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
};
