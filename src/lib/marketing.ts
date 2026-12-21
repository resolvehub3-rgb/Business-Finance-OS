import type { AiActivityPricingRow, BillingCycle, SubscriptionPlan } from '../types/subscription';

export type PublicRoutePath =
  | '/'
  | '/features'
  | '/solutions'
  | '/pricing'
  | '/enterprise'
  | '/about'
  | '/contact'
  | '/faq'
  | '/login'
  | '/register'
  | '/legal/terms'
  | '/legal/privacy'
  | '/legal/billing'
  | '/legal/refunds'
  | '/app';

export interface PublicPlanRecord extends SubscriptionPlan {
  plan_features?: Array<{
    code: string;
    label: string;
    enabled: boolean;
    description: string | null;
  }>;
}

export interface PublicPlansResponse {
  available: boolean;
  plans: PublicPlanRecord[];
  activityPricing: AiActivityPricingRow[];
  paymentProviderConfigured: boolean;
  paymentProviderName: string;
  error?: string;
}

export interface PendingPlanSelection {
  planCode: string;
  billingCycle: BillingCycle;
}

const PLAN_STORAGE_KEY = 'bfos_pending_plan_selection';

export function savePendingPlanSelection(selection: PendingPlanSelection | null): void {
  try {
    if (!selection) {
      window.sessionStorage.removeItem(PLAN_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(selection));
    }
  } catch {
    // Ignore storage quota / privacy mode issues
  }
}

export function readPendingPlanSelection(): PendingPlanSelection | null {
  try {
    const raw = window.sessionStorage.getItem(PLAN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { planCode?: unknown; billingCycle?: unknown };
    if (typeof parsed.planCode === 'string' && (parsed.billingCycle === 'monthly' || parsed.billingCycle === 'annual')) {
      return { planCode: parsed.planCode.toLowerCase(), billingCycle: parsed.billingCycle };
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizePathname(pathname: string): PublicRoutePath {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  const valid: PublicRoutePath[] = [
    '/',
    '/features',
    '/solutions',
    '/pricing',
    '/enterprise',
    '/about',
    '/contact',
    '/faq',
    '/login',
    '/register',
    '/legal/terms',
    '/legal/privacy',
    '/legal/billing',
    '/legal/refunds',
    '/app',
  ];
  return valid.includes(clean as PublicRoutePath) ? (clean as PublicRoutePath) : '/';
}

export interface RouteSeo {
  title: string;
  description: string;
}

const ROUTE_SEO: Record<PublicRoutePath, RouteSeo> = {
  '/': {
    title: 'Business Finance OS — Financial Operating System | SamTeck Digital',
    description:
      'Take control of your business finances. Manage double-entry accounting, cash flow, invoicing, multi-branch reporting, and AI insights in one system.',
  },
  '/features': {
    title: 'Features — Accounting, Banking & AI | Business Finance OS',
    description:
      'Explore double-entry accounting, invoicing, bank reconciliation, financial reporting, multi-branch visibility, and AI financial intelligence.',
  },
  '/solutions': {
    title: 'Solutions by Business Type | Business Finance OS',
    description:
      'See how small, growing, retail, trading, service, and multi-branch businesses gain financial clarity with Business Finance OS.',
  },
  '/pricing': {
    title: 'Pricing & Plans — GHS Monthly & Annual | Business Finance OS',
    description:
      'Compare Starter, Growth, Professional, and Enterprise subscription plans for Business Finance OS with live limits and AI credit allowances.',
  },
  '/enterprise': {
    title: 'Enterprise Quotations & Custom Setup | Business Finance OS',
    description:
      'Request a custom Business Finance OS deployment with tailored branch limits, user governance, AI capacity, and dedicated support.',
  },
  '/about': {
    title: 'About Business Finance OS — Built by SamTeck Digital',
    description:
      'Learn why SamTeck Digital built Business Finance OS to help growing businesses run structured accounting and make smarter financial decisions.',
  },
  '/contact': {
    title: 'Contact SamTeck Digital | Business Finance OS',
    description:
      'Send an enquiry to the Business Finance OS team for onboarding questions, billing assistance, or business financial management discussions.',
  },
  '/faq': {
    title: 'Frequently Asked Questions | Business Finance OS',
    description:
      'Answers on registration, subscriptions, Moolre payments, AI credits, multi-branch tracking, data exports, and security.',
  },
  '/login': {
    title: 'Sign In — Business Finance OS Workspace',
    description: 'Sign in to access your authorized Business Finance OS workspace, financial reports, and ledger.',
  },
  '/register': {
    title: 'Get Started — Create Account | Business Finance OS',
    description: 'Register your Business Finance OS account, verify your email, set up your business workspace, and select a plan.',
  },
  '/legal/terms': {
    title: 'Terms of Service (Draft) | Business Finance OS',
    description: 'Draft terms governing access to and use of Business Finance OS provided by SamTeck Digital.',
  },
  '/legal/privacy': {
    title: 'Privacy Policy (Draft) | Business Finance OS',
    description: 'Draft privacy practices describing how Business Finance OS handles account, business, and enquiry information.',
  },
  '/legal/billing': {
    title: 'Subscription & Billing Policy (Draft) | Business Finance OS',
    description: 'Draft billing, renewal, grace period, AI credit reset, and payment verification policy for Business Finance OS.',
  },
  '/legal/refunds': {
    title: 'Cancellation & Refund Policy (Draft) | Business Finance OS',
    description: 'Draft cancellation, plan downgrade, and refund policy for Business Finance OS subscriptions.',
  },
  '/app': {
    title: 'Workspace — Business Finance OS',
    description: 'Authorized Business Finance OS workspace for accounting, cash flow, reporting, and administration.',
  },
};

export function applyPageSeo(path: PublicRoutePath): void {
  const seo = ROUTE_SEO[path] ?? ROUTE_SEO['/'];
  document.title = seo.title;

  const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
    let el = document.head.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', 'name', 'description', seo.description);
  setMeta('meta[property="og:title"]', 'property', 'og:title', seo.title);
  setMeta('meta[property="og:description"]', 'property', 'og:description', seo.description);
  setMeta('meta[property="og:url"]', 'property', 'og:url', `${window.location.origin}${path}`);
  setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', seo.title);
  setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', seo.description);

  let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', `${window.location.origin}${path}`);
}

export interface FaqEntry {
  question: string;
  answer: string;
  category: string;
}

export const FAQ_ENTRIES: FaqEntry[] = [
  {
    category: 'Platform',
    question: 'What is Business Finance OS?',
    answer:
      'Business Finance OS is an integrated financial management and business intelligence platform developed by SamTeck Digital. It combines double-entry accounting, cash and bank tracking, invoicing, expense management, financial reporting, multi-branch visibility, and ledger-grounded AI financial insights in one web application.',
  },
  {
    category: 'Platform',
    question: 'Who can use Business Finance OS?',
    answer:
      'It is built for small businesses, growing enterprises, retail and trading companies, service firms, and multi-branch organisations that want accurate financial records and structured reporting without stitching together disconnected spreadsheets.',
  },
  {
    category: 'Onboarding',
    question: 'How does registration work?',
    answer:
      'Start by creating your personal account with your full name, work email, phone number, and password, then verify your email address. After verification, the guided onboarding wizard sets up your business profile, currency, financial year, and initial branch, and takes you to plan selection and payment verification.',
  },
  {
    category: 'Billing',
    question: 'How do subscriptions work?',
    answer:
      'Business Finance OS offers four configurable plans: Starter, Growth, Professional, and Enterprise. Standard plans support monthly or annual billing in GHS, while Enterprise plans use custom quotations configured by SamTeck Digital. Plan features, branch limits, user limits, transaction limits, and AI credit allowances are enforced automatically on the backend.',
  },
  {
    category: 'Billing',
    question: 'Which payment methods are supported?',
    answer:
      'Online subscription billing is built to use Moolre (supporting Mobile Money and cards where enabled on the Moolre merchant account). When live Moolre credentials are not yet configured on a deployment, checkout creates a pending payment reference without simulating payment success, and a Super Admin can verify offline bank or mobile money transfers with mandatory evidence notes.',
  },
  {
    category: 'Operations',
    question: 'Can I manage multiple branches?',
    answer:
      'Yes, on plans whose branch limit allows more than one branch. Each branch tracks its own financial entries, revenue, and expenses while supporting consolidated reporting and inter-branch eliminations.',
  },
  {
    category: 'Operations',
    question: 'Can multiple employees use the system?',
    answer:
      'Yes. Each plan includes a configurable user limit, and Business Finance OS supports role-based permissions and segregation of duties so you can control who prepares, approves, and reviews financial records.',
  },
  {
    category: 'AI Intelligence',
    question: 'How does AI credit usage work?',
    answer:
      'AI credits belong to the business subscription and are shared across all authorised users in that workspace. Different activities—such as simple questions, explaining reports, comparing branches, or detailed cash-flow forecasting—consume configured credit amounts. Credits reset monthly even on annual plans, warning alerts trigger at 80%, 90%, and 100%, and failed AI requests automatically refund reserved credits.',
  },
  {
    category: 'Billing',
    question: 'Can I change my subscription plan later?',
    answer:
      'Yes. Upgrading calculates proration credit for the unused portion of your current billing period on the server. Downgrading is scheduled for your next renewal date and warns you if your current branches, users, or features exceed the target plan—without deleting any historical data.',
  },
  {
    category: 'Billing',
    question: 'What happens when my subscription expires?',
    answer:
      'When a renewal is due, reminders are surfaced before expiry. Unpaid subscriptions enter a configurable grace period (default 7 days). If still unpaid after the grace period, the workspace switches to read-only mode so existing financial records stay safe and exportable until you renew.',
  },
  {
    category: 'Data & Security',
    question: 'Can I export my financial data?',
    answer:
      'Yes. Financial statements, ledger summaries, audit views, and platform reports support formula-safe CSV export, and verified billing records support downloadable receipts. Read-only mode preserves access to your existing records and exports.',
  },
  {
    category: 'Platform',
    question: 'Is Business Finance OS a POS system?',
    answer:
      'No. Business Finance OS is a financial accounting, control, and intelligence system—not a point-of-sale terminal, core banking platform, or payroll processing engine. It includes a webhook foundation for connecting external inventory and POS systems such as SamTill POS.',
  },
  {
    category: 'Support',
    question: 'How can I contact support?',
    answer:
      'Use the Contact page for general onboarding, billing, or product questions, or submit an Enterprise enquiry for custom deployment quotations. Every submission is recorded directly in the SamTeck Digital administration queue with a tracking reference.',
  },
];

export const FORMAT_GHS = (amount: number | null | undefined, currency = 'GHS'): string => {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) {
    return 'Custom';
  }
  const symbol = currency.toUpperCase() === 'GHS' ? 'GH₵' : `${currency.toUpperCase()} `;
  return `${symbol}${Number(amount).toLocaleString('en-GH', {
    minimumFractionDigits: Number(amount) % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};
