import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_AI_ACTIVITY_COSTS,
  computeAiCreditStatus,
  verifyPaymentAmountAndCurrency,
} from '../src/lib/entitlements.ts';
import type {
  AiActivityCode,
  BillingCycle,
  EntitlementSnapshot,
  SubscriptionStatus,
} from '../src/types/subscription.ts';

export function getPaymentProviderConfig() {
  const apiUser = (process.env.MOOLRE_API_USER || '').trim();
  const publicKey = (process.env.MOOLRE_API_PUBKEY || '').trim();
  const accountNumber = (process.env.MOOLRE_ACCOUNT_NUMBER || '').trim();
  const webhookSecret = (process.env.MOOLRE_WEBHOOK_SECRET || '').trim();
  const configured = Boolean(apiUser && publicKey && accountNumber);
  return {
    provider: 'moolre' as const,
    providerName: 'Moolre (Mobile Money & Card)',
    configured,
    webhookConfigured: Boolean(webhookSecret),
    apiUser,
    publicKey,
    accountNumber,
    webhookSecret,
  };
}

/**
 * Authoritative server-side entitlement resolver combining subscription_plans,
 * plan_features, enterprise_custom_entitlements, live usage counts, and ai_credit_accounts.
 */
export async function resolveServerEntitlements(
  adminClient: SupabaseClient,
  businessId: string
): Promise<EntitlementSnapshot> {
  const payCfg = getPaymentProviderConfig();

  const [rpcRes, subRes, creditRes, ovrRes] = await Promise.all([
    adminClient.rpc('get_business_entitlements', { p_business_id: businessId }),
    adminClient
      .from('subscriptions')
      .select('*, subscription_plans(*)')
      .eq('business_id', businessId)
      .maybeSingle(),
    adminClient
      .from('ai_credit_accounts')
      .select('*')
      .eq('business_id', businessId)
      .maybeSingle(),
    adminClient
      .from('enterprise_custom_entitlements')
      .select('*')
      .eq('business_id', businessId)
      .maybeSingle(),
  ]);

  const raw = (rpcRes.data ?? {}) as {
    subscription_id?: string | null;
    plan_id?: string | null;
    plan_code?: string | null;
    plan_name?: string | null;
    tier_rank?: number;
    status?: SubscriptionStatus;
    billing_cycle?: BillingCycle | null;
    write_allowed?: boolean;
    ai_allowed?: boolean;
    read_only_mode?: boolean;
    has_custom_enterprise?: boolean;
    limits?: {
      max_branches: number | null;
      max_users: number | null;
      max_transactions_monthly: number | null;
      monthly_ai_credits: number | null;
      storage_limit_mb: number | null;
    };
    usage?: {
      branches_used: number;
      users_used: number;
      transactions_used_this_month: number;
      storage_used_mb: number;
    };
    features?: Record<string, boolean>;
  };

  const sub = subRes.data as {
    id?: string;
    started_at?: string;
    current_period_start?: string;
    current_period_end?: string | null;
    next_payment_due_at?: string | null;
    grace_period_end_at?: string | null;
    cancel_at_period_end?: boolean;
    pending_plan_id?: string | null;
    pending_billing_cycle?: BillingCycle | null;
    subscription_plans?: {
      billing_currency?: string;
      monthly_price?: number | null;
      annual_price?: number | null;
    } | null;
  } | null;

  const credit = creditRes.data as {
    allowance_credits?: number;
    purchased_credits?: number;
    used_credits?: number;
    reserved_credits?: number;
    cycle_start?: string;
    cycle_end?: string;
  } | null;

  const ovr = ovrRes.data as {
    billing_currency?: string;
    custom_monthly_price?: number | null;
    custom_annual_price?: number | null;
  } | null;

  const aiCredits = computeAiCreditStatus({
    allowanceCredits: Number(credit?.allowance_credits ?? raw.limits?.monthly_ai_credits ?? 0),
    purchasedCredits: Number(credit?.purchased_credits ?? 0),
    usedCredits: Number(credit?.used_credits ?? 0),
    reservedCredits: Number(credit?.reserved_credits ?? 0),
    cycleStart: credit?.cycle_start ?? null,
    cycleEnd: credit?.cycle_end ?? null,
  });

  const planObj = sub?.subscription_plans ?? null;
  const status: SubscriptionStatus = raw.status ?? 'no_subscription';
  const writeAllowed = typeof raw.write_allowed === 'boolean' ? raw.write_allowed : status !== 'suspended' && status !== 'expired' && status !== 'cancelled';

  return {
    businessId,
    subscriptionId: raw.subscription_id ?? sub?.id ?? null,
    planId: raw.plan_id ?? null,
    planCode: raw.plan_code ?? null,
    planName: raw.plan_name ?? null,
    tierRank: Number(raw.tier_rank ?? 0),
    status,
    billingCycle: raw.billing_cycle ?? null,
    startedAt: sub?.started_at ?? null,
    currentPeriodStart: sub?.current_period_start ?? null,
    currentPeriodEnd: sub?.current_period_end ?? null,
    nextPaymentDueAt: sub?.next_payment_due_at ?? sub?.current_period_end ?? null,
    gracePeriodEndAt: sub?.grace_period_end_at ?? null,
    cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
    pendingPlanId: sub?.pending_plan_id ?? null,
    pendingBillingCycle: sub?.pending_billing_cycle ?? null,
    writeAllowed,
    aiAllowed: Boolean(raw.ai_allowed),
    readOnlyMode: !writeAllowed,
    hasCustomEnterprise: Boolean(raw.has_custom_enterprise),
    limits: {
      maxBranches: raw.limits?.max_branches ?? null,
      maxUsers: raw.limits?.max_users ?? null,
      maxTransactionsMonthly: raw.limits?.max_transactions_monthly ?? null,
      monthlyAiCredits: raw.limits?.monthly_ai_credits ?? null,
      storageLimitMb: raw.limits?.storage_limit_mb ?? null,
    },
    usage: {
      branchesUsed: Number(raw.usage?.branches_used ?? 0),
      usersUsed: Number(raw.usage?.users_used ?? 0),
      transactionsUsedThisMonth: Number(raw.usage?.transactions_used_this_month ?? 0),
      storageUsedMb: Number(raw.usage?.storage_used_mb ?? 0),
    },
    features: raw.features ?? {},
    aiCredits,
    pricing: {
      currency: ovr?.billing_currency ?? planObj?.billing_currency ?? 'GHS',
      monthlyPrice:
        ovr?.custom_monthly_price !== undefined && ovr?.custom_monthly_price !== null
          ? Number(ovr.custom_monthly_price)
          : planObj?.monthly_price !== undefined && planObj?.monthly_price !== null
          ? Number(planObj.monthly_price)
          : null,
      annualPrice:
        ovr?.custom_annual_price !== undefined && ovr?.custom_annual_price !== null
          ? Number(ovr.custom_annual_price)
          : planObj?.annual_price !== undefined && planObj?.annual_price !== null
          ? Number(planObj.annual_price)
          : null,
    },
    paymentProviderConfigured: payCfg.configured,
    paymentProviderName: payCfg.providerName,
  };
}

/**
 * Resolves configurable AI activity credit cost from DB (falling back to commercial defaults if missing).
 */
export async function getAiActivityCreditCost(
  adminClient: SupabaseClient,
  activityCode: AiActivityCode
): Promise<number> {
  const { data } = await adminClient
    .from('ai_activity_pricing')
    .select('credits_cost, is_active')
    .eq('activity_code', activityCode)
    .maybeSingle();

  if (data && typeof data.credits_cost === 'number') {
    return data.credits_cost;
  }
  return DEFAULT_AI_ACTIVITY_COSTS[activityCode] ?? 1;
}

/**
 * Verifies a Moolre X-Moolre-Signature header (`t=<unix_seconds>,v1=<hex>`)
 * using HMAC-SHA256 over `<t>.<rawBody>`, replay-window check (<= 5 min),
 * and constant-time comparison. Never trusts deprecated `data.secret`.
 */
export function verifyMoolreSignature(
  rawBody: Buffer,
  signatureHeader: string,
  webhookSecret: string,
  nowMs = Date.now(),
  maxAgeSeconds = 300
): boolean {
  if (!webhookSecret || !signatureHeader) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestampStr = '';
  let sigHex = '';
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 't') timestampStr = val;
    else if (key === 'v1') sigHex = val.toLowerCase();
  }

  if (!timestampStr || !sigHex || !/^\d+$/.test(timestampStr) || !/^[0-9a-f]{64}$/.test(sigHex)) {
    return false;
  }

  const tsSeconds = Number(timestampStr);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > maxAgeSeconds) {
    return false;
  }

  const signedPayload = Buffer.concat([Buffer.from(`${timestampStr}.`, 'utf8'), rawBody]);
  const expectedHex = crypto.createHmac('sha256', webhookSecret).update(signedPayload).digest('hex');

  const sigBuf = Buffer.from(sigHex, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Initializes a real Moolre hosted payment link via POST /embed/link
 * (never fabricates URLs when credentials are unconfigured).
 */
export async function initializeMoolreCheckout(params: {
  email: string;
  amountMajor: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  redirectUrl: string;
}): Promise<{ authorizationUrl: string; providerReference: string }> {
  const cfg = getPaymentProviderConfig();
  if (!cfg.configured) {
    throw new Error(
      'Payment gateway credentials (MOOLRE_API_USER, MOOLRE_API_PUBKEY, MOOLRE_ACCOUNT_NUMBER) are not configured on the server.'
    );
  }

  const res = await fetch('https://api.moolre.com/embed/link', {
    method: 'POST',
    headers: {
      'X-API-USER': cfg.apiUser,
      'X-API-PUBKEY': cfg.publicKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 1,
      amount: params.amountMajor.toFixed(2),
      currency: params.currency.toUpperCase(),
      accountnumber: cfg.accountNumber,
      email: params.email,
      externalref: params.reference,
      reusable: 0,
      callback: params.callbackUrl,
      redirect: params.redirectUrl,
    }),
  });

  const payload = (await res.json()) as {
    status?: number;
    code?: string;
    message?: string;
    data?: { authorization_url?: string; reference?: string };
  };

  if (!res.ok || payload.status !== 1 || !payload.data?.authorization_url) {
    throw new Error(payload.message || 'Unable to initialize checkout link with Moolre.');
  }

  return {
    authorizationUrl: payload.data.authorization_url,
    providerReference: payload.data.reference ?? '',
  };
}

/**
 * Authoritatively verifies a transaction reference directly with Moolre's
 * POST /open/transact/status endpoint using idtype=1 (externalref).
 */
export async function verifyMoolreTransaction(params: {
  adminClient: SupabaseClient;
  reference: string;
  actorId: string | null;
  source: 'webhook' | 'provider_verify';
}): Promise<{ ok: boolean; status: string; receiptNumber?: string; error?: string }> {
  const cfg = getPaymentProviderConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 'provider_not_configured',
      error: 'Payment gateway credentials (MOOLRE_API_USER, MOOLRE_API_PUBKEY, MOOLRE_ACCOUNT_NUMBER) are not configured.',
    };
  }

  const { data: payment, error: pErr } = await params.adminClient
    .from('payment_transactions')
    .select('*')
    .eq('reference', params.reference)
    .maybeSingle();

  if (pErr || !payment) {
    return { ok: false, status: 'not_found', error: 'Payment transaction reference not found.' };
  }

  if (payment.status === 'verified') {
    return { ok: true, status: 'already_verified', receiptNumber: payment.receipt_number ?? undefined };
  }

  const verifyRes = await fetch('https://api.moolre.com/open/transact/status', {
    method: 'POST',
    headers: {
      'X-API-USER': cfg.apiUser,
      'X-API-PUBKEY': cfg.publicKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 1,
      idtype: 1,
      id: params.reference,
      accountnumber: cfg.accountNumber,
    }),
  });

  const body = (await verifyRes.json()) as {
    status?: number;
    code?: string;
    message?: string;
    data?: {
      txstatus?: number;
      accountnumber?: string;
      payer?: string;
      payee?: string;
      amount?: string | number;
      value?: string | number;
      currency?: string;
      transactionid?: string | number;
      externalref?: string;
      thirdpartyref?: string;
      channel?: string;
    };
  };

  if (!verifyRes.ok || !body.data) {
    return { ok: false, status: 'verify_failed', error: body.message || 'Moolre verification request failed.' };
  }

  const txStatusCode = Number(body.data.txstatus);
  const providerTxId = body.data.transactionid ? String(body.data.transactionid) : null;

  // txstatus: 0 = pending, 1 = successful, 2 = failed, 3 = not found
  if (txStatusCode !== 1) {
    const mappedStatus = txStatusCode === 2 ? 'failed' : 'pending';
    const label = txStatusCode === 0 ? 'pending' : txStatusCode === 2 ? 'failed' : txStatusCode === 3 ? 'not_found' : 'unknown';
    if (txStatusCode === 2) {
      await params.adminClient
        .from('payment_transactions')
        .update({
          status: mappedStatus,
          failure_reason: body.message || `Moolre status: ${label}`,
          provider_transaction_id: providerTxId,
        })
        .eq('id', payment.id);
    }
    return { ok: false, status: label, error: body.message || `Payment is currently ${label}.` };
  }

  // Ensure reference & receiving Moolre account number match our expected record
  const returnedRef = String(body.data.externalref || '');
  const returnedAcct = String(body.data.accountnumber || '');
  if ((returnedRef && returnedRef !== params.reference) || (returnedAcct && returnedAcct !== cfg.accountNumber)) {
    await params.adminClient
      .from('payment_transactions')
      .update({
        status: 'suspicious',
        failure_reason: `Reference or account mismatch. Expected ref=${params.reference} acct=${cfg.accountNumber}.`,
        provider_transaction_id: providerTxId,
      })
      .eq('id', payment.id);
    return { ok: false, status: 'suspicious', error: 'Payment reference or receiving account mismatch detected.' };
  }

  // Moolre returns major currency amount (e.g. "99" or "99.00")
  const paidMajor = Number(body.data.amount ?? 0);
  const paidCurrency = String(body.data.currency || payment.currency);

  const match = verifyPaymentAmountAndCurrency({
    expectedAmount: Number(payment.amount),
    expectedCurrency: String(payment.currency),
    paidAmountMajor: paidMajor,
    paidCurrency,
  });

  if (!match) {
    await params.adminClient
      .from('payment_transactions')
      .update({
        status: 'suspicious',
        failure_reason: `Amount/currency mismatch. Expected ${payment.currency} ${payment.amount}, received ${paidCurrency} ${paidMajor}.`,
        provider_transaction_id: providerTxId,
      })
      .eq('id', payment.id);
    return { ok: false, status: 'suspicious', error: 'Payment amount or currency mismatch detected and logged.' };
  }

  await params.adminClient
    .from('payment_transactions')
    .update({
      provider_transaction_id: providerTxId,
      payment_method: body.data.channel || (body.data.payer ? 'mobile_money' : 'moolre'),
    })
    .eq('id', payment.id);

  const { data: activated, error: actErr } = await params.adminClient.rpc('activate_verified_payment', {
    p_payment_id: payment.id,
    p_verified_by: params.actorId,
    p_verification_source: params.source,
    p_evidence_note: `Verified via Moolre ${params.source} (${body.code || 'SS01'}${body.data.thirdpartyref ? ` · ref ${body.data.thirdpartyref}` : ''})`,
  });

  if (actErr || !(activated as { ok?: boolean })?.ok) {
    return { ok: false, status: 'activation_error', error: actErr?.message || 'Unable to activate subscription.' };
  }

  return {
    ok: true,
    status: 'verified',
    receiptNumber: (activated as { receipt_number?: string }).receipt_number,
  };
}
