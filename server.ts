import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { isAiConfigured, runFinancialIntelligenceQuery, type ScopedFinancialContext } from './server/aiService.ts';
import {
  getAiActivityCreditCost,
  getPaymentProviderConfig,
  initializeMoolreCheckout,
  resolveServerEntitlements,
  verifyMoolreSignature,
  verifyMoolreTransaction,
} from './server/subscriptionService.ts';
import {
  calculateUpgradeProration,
  classifyAiActivity,
  getDowngradeWarnings,
} from './src/lib/entitlements.ts';
import type { AiActivityCode, BillingCycle, EntitlementSnapshot, SubscriptionPlan } from './src/types/subscription.ts';

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const PORT = Number(readCliArg('--port') || process.env.PORT) || 3000;
const HOST = readCliArg('--host') || '0.0.0.0';
const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false, // Required for AI Studio preview iframe
  })
);

const allowedOrigins = new Set(
  [
    process.env.APP_URL?.trim(),
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
  ].filter((v): v is string => Boolean(v))
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      try {
        if (allowedOrigins.has(origin) || /\.run\.app$/i.test(new URL(origin).hostname)) {
          return callback(null, true);
        }
      } catch {
        return callback(null, false);
      }
      return callback(null, false);
    },
    credentials: false,
  })
);

app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  })
);

// Simple in-memory sliding window rate limiter for sensitive routes
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const configured = Boolean(url && anonKey && /^https:\/\/.+/i.test(url));
  return { url, anonKey, serviceRoleKey, configured };
}

function getUserScopedSupabase(accessToken: string) {
  const { url, anonKey, configured } = getSupabaseEnv();
  if (!configured) return null;
  return createClient(url, anonKey, {
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getAdminSupabase() {
  const { url, serviceRoleKey } = getSupabaseEnv();
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Public runtime configuration (NEVER exposes service role key, Gemini key, payment secret, or webhook secrets)
app.get('/api/config/public', (_req, res) => {
  const sb = getSupabaseEnv();
  const pay = getPaymentProviderConfig();
  res.json({
    supabaseConfigured: sb.configured,
    supabaseUrl: sb.configured ? sb.url : null,
    supabaseAnonKey: sb.configured ? sb.anonKey : null,
    supabaseServiceRoleConfigured: Boolean(sb.serviceRoleKey),
    aiConfigured: isAiConfigured(),
    samtillWebhookConfigured: Boolean(process.env.SAMTILL_WEBHOOK_SECRET?.trim()),
    paymentProviderConfigured: pay.configured,
    paymentProviderName: pay.providerName,
  });
});

// Liveness health check
app.get('/api/health', (_req, res) => {
  const sb = getSupabaseEnv();
  res.json({
    status: 'ok',
    supabaseConfigured: sb.configured,
    aiConfigured: isAiConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Serve actual SQL migration files from /supabase/migrations for review/copying
const ALLOWED_MIGRATIONS: Array<{ name: string; title: string }> = [
  { name: '0001_core_schema.sql', title: 'Core Relational Schema' },
  { name: '0002_accounting_engine_rpc.sql', title: 'Accounting Engine RPCs & Triggers' },
  { name: '0003_rls_policies.sql', title: 'Row Level Security (RLS) Policies' },
  { name: '0004_storage_realtime.sql', title: 'Private Storage & Realtime' },
  { name: '0005_platform_admin_rls.sql', title: 'Platform Admin RLS Policies' },
  { name: '0006_subscription_entitlement_billing.sql', title: 'Subscriptions, Entitlements, Payments & AI Credits' },
  { name: '0007_marketing_enquiries.sql', title: 'Marketing & Enterprise Enquiries' },
];

app.get('/api/migrations', (_req, res) => {
  const baseDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const results = ALLOWED_MIGRATIONS.map((entry) => {
    const resolved = path.resolve(baseDir, entry.name);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      return { name: entry.name, title: entry.title, sql: '-- Migration file not found.' };
    }
    return {
      name: entry.name,
      title: entry.title,
      sql: fs.readFileSync(resolved, 'utf8'),
    };
  });
  res.json({ migrations: results });
});

// ============================================================
// PUBLIC MARKETING ENDPOINTS (read-only live plans + enquiries)
// ============================================================
app.get('/api/public/plans', async (_req, res) => {
  const payCfg = getPaymentProviderConfig();
  const adminClient = getAdminSupabase();
  if (!adminClient) {
    res.status(503).json({
      available: false,
      plans: [],
      activityPricing: [],
      paymentProviderConfigured: payCfg.configured,
      paymentProviderName: payCfg.providerName,
      error: 'Live pricing service requires SUPABASE_SERVICE_ROLE_KEY.',
    });
    return;
  }

  try {
    const [plansRes, featuresRes, pricingRes] = await Promise.all([
      adminClient
        .from('subscription_plans')
        .select(
          'id, code, name, description, billing_currency, monthly_price, annual_price, max_users, max_branches, max_transactions_monthly, max_ai_requests_monthly, monthly_ai_credits, storage_limit_mb, is_custom_price, grace_period_days, tier_rank, features, is_active, sort_order'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      adminClient
        .from('plan_features')
        .select('plan_id, feature_code, feature_label, enabled, description'),
      adminClient
        .from('ai_activity_pricing')
        .select('activity_code, display_name, description, credits_cost, is_active')
        .eq('is_active', true)
        .order('credits_cost', { ascending: true }),
    ]);

    if (plansRes.error) {
      const errCode = (plansRes.error as { code?: string }).code ?? '';
      const errMsg = plansRes.error.message ?? '';
      const isLegacySchema =
        errCode === '42703' ||
        errCode === 'PGRST204' ||
        /does not exist|schema cache/i.test(errMsg);

      if (isLegacySchema) {
        // Fallback for databases still on migrations 0001–0005 (before 0006_subscription_entitlement_billing.sql)
        const legacyRes = await adminClient
          .from('subscription_plans')
          .select(
            'id, code, name, description, billing_currency, monthly_price, annual_price, max_users, max_branches, max_ai_requests_monthly, storage_limit_mb, features, is_active, sort_order'
          )
          .eq('is_active', true)
          .order('sort_order', { ascending: true });

        if (!legacyRes.error) {
          const legacyPlans = (legacyRes.data ?? []).map((p, idx) => ({
            ...p,
            max_transactions_monthly: null,
            monthly_ai_credits: p.max_ai_requests_monthly ?? null,
            is_custom_price: p.monthly_price === null && p.annual_price === null,
            grace_period_days: 7,
            tier_rank: Number.isFinite(Number(p.sort_order)) ? Number(p.sort_order) : idx,
            features: (p.features && typeof p.features === 'object' ? p.features : {}) as Record<string, boolean>,
            plan_features: [],
          }));

          res.json({
            available: legacyPlans.length > 0,
            plans: legacyPlans,
            activityPricing: [],
            paymentProviderConfigured: payCfg.configured,
            paymentProviderName: payCfg.providerName,
            ...(legacyPlans.length === 0
              ? {
                  error:
                    'Subscription plans are currently being finalized. Please contact SamTeck Digital for current pricing.',
                }
              : {}),
          });
          return;
        }
      }

      console.error('[GET /api/public/plans] Database error:', errMsg);
      res.status(200).json({
        available: false,
        plans: [],
        activityPricing: [],
        paymentProviderConfigured: payCfg.configured,
        paymentProviderName: payCfg.providerName,
        error: 'Subscription plans are currently being finalized. Please contact SamTeck Digital for current pricing.',
      });
      return;
    }

    const featuresByPlan = new Map<string, Record<string, boolean>>();
    const labelsByPlan = new Map<string, Array<{ code: string; label: string; enabled: boolean; description: string | null }>>();
    for (const row of featuresRes.error ? [] : (featuresRes.data ?? [])) {
      const pid = String(row.plan_id);
      const map = featuresByPlan.get(pid) ?? {};
      map[String(row.feature_code)] = Boolean(row.enabled);
      featuresByPlan.set(pid, map);

      const list = labelsByPlan.get(pid) ?? [];
      list.push({
        code: String(row.feature_code),
        label: String(row.feature_label || row.feature_code),
        enabled: Boolean(row.enabled),
        description: row.description ? String(row.description) : null,
      });
      labelsByPlan.set(pid, list);
    }

    const plans = (plansRes.data ?? []).map((p) => {
      const baseFeatures = (p.features && typeof p.features === 'object' ? p.features : {}) as Record<string, boolean>;
      const relFeatures = featuresByPlan.get(String(p.id)) ?? {};
      return {
        ...p,
        features: { ...baseFeatures, ...relFeatures },
        plan_features: labelsByPlan.get(String(p.id)) ?? [],
      };
    });

    res.json({
      available: true,
      plans,
      activityPricing: pricingRes.error ? [] : (pricingRes.data ?? []),
      paymentProviderConfigured: payCfg.configured,
      paymentProviderName: payCfg.providerName,
    });
  } catch (err) {
    console.error('Public plans lookup failed:', err);
    res.status(500).json({
      available: false,
      plans: [],
      activityPricing: [],
      paymentProviderConfigured: payCfg.configured,
      paymentProviderName: payCfg.providerName,
      error: 'Unable to load live subscription plans right now.',
    });
  }
});

// Simple sliding-window in-memory rate limiter for public enquiry submissions
const enquiryRateHits = new Map<string, number[]>();
const ENQUIRY_WINDOW_MS = 10 * 60 * 1000;
const ENQUIRY_MAX_PER_WINDOW = 8;

function checkEnquiryRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (enquiryRateHits.get(ip) ?? []).filter((ts) => now - ts < ENQUIRY_WINDOW_MS);
  if (prev.length >= ENQUIRY_MAX_PER_WINDOW) {
    enquiryRateHits.set(ip, prev);
    return false;
  }
  prev.push(now);
  enquiryRateHits.set(ip, prev);
  if (enquiryRateHits.size > 5000) {
    for (const [k, v] of enquiryRateHits.entries()) {
      if (v.every((ts) => now - ts >= ENQUIRY_WINDOW_MS)) enquiryRateHits.delete(k);
    }
  }
  return true;
}

const publicEnquirySchema = z.object({
  enquiryType: z.enum(['contact', 'enterprise']).default('contact'),
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  businessName: z.string().trim().max(160).optional().nullable(),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  phone: z.string().trim().max(40).optional().nullable(),
  subject: z.string().trim().max(180).optional().nullable(),
  industry: z.string().trim().max(120).optional().nullable(),
  estimatedBranches: z.coerce.number().int().min(0).max(10000).optional().nullable(),
  estimatedUsers: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  requirements: z.string().trim().max(1500).optional().nullable(),
  message: z.string().trim().min(10, 'Please provide at least 10 characters describing your enquiry.').max(4000),
  sourcePath: z.string().trim().max(120).optional(),
  websiteUrl: z.string().max(200).optional(), // Honeypot spam trap
});

app.post('/api/public/enquiries', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkEnquiryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many submissions. Please wait a few minutes and try again.' });
    return;
  }

  const parsed = publicEnquirySchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Please check the form fields and try again.';
    res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
    return;
  }

  // Silently discard obvious automated bot submissions hitting the hidden honeypot field
  if (parsed.data.websiteUrl && parsed.data.websiteUrl.trim().length > 0) {
    res.status(400).json({ error: 'Unable to submit enquiry. Please reload the page and try again.' });
    return;
  }

  const adminClient = getAdminSupabase();
  if (!adminClient) {
    res.status(503).json({ error: 'Enquiry submission service is temporarily unavailable.' });
    return;
  }

  try {
    const { data, error } = await adminClient
      .from('marketing_enquiries')
      .insert({
        enquiry_type: parsed.data.enquiryType,
        full_name: parsed.data.fullName,
        business_name: parsed.data.businessName || null,
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone || null,
        subject: parsed.data.subject || (parsed.data.enquiryType === 'enterprise' ? 'Enterprise Quotation Request' : null),
        industry: parsed.data.industry || null,
        estimated_branches: parsed.data.estimatedBranches ?? null,
        estimated_users: parsed.data.estimatedUsers ?? null,
        requirements: parsed.data.requirements || null,
        message: parsed.data.message,
        source_path: parsed.data.sourcePath || (parsed.data.enquiryType === 'enterprise' ? '/enterprise' : '/contact'),
        status: 'new',
      })
      .select('id, created_at')
      .single();

    if (error || !data) {
      const missingTable = error?.message?.includes('marketing_enquiries') || error?.code === '42P01';
      res.status(missingTable ? 503 : 500).json({
        error: missingTable
          ? 'Enquiry storage is not initialized yet. Please apply migration 0007_marketing_enquiries.sql in Supabase.'
          : 'Could not save your enquiry. Please try again later.',
      });
      return;
    }

    res.status(201).json({
      ok: true,
      id: data.id,
      reference: `ENQ-${String(data.id).slice(0, 8).toUpperCase()}`,
      createdAt: data.created_at,
    });
  } catch (err) {
    console.error('Public enquiry error:', err);
    res.status(500).json({ error: 'An unexpected error occurred while submitting your enquiry.' });
  }
});

// Authenticated, RLS-scoped AI Financial Intelligence Assistant
const aiChatSchema = z.object({
  businessId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  periodLabel: z.string().min(1).max(60).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  question: z.string().min(2).max(1000),
  requestId: z.string().min(8).max(100).optional(),
  activityType: z
    .enum([
      'simple_question',
      'explain_report',
      'revenue_expense_analysis',
      'compare_branches',
      'detailed_financial_analysis',
      'cash_flow_forecasting',
      'comprehensive_performance',
    ])
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(1500),
      })
    )
    .max(6)
    .optional(),
});

app.post('/api/ai/chat', async (req, res) => {
  const sbEnv = getSupabaseEnv();
  if (!sbEnv.configured) {
    res.status(503).json({ error: 'Supabase backend is not configured yet.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token is required.' });
    return;
  }
  const token = authHeader.slice(7).trim();

  if (!checkRateLimit(`ai:${token.slice(-16)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute before asking another question.' });
    return;
  }

  const parsed = aiChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request payload.', details: parsed.error.flatten() });
    return;
  }

  const userClient = getUserScopedSupabase(token);
  if (!userClient) {
    res.status(503).json({ error: 'Unable to initialize Supabase client.' });
    return;
  }

  const { data: authData, error: authErr } = await userClient.auth.getUser(token);
  if (authErr || !authData.user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  const { businessId, branchId, periodLabel, startDate, endDate, question, history, requestId, activityType } = parsed.data;

  try {
    // RLS ensures the user can ONLY read authorized business & branch records
    const { data: business, error: bizErr } = await userClient
      .from('businesses')
      .select('id, name, base_currency')
      .eq('id', businessId)
      .single();

    if (bizErr || !business) {
      res.status(403).json({ error: 'Access denied for this business workspace.' });
      return;
    }

    let branchScopeLabel = 'All Authorized Branches (Consolidated)';
    if (branchId) {
      const { data: br } = await userClient
        .from('branches')
        .select('name, code')
        .eq('id', branchId)
        .eq('business_id', businessId)
        .single();
      if (!br) {
        res.status(403).json({ error: 'Access denied for this branch.' });
        return;
      }
      branchScopeLabel = `${br.name} (${br.code})`;
    }

    // Fetch authoritative ledger lines through RLS
    let entryQuery = userClient
      .from('journal_entries')
      .select('id, entry_date, is_inter_branch_elimination, branch_id, branches(name)')
      .eq('business_id', businessId)
      .eq('status', 'posted');

    if (branchId) entryQuery = entryQuery.eq('branch_id', branchId);
    if (startDate) entryQuery = entryQuery.gte('entry_date', startDate);
    if (endDate) entryQuery = entryQuery.lte('entry_date', endDate);

    const { data: postedEntries } = await entryQuery;
    const entryIds = (postedEntries ?? [])
      .filter((e) => branchId || !e.is_inter_branch_elimination)
      .map((e) => e.id);

    let revenue = 0;
    let cogs = 0;
    let operatingExpenses = 0;
    let cashAndBankBalance = 0;
    let accountsReceivable = 0;
    let accountsPayable = 0;
    const expenseMap = new Map<string, number>();
    const branchMap = new Map<string, { revenue: number; expenses: number }>();

    if (entryIds.length > 0) {
      const { data: lines } = await userClient
        .from('journal_lines')
        .select('debit, credit, branch_id, chart_of_accounts(code, name, account_type), branches(name)')
        .in('journal_entry_id', entryIds);

      for (const line of lines ?? []) {
        const acct = Array.isArray(line.chart_of_accounts)
          ? line.chart_of_accounts[0]
          : line.chart_of_accounts;
        const br = Array.isArray(line.branches) ? line.branches[0] : line.branches;
        if (!acct) continue;

        const debit = Number(line.debit ?? 0);
        const credit = Number(line.credit ?? 0);
        const bName = br?.name ?? 'Unknown Branch';
        const bAgg = branchMap.get(bName) ?? { revenue: 0, expenses: 0 };

        if (acct.account_type === 'revenue') {
          const delta = credit - debit;
          revenue += delta;
          bAgg.revenue += delta;
        } else if (acct.account_type === 'cogs') {
          const delta = debit - credit;
          cogs += delta;
          bAgg.expenses += delta;
        } else if (acct.account_type === 'expense') {
          const delta = debit - credit;
          operatingExpenses += delta;
          bAgg.expenses += delta;
          expenseMap.set(acct.name, (expenseMap.get(acct.name) ?? 0) + delta);
        } else if (acct.account_type === 'asset' && ['1000', '1010', '1020', '1030'].includes(acct.code)) {
          cashAndBankBalance += debit - credit;
        } else if (acct.account_type === 'asset' && acct.code === '1100') {
          accountsReceivable += debit - credit;
        } else if (acct.account_type === 'liability' && acct.code === '2000') {
          accountsPayable += credit - debit;
        }
        branchMap.set(bName, bAgg);
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    let invQuery = userClient
      .from('invoices')
      .select('balance_due, due_date, status')
      .eq('business_id', businessId)
      .in('status', ['issued', 'partially_paid']);
    if (branchId) invQuery = invQuery.eq('branch_id', branchId);
    const { data: openInvoices } = await invQuery;
    const overdueInvoices = (openInvoices ?? []).filter((i) => i.due_date < todayIso && Number(i.balance_due) > 0);

    let billQuery = userClient
      .from('supplier_bills')
      .select('balance_due, due_date, status')
      .eq('business_id', businessId)
      .in('status', ['approved', 'partially_paid']);
    if (branchId) billQuery = billQuery.eq('branch_id', branchId);
    const { data: openBills } = await billQuery;

    const incompleteDataNotes: string[] = [];
    if (entryIds.length === 0) {
      incompleteDataNotes.push('No posted journal entries exist for the selected business, branch, and period.');
    }

    const context: ScopedFinancialContext = {
      businessName: business.name,
      baseCurrency: business.base_currency,
      branchScopeLabel,
      periodLabel: periodLabel ?? 'All Posted Dates',
      revenue: Number(revenue.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit: Number((revenue - cogs).toFixed(2)),
      operatingExpenses: Number(operatingExpenses.toFixed(2)),
      netProfit: Number((revenue - cogs - operatingExpenses).toFixed(2)),
      cashAndBankBalance: Number(cashAndBankBalance.toFixed(2)),
      accountsReceivable: Number(accountsReceivable.toFixed(2)),
      accountsPayable: Number(accountsPayable.toFixed(2)),
      overdueInvoiceCount: overdueInvoices.length,
      overdueInvoiceTotal: Number(
        overdueInvoices.reduce((s, i) => s + Number(i.balance_due ?? 0), 0).toFixed(2)
      ),
      upcomingBillCount: (openBills ?? []).length,
      upcomingBillTotal: Number(
        (openBills ?? []).reduce((s, b) => s + Number(b.balance_due ?? 0), 0).toFixed(2)
      ),
      postedJournalCount: entryIds.length,
      expenseBreakdown: Array.from(expenseMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([category, amount]) => ({ category, amount: Number(amount.toFixed(2)) })),
      branchBreakdown: Array.from(branchMap.entries()).map(([branchName, vals]) => ({
        branchName,
        revenue: Number(vals.revenue.toFixed(2)),
        expenses: Number(vals.expenses.toFixed(2)),
      })),
      incompleteDataNotes,
    };

    const adminClient = getAdminSupabase();
    if (!adminClient) {
      res.status(503).json({
        error: 'Server-side billing verification requires SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    // 1. Central Entitlement & AI Credit Reservation BEFORE calling Gemini
    const effectiveActivity: AiActivityCode = activityType ?? classifyAiActivity(question);
    const creditCost = await getAiActivityCreditCost(adminClient, effectiveActivity);
    const effectiveRequestId = requestId ?? crypto.randomUUID();

    const entitlements = await resolveServerEntitlements(adminClient, businessId);
    if (entitlements.status !== 'no_subscription' && !entitlements.aiAllowed) {
      res.status(402).json({
        error:
          entitlements.readOnlyMode
            ? 'Your subscription is currently read-only. Renew your plan to resume AI Financial Intelligence.'
            : 'AI Financial Intelligence is not enabled on your current plan. Please upgrade to continue.',
        code: 'AI_ENTITLEMENT_DENIED',
        entitlements,
      });
      return;
    }

    const { data: reserveRaw, error: reserveErr } = await adminClient.rpc('reserve_ai_credits', {
      p_business_id: businessId,
      p_user_id: authData.user.id,
      p_request_id: effectiveRequestId,
      p_activity_type: effectiveActivity,
      p_credits: creditCost,
    });

    if (reserveErr) {
      console.error('AI credit reservation error:', reserveErr);
      res.status(503).json({
        error:
          reserveErr.message?.includes('reserve_ai_credits')
            ? 'Please run migration 0006_subscription_entitlement_billing.sql in Supabase SQL Editor to enable AI credits.'
            : 'Unable to verify AI credit balance right now.',
      });
      return;
    }

    const reserve = (reserveRaw ?? {}) as {
      ok?: boolean;
      error?: string;
      message?: string;
      available_credits?: number;
      required_credits?: number;
      cycle_end?: string;
    };

    if (!reserve.ok) {
      res.status(402).json({
        error: reserve.message || 'Monthly AI credits are exhausted for this billing cycle.',
        code: reserve.error || 'INSUFFICIENT_CREDITS',
        availableCredits: reserve.available_credits ?? 0,
        requiredCredits: reserve.required_credits ?? creditCost,
        cycleEnd: reserve.cycle_end ?? null,
      });
      return;
    }

    // 2. Execute AI request and atomically finalize OR refund reserved credits
    try {
      const result = await runFinancialIntelligenceQuery({ question, context, history });

      const { data: finalized } = await adminClient.rpc('finalize_ai_credits', {
        p_business_id: businessId,
        p_user_id: authData.user.id,
        p_request_id: effectiveRequestId,
        p_activity_type: effectiveActivity,
        p_credits: creditCost,
        p_model: result.model,
        p_prompt_summary: question.slice(0, 180),
        p_input_tokens: result.inputTokens,
        p_output_tokens: result.outputTokens,
        p_provider_cost_usd: 0,
        p_branch_id: branchId ?? null,
      });

      res.json({
        answer: result.answer,
        structured: result.structured,
        model: result.model,
        creditsUsed: creditCost,
        activityType: effectiveActivity,
        requestId: effectiveRequestId,
        creditStatus: finalized ?? null,
        scope: {
          businessName: business.name,
          baseCurrency: business.base_currency,
          branchScopeLabel,
          periodLabel: context.periodLabel,
          postedJournalCount: entryIds.length,
        },
      });
    } catch (aiErr) {
      await adminClient.rpc('refund_ai_credits', {
        p_business_id: businessId,
        p_user_id: authData.user.id,
        p_request_id: effectiveRequestId,
        p_activity_type: effectiveActivity,
        p_credits: creditCost,
        p_reason: aiErr instanceof Error ? aiErr.message : 'AI provider execution failed.',
      });
      throw aiErr;
    }
  } catch (error) {
    console.error('AI financial query error:', error);
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Unable to process financial intelligence query.',
    });
  }
});

// ============================================================
// SUBSCRIPTION, ENTITLEMENT, BILLING & PAYMENT API ROUTES
// ============================================================

async function authenticateBearer(req: express.Request, res: express.Response) {
  const sbEnv = getSupabaseEnv();
  if (!sbEnv.configured) {
    res.status(503).json({ error: 'Supabase backend is not configured.' });
    return null;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token is required.' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  const userClient = getUserScopedSupabase(token);
  const adminClient = getAdminSupabase();
  if (!userClient || !adminClient) {
    res.status(503).json({ error: 'Server database client is unavailable.' });
    return null;
  }
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return null;
  }
  return { user: data.user, userClient, adminClient };
}

async function verifyBusinessAccess(
  userClient: ReturnType<typeof getUserScopedSupabase>,
  businessId: string
): Promise<boolean> {
  if (!userClient) return false;
  const { data } = await userClient.from('businesses').select('id').eq('id', businessId).maybeSingle();
  return Boolean(data);
}

async function verifyPlatformAdmin(adminClient: ReturnType<typeof getAdminSupabase>, userId: string): Promise<boolean> {
  if (!adminClient) return false;
  const { data } = await adminClient.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();
  return Boolean(data);
}

// 1. Authoritative entitlements + plans + billing history for a business workspace
app.get('/api/billing/entitlements', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const businessId = String(req.query.businessId || '');
  if (!z.string().uuid().safeParse(businessId).success) {
    res.status(400).json({ error: 'Valid businessId query parameter is required.' });
    return;
  }
  if (!(await verifyBusinessAccess(auth.userClient, businessId))) {
    res.status(403).json({ error: 'Access denied for this business workspace.' });
    return;
  }

  try {
    const [entitlements, plansRes, pricingRes, paymentsRes, aiLogsRes, packsRes, subNotifsRes] = await Promise.all([
      resolveServerEntitlements(auth.adminClient, businessId),
      auth.adminClient.from('subscription_plans').select('*').eq('is_active', true).order('sort_order'),
      auth.adminClient.from('ai_activity_pricing').select('*').eq('is_active', true).order('credits_cost'),
      auth.adminClient
        .from('payment_transactions')
        .select('*, subscription_plans(name, code)')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(50),
      auth.adminClient
        .from('ai_usage_records')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(50),
      auth.adminClient.from('ai_credit_packages').select('*').eq('is_active', true).order('credits'),
      auth.adminClient
        .from('subscription_notifications')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    res.json({
      entitlements,
      plans: plansRes.data ?? [],
      activityPricing: pricingRes.data ?? [],
      payments: paymentsRes.data ?? [],
      aiUsage: aiLogsRes.data ?? [],
      creditPackages: packsRes.data ?? [],
      subscriptionNotifications: subNotifsRes.data ?? [],
    });
  } catch (err) {
    console.error('Entitlements lookup error:', err);
    res.status(500).json({ error: 'Unable to load subscription entitlements.' });
  }
});

// 2. Server-priced Checkout initialization (never trusts client-supplied amounts!)
const checkoutSchema = z.object({
  businessId: z.string().uuid(),
  planId: z.string().uuid().optional(),
  creditPackageId: z.string().uuid().optional(),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  purpose: z.enum(['subscription', 'renewal', 'upgrade', 'ai_credit_pack']).default('subscription'),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

app.post('/api/billing/checkout', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checkout request.', details: parsed.error.flatten() });
    return;
  }
  const { businessId, planId, creditPackageId, billingCycle, purpose } = parsed.data;
  if (!(await verifyBusinessAccess(auth.userClient, businessId))) {
    res.status(403).json({ error: 'Access denied for this business workspace.' });
    return;
  }

  try {
    const idempotencyKey = parsed.data.idempotencyKey ?? `chk:${businessId}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;
    const { data: existingPay } = await auth.adminClient
      .from('payment_transactions')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingPay) {
      res.json({ payment: existingPay, duplicate: true });
      return;
    }

    let amountDue = 0;
    let currency = 'GHS';
    let prorationCredit = 0;
    let targetPlan: SubscriptionPlan | null = null;

    const currentEnt = await resolveServerEntitlements(auth.adminClient, businessId);

    if (purpose === 'ai_credit_pack') {
      if (!creditPackageId) {
        res.status(400).json({ error: 'creditPackageId is required for AI credit pack purchases.' });
        return;
      }
      const { data: pack } = await auth.adminClient
        .from('ai_credit_packages')
        .select('*')
        .eq('id', creditPackageId)
        .eq('is_active', true)
        .maybeSingle();
      if (!pack) {
        res.status(404).json({ error: 'Selected AI credit package is not available.' });
        return;
      }
      amountDue = Number(pack.price);
      currency = pack.currency || 'GHS';
    } else {
      if (!planId) {
        res.status(400).json({ error: 'planId is required.' });
        return;
      }
      const { data: planRow } = await auth.adminClient
        .from('subscription_plans')
        .select('*')
        .eq('id', planId)
        .eq('is_active', true)
        .maybeSingle();
      if (!planRow) {
        res.status(404).json({ error: 'Selected subscription plan is not available.' });
        return;
      }
      targetPlan = planRow as SubscriptionPlan;
      if (targetPlan.is_custom_price || (billingCycle === 'annual' ? targetPlan.annual_price : targetPlan.monthly_price) === null) {
        res.status(400).json({
          error: 'Enterprise / Custom plans require a custom quotation configured by SamTeck Digital.',
          code: 'CUSTOM_QUOTE_REQUIRED',
        });
        return;
      }
      const basePrice = Number(billingCycle === 'annual' ? targetPlan.annual_price : targetPlan.monthly_price);
      currency = targetPlan.billing_currency || 'GHS';

      if (purpose === 'upgrade' && currentEnt.status === 'active') {
        const currentPrice =
          currentEnt.billingCycle === 'annual' ? currentEnt.pricing.annualPrice : currentEnt.pricing.monthlyPrice;
        const proration = calculateUpgradeProration({
          currentPlanPrice: currentPrice,
          currentPeriodStart: currentEnt.currentPeriodStart,
          currentPeriodEnd: currentEnt.currentPeriodEnd,
          targetPlanPrice: basePrice,
        });
        prorationCredit = proration.prorationCredit;
        amountDue = proration.amountDue;
      } else {
        amountDue = basePrice;
      }
    }

    const reference = `BFOS-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const { data: payment, error: insertErr } = await auth.adminClient
      .from('payment_transactions')
      .insert({
        business_id: businessId,
        subscription_id: currentEnt.subscriptionId,
        plan_id: targetPlan?.id ?? null,
        credit_package_id: purpose === 'ai_credit_pack' ? creditPackageId ?? null : null,
        initiated_by: auth.user.id,
        reference,
        idempotency_key: idempotencyKey,
        provider: 'moolre',
        purpose,
        billing_cycle: billingCycle as BillingCycle,
        amount: amountDue,
        currency,
        proration_credit: prorationCredit,
        status: 'pending',
        metadata: {
          plan_code: targetPlan?.code ?? null,
          user_email: auth.user.email ?? null,
        },
      })
      .select('*')
      .single();

    if (insertErr || !payment) {
      throw new Error(insertErr?.message || 'Could not record pending payment transaction.');
    }

    const payCfg = getPaymentProviderConfig();
    if (!payCfg.configured) {
      res.status(202).json({
        payment,
        providerConfigured: false,
        message:
          'Pending payment reference created. Live Moolre checkout requires MOOLRE_API_USER, MOOLRE_API_PUBKEY, and MOOLRE_ACCOUNT_NUMBER in server Secrets. A Super Admin can also verify an offline transfer with evidence.',
      });
      return;
    }

    const callbackBase = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
    const session = await initializeMoolreCheckout({
      email: auth.user.email || 'billing@businessfinanceos.com',
      amountMajor: amountDue,
      currency,
      reference,
      callbackUrl: `${callbackBase}/api/billing/webhook/moolre`,
      redirectUrl: `${callbackBase}/?billing_ref=${encodeURIComponent(reference)}`,
    });

    res.status(201).json({
      payment,
      providerConfigured: true,
      authorizationUrl: session.authorizationUrl,
      providerReference: session.providerReference,
    });
  } catch (err) {
    console.error('Checkout initialization error:', err);
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to initialize checkout.' });
  }
});

// 3. Authoritative server-side payment verification by reference (never trusts frontend success flag)
app.post('/api/billing/verify', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const parsed = z.object({ businessId: z.string().uuid(), reference: z.string().min(6).max(128) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid businessId and reference are required.' });
    return;
  }
  if (!(await verifyBusinessAccess(auth.userClient, parsed.data.businessId))) {
    res.status(403).json({ error: 'Access denied for this business workspace.' });
    return;
  }

  const { data: tx } = await auth.adminClient
    .from('payment_transactions')
    .select('business_id')
    .eq('reference', parsed.data.reference)
    .maybeSingle();

  if (!tx || tx.business_id !== parsed.data.businessId) {
    res.status(404).json({ error: 'Payment reference not found for this business.' });
    return;
  }

  const result = await verifyMoolreTransaction({
    adminClient: auth.adminClient,
    reference: parsed.data.reference,
    actorId: auth.user.id,
    source: 'provider_verify',
  });

  res.status(result.ok ? 200 : 400).json(result);
});

// 4. Authoritative Moolre webhook & callback endpoint (X-Moolre-Signature HMAC-SHA256 verified, idempotent)
app.post('/api/billing/webhook/moolre', async (req, res) => {
  const cfg = getPaymentProviderConfig();
  if (!cfg.webhookConfigured) {
    res.status(503).json({ error: 'Moolre webhook secret (MOOLRE_WEBHOOK_SECRET) is not configured.' });
    return;
  }

  const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const sig = String(req.headers['x-moolre-signature'] || '');
  const sigValid = verifyMoolreSignature(rawBody, sig, cfg.webhookSecret);

  const adminClient = getAdminSupabase();
  if (!adminClient) {
    res.status(503).json({ error: 'Database admin connection unavailable.' });
    return;
  }

  const eventBody = (req.body ?? {}) as {
    event_id?: string;
    status?: number;
    code?: string;
    event?: string;
    data?: {
      externalref?: string;
      transactionid?: string | number | null;
      txstatus?: number;
      amount?: string | number;
    };
  };

  const eventCode = String(eventBody.code || eventBody.event || 'unknown');
  const reference = String(eventBody.data?.externalref || '');
  const eventId = String(
    eventBody.event_id ||
      `${eventCode}:${String(eventBody.data?.transactionid ?? reference ?? Date.now())}`
  );

  if (!sigValid) {
    await adminClient.from('payment_webhook_events').insert({
      provider: 'moolre',
      event_id: `invalid:${eventId}:${Date.now()}`,
      event_type: eventCode,
      payment_reference: reference || null,
      signature_valid: false,
      processing_status: 'suspicious',
      error_message: 'Invalid or expired X-Moolre-Signature header.',
      payload: eventBody,
    });
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const { data: existingEvent } = await adminClient
    .from('payment_webhook_events')
    .select('id')
    .eq('provider', 'moolre')
    .eq('event_id', eventId)
    .maybeSingle();

  if (existingEvent) {
    res.status(200).json({ status: 'duplicate' });
    return;
  }

  const { data: savedEvt } = await adminClient
    .from('payment_webhook_events')
    .insert({
      provider: 'moolre',
      event_id: eventId,
      event_type: eventCode,
      payment_reference: reference || null,
      signature_valid: true,
      processing_status: 'received',
      payload: eventBody,
    })
    .select('id')
    .single();

  const isSuccessEvent =
    reference &&
    (eventCode === 'P01' || Number(eventBody.data?.txstatus) === 1 || Number(eventBody.status) === 1);
  const isFailureEvent =
    reference && (eventCode === 'P02' || Number(eventBody.data?.txstatus) === 2);

  if (isSuccessEvent) {
    const verifyRes = await verifyMoolreTransaction({
      adminClient,
      reference,
      actorId: null,
      source: 'webhook',
    });
    if (savedEvt?.id) {
      await adminClient
        .from('payment_webhook_events')
        .update({
          processing_status: verifyRes.ok ? 'processed' : verifyRes.status === 'suspicious' ? 'suspicious' : 'failed',
          error_message: verifyRes.error ?? null,
          processed_at: new Date().toISOString(),
        })
        .eq('id', savedEvt.id);
    }
  } else if (isFailureEvent) {
    await adminClient
      .from('payment_transactions')
      .update({
        status: 'failed',
        failure_reason: `Moolre callback reported failure (${eventCode}).`,
      })
      .eq('reference', reference)
      .eq('status', 'pending');
    if (savedEvt?.id) {
      await adminClient
        .from('payment_webhook_events')
        .update({ processing_status: 'processed', processed_at: new Date().toISOString() })
        .eq('id', savedEvt.id);
    }
  } else if (savedEvt?.id) {
    await adminClient
      .from('payment_webhook_events')
      .update({ processing_status: 'ignored', processed_at: new Date().toISOString() })
      .eq('id', savedEvt.id);
  }

  res.status(200).json({ status: 'ok' });
});

// 5. Schedule Downgrade for next renewal (never deletes customer data!)
app.post('/api/billing/downgrade', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const parsed = z.object({
    businessId: z.string().uuid(),
    planId: z.string().uuid(),
    billingCycle: z.enum(['monthly', 'annual']).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid downgrade payload.' });
    return;
  }
  if (!(await verifyBusinessAccess(auth.userClient, parsed.data.businessId))) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const [entitlements, planRes] = await Promise.all([
    resolveServerEntitlements(auth.adminClient, parsed.data.businessId),
    auth.adminClient.from('subscription_plans').select('*').eq('id', parsed.data.planId).maybeSingle(),
  ]);

  if (!entitlements.subscriptionId || !planRes.data) {
    res.status(404).json({ error: 'Active subscription or target plan not found.' });
    return;
  }

  const targetPlan = planRes.data as SubscriptionPlan;
  const warnings = getDowngradeWarnings(entitlements as EntitlementSnapshot, targetPlan);

  await auth.adminClient
    .from('subscriptions')
    .update({
      pending_plan_id: targetPlan.id,
      pending_billing_cycle: parsed.data.billingCycle ?? entitlements.billingCycle ?? 'monthly',
    })
    .eq('id', entitlements.subscriptionId);

  await auth.adminClient.from('subscription_events').insert({
    business_id: parsed.data.businessId,
    subscription_id: entitlements.subscriptionId,
    actor_id: auth.user.id,
    event_type: 'downgrade_scheduled',
    previous_status: entitlements.status,
    new_status: entitlements.status,
    details: { target_plan: targetPlan.code, warnings },
  });

  res.json({ ok: true, warnings, targetPlan: targetPlan.name });
});

// 6. Cancel Renewal at end of current billing period (preserves active access until period ends)
app.post('/api/billing/cancel-renewal', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const parsed = z.object({ businessId: z.string().uuid(), cancel: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  if (!(await verifyBusinessAccess(auth.userClient, parsed.data.businessId))) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const { data: sub } = await auth.adminClient
    .from('subscriptions')
    .select('id, status')
    .eq('business_id', parsed.data.businessId)
    .maybeSingle();

  if (!sub) {
    res.status(404).json({ error: 'No subscription found for this business.' });
    return;
  }

  await auth.adminClient
    .from('subscriptions')
    .update({ cancel_at_period_end: parsed.data.cancel })
    .eq('id', sub.id);

  await auth.adminClient.from('subscription_events').insert({
    business_id: parsed.data.businessId,
    subscription_id: sub.id,
    actor_id: auth.user.id,
    event_type: parsed.data.cancel ? 'renewal_cancelled' : 'renewal_resumed',
    previous_status: sub.status,
    new_status: sub.status,
  });

  res.json({ ok: true, cancelAtPeriodEnd: parsed.data.cancel });
});

// 7. Backend entitlement-enforced Branch Creation endpoint (cannot bypass plan limit)
app.post('/api/branches', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  const parsed = z.object({
    businessId: z.string().uuid(),
    name: z.string().min(2).max(120),
    code: z.string().min(1).max(30),
    city: z.string().max(80).optional().nullable(),
    address: z.string().max(200).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid branch details.' });
    return;
  }
  if (!(await verifyBusinessAccess(auth.userClient, parsed.data.businessId))) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const ent = await resolveServerEntitlements(auth.adminClient, parsed.data.businessId);
  if (ent.readOnlyMode) {
    res.status(402).json({
      error: 'Your subscription is read-only. Renew your plan to create new branches.',
      code: 'SUBSCRIPTION_READ_ONLY',
    });
    return;
  }
  if (ent.limits.maxBranches !== null && ent.usage.branchesUsed >= ent.limits.maxBranches) {
    res.status(402).json({
      error: `Your ${ent.planName ?? 'current'} plan allows up to ${ent.limits.maxBranches} active branch(es). Upgrade your plan to add more branches.`,
      code: 'PLAN_LIMIT_BRANCHES',
    });
    return;
  }

  const { data: branch, error } = await auth.userClient
    .from('branches')
    .insert({
      business_id: parsed.data.businessId,
      name: parsed.data.name.trim(),
      code: parsed.data.code.trim().toUpperCase(),
      city: parsed.data.city?.trim() || null,
      address: parsed.data.address?.trim() || null,
      is_headquarters: false,
      status: 'active',
    })
    .select('*')
    .single();

  if (error) {
    res.status(error.message?.includes('PLAN_LIMIT') || error.message?.includes('SUBSCRIPTION') ? 402 : 400).json({
      error: error.message,
    });
    return;
  }
  res.status(201).json({ branch });
});

// 8. Super Admin — Controlled Manual Payment Verification (requires platform_admin + mandatory evidence)
app.post('/api/admin/payments/verify-manual', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;
  if (!(await verifyPlatformAdmin(auth.adminClient, auth.user.id))) {
    res.status(403).json({ error: 'Platform administrator authorization is required.' });
    return;
  }

  const parsed = z.object({
    paymentId: z.string().uuid(),
    evidenceNote: z.string().min(6).max(500),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Payment ID and evidence note (min 6 characters) are required.' });
    return;
  }

  const { data, error } = await auth.adminClient.rpc('activate_verified_payment', {
    p_payment_id: parsed.data.paymentId,
    p_verified_by: auth.user.id,
    p_verification_source: 'manual_admin',
    p_evidence_note: parsed.data.evidenceNote.trim(),
  });

  if (error || !(data as { ok?: boolean })?.ok) {
    res.status(400).json({ error: error?.message || 'Unable to verify payment manually.' });
    return;
  }
  res.json(data);
});

// 9. Super Admin — Controlled Subscription Actions & Enterprise Custom Entitlements
app.post('/api/admin/subscriptions/action', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;
  if (!(await verifyPlatformAdmin(auth.adminClient, auth.user.id))) {
    res.status(403).json({ error: 'Platform administrator authorization is required.' });
    return;
  }

  const parsed = z.object({
    businessId: z.string().uuid(),
    action: z.enum(['suspend', 'reactivate', 'extend_days', 'assign_plan', 'save_enterprise_override']),
    reason: z.string().min(3).max(500),
    days: z.number().int().min(1).max(365).optional(),
    planId: z.string().uuid().optional(),
    billingCycle: z.enum(['monthly', 'annual']).optional(),
    override: z
      .object({
        custom_monthly_price: z.number().min(0).nullable().optional(),
        custom_annual_price: z.number().min(0).nullable().optional(),
        billing_currency: z.string().min(3).max(5).optional(),
        max_branches: z.number().int().min(1).nullable().optional(),
        max_users: z.number().int().min(1).nullable().optional(),
        max_transactions_monthly: z.number().int().min(1).nullable().optional(),
        monthly_ai_credits: z.number().int().min(0).nullable().optional(),
        storage_limit_mb: z.number().int().min(1).nullable().optional(),
        feature_overrides: z.record(z.string(), z.boolean()).optional(),
        billing_arrangement_notes: z.string().max(500).nullable().optional(),
      })
      .optional(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid admin subscription action.', details: parsed.error.flatten() });
    return;
  }

  const { businessId, action, reason, days, planId, billingCycle, override } = parsed.data;
  const { data: sub } = await auth.adminClient
    .from('subscriptions')
    .select('*')
    .eq('business_id', businessId)
    .maybeSingle();

  let newStatus = sub?.status ?? null;
  if (action === 'suspend' && sub) {
    newStatus = 'suspended';
    await auth.adminClient
      .from('subscriptions')
      .update({ status: 'suspended', suspended_reason: reason })
      .eq('id', sub.id);
  } else if (action === 'reactivate' && sub) {
    newStatus = 'active';
    await auth.adminClient
      .from('subscriptions')
      .update({ status: 'active', suspended_reason: null, grace_period_end_at: null })
      .eq('id', sub.id);
  } else if (action === 'extend_days' && sub && days) {
    const baseMs = sub.current_period_end ? Math.max(Date.parse(sub.current_period_end), Date.now()) : Date.now();
    const extendedIso = new Date(baseMs + days * 86_400_000).toISOString();
    newStatus = 'active';
    await auth.adminClient
      .from('subscriptions')
      .update({ status: 'active', current_period_end: extendedIso, next_payment_due_at: extendedIso, grace_period_end_at: null })
      .eq('id', sub.id);
  } else if (action === 'assign_plan' && planId) {
    const cycle = billingCycle ?? 'monthly';
    const endIso = new Date(Date.now() + (cycle === 'annual' ? 365 : 30) * 86_400_000).toISOString();
    newStatus = 'active';
    if (sub) {
      await auth.adminClient
        .from('subscriptions')
        .update({ plan_id: planId, billing_cycle: cycle, status: 'active', current_period_end: endIso, next_payment_due_at: endIso })
        .eq('id', sub.id);
    } else {
      await auth.adminClient.from('subscriptions').insert({
        business_id: businessId,
        plan_id: planId,
        billing_cycle: cycle,
        status: 'active',
        current_period_end: endIso,
        next_payment_due_at: endIso,
      });
    }
    await auth.adminClient.rpc('refresh_ai_credit_cycle', { p_business_id: businessId });
  } else if (action === 'save_enterprise_override' && override) {
    await auth.adminClient.from('enterprise_custom_entitlements').upsert(
      {
        business_id: businessId,
        subscription_id: sub?.id ?? null,
        ...override,
        configured_by: auth.user.id,
      },
      { onConflict: 'business_id' }
    );
  }

  await Promise.all([
    auth.adminClient.from('subscription_events').insert({
      business_id: businessId,
      subscription_id: sub?.id ?? null,
      actor_id: auth.user.id,
      event_type: `admin_${action}`,
      previous_status: sub?.status ?? null,
      new_status: newStatus,
      details: { reason, days: days ?? null, planId: planId ?? null },
    }),
    auth.adminClient.from('audit_logs').insert({
      business_id: businessId,
      actor_id: auth.user.id,
      action: `admin.subscription.${action}`,
      entity_type: 'subscriptions',
      entity_id: sub?.id ?? null,
      details: { reason, days: days ?? null, planId: planId ?? null },
    }),
  ]);

  res.json({ ok: true, action, status: newStatus });
});

// 10. Server-time Lifecycle Processor (Super Admin OR BILLING_CRON_SECRET)
app.post('/api/admin/lifecycle/run', async (req, res) => {
  const cronSecret = process.env.BILLING_CRON_SECRET?.trim();
  const providedCron = String(req.headers['x-cron-secret'] || '');
  const adminClient = getAdminSupabase();
  if (!adminClient) {
    res.status(503).json({ error: 'Database admin connection unavailable.' });
    return;
  }

  let authorized = false;
  if (cronSecret && providedCron) {
    const a = Buffer.from(cronSecret, 'utf8');
    const b = Buffer.from(providedCron, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      authorized = true;
    }
  }
  if (!authorized) {
    const auth = await authenticateBearer(req, res);
    if (!auth) return;
    if (!(await verifyPlatformAdmin(auth.adminClient, auth.user.id))) {
      res.status(403).json({ error: 'Platform administrator authorization is required.' });
      return;
    }
  }

  const { data, error } = await adminClient.rpc('process_subscription_lifecycle');
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json(data);
});

// Super Admin: Update Contact / Enterprise Enquiry status and internal notes
app.patch('/api/admin/enquiries/:id', async (req, res) => {
  const auth = await authenticateBearer(req, res);
  if (!auth) return;

  if (!(await verifyPlatformAdmin(auth.adminClient, auth.user.id))) {
    res.status(403).json({ error: 'Super Admin access required.' });
    return;
  }

  const enquiryId = String(req.params.id || '');
  if (!z.string().uuid().safeParse(enquiryId).success) {
    res.status(400).json({ error: 'Valid enquiry ID required.' });
    return;
  }

  const parsed = z.object({
    status: z.enum(['new', 'contacted', 'qualified', 'closed', 'spam']),
    adminNotes: z.string().max(2000).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid enquiry update payload.' });
    return;
  }

  const { data, error } = await auth.adminClient
    .from('marketing_enquiries')
    .update({
      status: parsed.data.status,
      admin_notes: parsed.data.adminNotes ?? null,
      handled_by: auth.user.id,
    })
    .eq('id', enquiryId)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ ok: true, enquiry: data });
});

// SamTill POS Integration Webhook Endpoint (authenticated, idempotent, honest status)
const samtillEventSchema = z.object({
  integrationId: z.string().uuid(),
  businessId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  eventType: z.enum(['sale.completed', 'sale.refunded', 'payment.received', 'inventory.adjusted']),
  idempotencyKey: z.string().min(8).max(128),
  sourceReference: z.string().min(1).max(128),
  payload: z.record(z.string(), z.unknown()),
});

app.post('/api/integrations/samtill/events', async (req, res) => {
  const secret = process.env.SAMTILL_WEBHOOK_SECRET?.trim();
  if (!secret) {
    res.status(503).json({
      error: 'SamTill POS webhook endpoint is not connected yet. Configure SAMTILL_WEBHOOK_SECRET to enable.',
    });
    return;
  }

  const signature = String(req.headers['x-samtill-signature'] ?? '');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(req.body ?? {}))
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const adminClient = getAdminSupabase();
  if (!adminClient) {
    res.status(503).json({ error: 'Supabase service-role connection is required to ingest integration events.' });
    return;
  }

  const parsed = samtillEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid SamTill event payload.', details: parsed.error.flatten() });
    return;
  }

  const { integrationId, businessId, branchId, eventType, idempotencyKey, sourceReference, payload } = parsed.data;

  // Idempotency guard
  const { data: existing } = await adminClient
    .from('integration_events')
    .select('id, status')
    .eq('integration_id', integrationId)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existing) {
    res.status(200).json({ status: 'duplicate', eventId: existing.id, originalStatus: existing.status });
    return;
  }

  const { data: inserted, error: insertErr } = await adminClient
    .from('integration_events')
    .insert({
      business_id: businessId,
      integration_id: integrationId,
      branch_id: branchId ?? null,
      event_type: eventType,
      idempotency_key: idempotencyKey,
      source_reference: sourceReference,
      payload,
      status: 'received',
    })
    .select('id, status')
    .single();

  if (insertErr) {
    console.error('SamTill event insert failed:', insertErr);
    res.status(500).json({ error: 'Failed to persist integration event.' });
    return;
  }

  res.status(202).json({
    status: 'received',
    eventId: inserted.id,
    message: 'Event persisted idempotently and queued for ledger mapping validation.',
  });
});

// Mount Vite in development or static dist in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Business Finance OS server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Business Finance OS server:', err);
  process.exit(1);
});
