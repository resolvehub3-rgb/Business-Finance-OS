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

app.use(express.json({ limit: '2mb' }));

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

// Public runtime configuration (NEVER exposes service role key, Gemini key, or webhook secrets)
app.get('/api/config/public', (_req, res) => {
  const sb = getSupabaseEnv();
  res.json({
    supabaseConfigured: sb.configured,
    supabaseUrl: sb.configured ? sb.url : null,
    supabaseAnonKey: sb.configured ? sb.anonKey : null,
    supabaseServiceRoleConfigured: Boolean(sb.serviceRoleKey),
    aiConfigured: isAiConfigured(),
    samtillWebhookConfigured: Boolean(process.env.SAMTILL_WEBHOOK_SECRET?.trim()),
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

// Authenticated, RLS-scoped AI Financial Intelligence Assistant
const aiChatSchema = z.object({
  businessId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  periodLabel: z.string().min(1).max(60).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  question: z.string().min(2).max(1000),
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

  const { businessId, branchId, periodLabel, startDate, endDate, question, history } = parsed.data;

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

    const result = await runFinancialIntelligenceQuery({ question, context, history });

    // Record usage using service-role client if configured
    const adminClient = getAdminSupabase();
    if (adminClient) {
      await adminClient.from('ai_usage_records').insert({
        business_id: businessId,
        branch_id: branchId ?? null,
        user_id: authData.user.id,
        model: result.model,
        prompt_summary: question.slice(0, 180),
        status: 'completed',
      });
    }

    res.json({
      answer: result.answer,
      structured: result.structured,
      model: result.model,
      scope: {
        businessName: business.name,
        baseCurrency: business.base_currency,
        branchScopeLabel,
        periodLabel: context.periodLabel,
        postedJournalCount: entryIds.length,
      },
    });
  } catch (error) {
    console.error('AI financial query error:', error);
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Unable to process financial intelligence query.',
    });
  }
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
