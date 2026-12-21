import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Minus, ShieldCheck, Sparkles } from 'lucide-react';
import { FEATURE_LABELS } from '../../lib/entitlements';
import { FORMAT_GHS, type PublicPlansResponse, type PublicRoutePath } from '../../lib/marketing';

interface PricingPageProps {
  plansData: PublicPlansResponse | null;
  loading: boolean;
  onSelectPlan: (planCode: string, billingCycle: 'monthly' | 'annual') => void;
  onNavigate: (path: PublicRoutePath) => void;
}

function formatStorage(mb: number | null): string {
  if (mb === null) return 'Custom';
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`;
  return `${mb} MB`;
}

export const PricingPage: React.FC<PricingPageProps> = ({
  plansData,
  loading,
  onSelectPlan,
  onNavigate,
}) => {
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const plans = plansData?.plans ?? [];
  const activityPricing = plansData?.activityPricing ?? [];

  const featureCodes = useMemo(() => {
    const keys = new Set<string>();
    for (const p of plans) {
      for (const k of Object.keys(p.features || {})) keys.add(k);
    }
    return Array.from(keys);
  }, [plans]);

  return (
    <div className="bg-white">
      <section className="bg-[#032219] text-white py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Pricing</div>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
            Plans grounded in your live subscription configuration
          </h1>
          <p className="text-base text-emerald-100/80 max-w-2xl mx-auto leading-relaxed">
            Every price, branch limit, user allowance, transaction cap, and monthly AI credit quota below comes straight
            from the Business Finance OS subscription database—updates by SamTeck Super Admin reflect automatically.
          </p>

          <div className="pt-2 inline-flex rounded-lg bg-white/10 border border-white/15 p-1">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                cycle === 'monthly' ? 'bg-white text-[#064E3B]' : 'text-emerald-100 hover:text-white'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                cycle === 'annual' ? 'bg-white text-[#064E3B]' : 'text-emerald-100 hover:text-white'
              }`}
            >
              Annual Billing
            </button>
          </div>
        </div>
      </section>

      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-96 rounded-2xl border border-[#DDE4E0] bg-[#F2F5F3]/60 animate-pulse" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <div className="rounded-2xl border border-[#DDE4E0] bg-[#F2F5F3]/70 p-8 max-w-2xl mx-auto text-center space-y-3">
            <AlertCircle className="h-7 w-7 text-[#064E3B] mx-auto" />
            <h2 className="font-display text-lg font-bold text-[#080B09]">Live subscription plans temporarily unavailable</h2>
            <p className="text-sm text-[#4B5852] leading-relaxed">
              {plansData?.error ||
                'Our live plan catalogue is currently being updated. We do not display placeholder pricing online—please contact SamTeck Digital for current Starter, Growth, Professional, and Enterprise rates.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] hover:bg-[#053D2E] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Contact SamTeck Digital</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <>
            {/* Plan Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {plans.map((plan) => {
                const isEnterprise = plan.is_custom_price || (cycle === 'annual' ? plan.annual_price : plan.monthly_price) === null;
                const price = cycle === 'annual' ? plan.annual_price : plan.monthly_price;
                const monthlyRef = plan.monthly_price !== null && plan.annual_price !== null ? Number(plan.monthly_price) * 12 : null;
                const annualSavings =
                  cycle === 'annual' && monthlyRef !== null && plan.annual_price !== null && monthlyRef > Number(plan.annual_price)
                    ? monthlyRef - Number(plan.annual_price)
                    : 0;
                const featured = plan.code === 'growth';

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-6 flex flex-col justify-between ${
                      featured
                        ? 'border-[#064E3B] bg-[#032219] text-white shadow-xl shadow-[#064E3B]/15'
                        : 'border-[#DDE4E0] bg-white text-[#080B09]'
                    }`}
                  >
                    <div className="space-y-5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-xl font-bold">{plan.name}</h2>
                          {featured && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0B7A53] text-white">
                              Popular
                            </span>
                          )}
                        </div>
                        <p className={`text-xs mt-1.5 leading-relaxed ${featured ? 'text-emerald-100/80' : 'text-[#4B5852]'}`}>
                          {plan.description || 'Configured subscription tier.'}
                        </p>
                      </div>

                      <div>
                        <div className="font-display text-3xl font-extrabold tabular-nums">
                          {isEnterprise ? 'Custom' : FORMAT_GHS(price, plan.billing_currency)}
                        </div>
                        <div className={`text-xs mt-1 ${featured ? 'text-emerald-200/75' : 'text-[#5A6761]'}`}>
                          {isEnterprise
                            ? 'Tailored quotation & governance'
                            : cycle === 'annual'
                            ? `Billed annually${annualSavings > 0 ? ` · Save ${FORMAT_GHS(annualSavings, plan.billing_currency)}` : ''}`
                            : 'Billed monthly'}
                        </div>
                      </div>

                      <div className={`border-t pt-4 space-y-2.5 text-xs ${featured ? 'border-white/15 text-emerald-100/90' : 'border-[#EEF2F0] text-[#2A3731]'}`}>
                        <div className="flex justify-between">
                          <span>Branches</span>
                          <strong className="tabular-nums">{plan.max_branches ?? 'Custom'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Users</span>
                          <strong className="tabular-nums">{plan.max_users ?? 'Custom'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Transactions / mo</span>
                          <strong className="tabular-nums">
                            {plan.max_transactions_monthly !== null ? plan.max_transactions_monthly.toLocaleString() : 'Custom'}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span>AI Credits / mo</span>
                          <strong className="tabular-nums">
                            {plan.monthly_ai_credits !== null ? plan.monthly_ai_credits.toLocaleString() : 'Custom'}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Document Storage</span>
                          <strong className="tabular-nums">{formatStorage(plan.storage_limit_mb)}</strong>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        isEnterprise ? onNavigate('/enterprise') : onSelectPlan(plan.code, cycle)
                      }
                      className={`mt-6 w-full py-2.5 px-4 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        featured
                          ? 'bg-[#0B7A53] hover:bg-[#10A370] text-white'
                          : 'bg-[#064E3B] hover:bg-[#08634A] text-white'
                      }`}
                    >
                      <span>{isEnterprise ? 'Request Enterprise Quote' : `Get Started with ${plan.name}`}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Feature Comparison Matrix */}
            {featureCodes.length > 0 && (
              <div className="border border-[#DDE4E0] rounded-2xl overflow-hidden bg-white">
                <div className="px-6 py-4 bg-[#F2F5F3] border-b border-[#DDE4E0]">
                  <h2 className="font-display text-lg font-bold text-[#080B09]">Feature &amp; Entitlement Comparison</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#DDE4E0] bg-white">
                      <tr>
                        <th className="px-5 py-3 font-semibold text-[#4B5852]">Capability</th>
                        {plans.map((p) => (
                          <th key={p.id} className="px-5 py-3 text-center font-display font-bold text-[#080B09]">
                            {p.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F0]">
                      {featureCodes.map((code) => (
                        <tr key={code}>
                          <td className="px-5 py-3 font-medium text-[#2A3731]">
                            {FEATURE_LABELS[code] || code.replace(/_/g, ' ')}
                          </td>
                          {plans.map((p) => {
                            const on = Boolean(p.features?.[code]);
                            return (
                              <td key={p.id} className="px-5 py-3 text-center">
                                {on ? (
                                  <Check className="h-4 w-4 text-[#0B7A53] mx-auto" aria-label="Included" />
                                ) : (
                                  <Minus className="h-4 w-4 text-[#B8C4BE] mx-auto" aria-label="Not included" />
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* AI Activity Rates + Payment Verification Transparency */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="border border-[#DDE4E0] rounded-2xl p-6 bg-white space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#064E3B]" />
                  <h2 className="font-display text-lg font-bold text-[#080B09]">AI Credit Activity Rates</h2>
                </div>
                <p className="text-xs text-[#4B5852] leading-relaxed">
                  Credits belong to your business subscription and reset every month—even on annual plans. Failed AI
                  requests automatically refund reserved credits.
                </p>
                {activityPricing.length === 0 ? (
                  <p className="text-xs text-[#5A6761]">No activity pricing rows configured.</p>
                ) : (
                  <div className="divide-y divide-[#EEF2F0] text-xs">
                    {activityPricing.map((item) => (
                      <div key={item.activity_code} className="py-2.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-[#080B09]">{item.display_name}</span>
                        <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                          {item.credits_cost} {item.credits_cost === 1 ? 'credit' : 'credits'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#DDE4E0] rounded-2xl p-6 bg-[#F2F5F3] space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#064E3B]" />
                  <h2 className="font-display text-lg font-bold text-[#080B09]">Payment &amp; Verification</h2>
                </div>
                <p className="text-sm text-[#37433D] leading-relaxed">
                  Online subscription billing integrates with{' '}
                  <strong>{plansData?.paymentProviderName || 'Moolre (Mobile Money & Card)'}</strong>.
                  {plansData?.paymentProviderConfigured
                    ? ' Live checkout is connected and verified server-side via Moolre status API and signed webhooks.'
                    : ' Live Moolre credentials are pending configuration on this server; checkout creates a genuine pending payment reference without simulating approval.'}
                </p>
                <ul className="space-y-2 text-xs text-[#37433D]">
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#0B7A53] shrink-0 mt-0.5" />
                    <span>All totals and upgrade proration are calculated authoritatively on the server.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#0B7A53] shrink-0 mt-0.5" />
                    <span>Duplicate webhooks and browser redirect spoofing cannot activate plans.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#0B7A53] shrink-0 mt-0.5" />
                    <span>Existing financial records remain intact and exportable if a plan expires.</span>
                  </li>
                </ul>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
