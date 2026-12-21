import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, Building2, Check, Globe2, GitBranch, LogOut, ArrowLeft, ArrowRight } from 'lucide-react';
import { COUNTRY_OPTIONS, CURRENCY_OPTIONS, INDUSTRY_OPTIONS } from '../lib/format';
import { BrandMark } from './BrandMark';

interface OnboardingWizardProps {
  supabase: SupabaseClient;
  userEmail: string;
  selectedPlanSummary?: string | null;
  onComplete: (businessId: string) => void;
  onCancel?: () => void;
  onSignOut: () => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  supabase,
  userEmail,
  selectedPlanSummary,
  onComplete,
  onCancel,
  onSignOut,
}) => {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [businessType, setBusinessType] = useState('limited_company');
  const [industry, setIndustry] = useState<string>(INDUSTRY_OPTIONS[0]);
  const [country, setCountry] = useState('GH');
  const [baseCurrency, setBaseCurrency] = useState('GHS');
  const [timeZone, setTimeZone] = useState('Africa/Accra');
  const [fyStartMonth, setFyStartMonth] = useState(1);
  const [taxId, setTaxId] = useState('');
  const [email, setEmail] = useState(userEmail);
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [branchName, setBranchName] = useState('Main Branch');
  const [branchCode, setBranchCode] = useState('HQ-01');
  const [initCoa, setInitCoa] = useState(true);

  const handleCountryChange = (newCountry: string) => {
    setCountry(newCountry);
    const preset = COUNTRY_OPTIONS.find((c) => c.code === newCountry);
    if (preset) {
      setBaseCurrency(preset.defaultCurrency);
      setTimeZone(preset.defaultTimeZone);
    }
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('Business name must be at least 2 characters.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('bootstrap_business_workspace', {
        p_name: name.trim(),
        p_legal_name: legalName.trim() || null,
        p_business_type: businessType,
        p_industry: industry,
        p_country: country,
        p_base_currency: baseCurrency,
        p_time_zone: timeZone,
        p_financial_year_start_month: fyStartMonth,
        p_tax_id: taxId.trim() || null,
        p_email: email.trim() || null,
        p_phone: phone.trim() || null,
        p_address: address.trim() || null,
        p_city: city.trim() || null,
        p_branch_name: branchName.trim() || 'Main Branch',
        p_branch_code: branchCode.trim() || 'HQ-01',
        p_init_default_coa: initCoa,
      });

      if (error) throw error;
      const result = data as { business_id?: string };
      if (!result?.business_id) {
        throw new Error('Workspace creation did not return a business ID.');
      }
      onComplete(result.business_id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to create business workspace.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    { id: 1, title: 'Business Profile', icon: Building2 },
    { id: 2, title: 'Currency & Tax', icon: Globe2 },
    { id: 3, title: 'Initial Branch & Ledger', icon: GitBranch },
  ];

  return (
    <div className="min-h-screen bg-[#F2F5F3] flex flex-col">
      <header className="bg-white border-b border-[#DDE4E0] px-6 py-4 flex items-center justify-between">
        <BrandMark variant="dark" subtitle="Business Setup" />
        <div className="flex items-center gap-4">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDE4E0] text-xs font-medium text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}
          <span className="text-xs text-[#4B5852] hidden sm:inline">{userEmail}</span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5852] hover:text-[#080B09] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-2xl bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden">
          <div className="bg-[#032219] text-white px-8 py-6">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Set up your business workspace
            </h1>
            <p className="text-sm text-emerald-100/75 mt-1">
              Every workspace has isolated PostgreSQL records, branch controls, and zero sample data.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {steps.map((s) => {
                const Icon = s.icon;
                const active = step === s.id;
                const done = step > s.id;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                      active
                        ? 'bg-[#0B7A53] text-white'
                        : done
                        ? 'bg-white/15 text-emerald-100'
                        : 'bg-white/5 text-emerald-100/55'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Icon className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{s.title}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleFinish} className="p-8 space-y-5">
            {selectedPlanSummary && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#064E3B]">
                Next step after workspace setup: complete subscription checkout for <strong>{selectedPlanSummary}</strong>.
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-center gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-name" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Business Name *
                    </label>
                    <input
                      id="ob-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Acme Ventures"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-legal" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Legal / Registered Name
                    </label>
                    <input
                      id="ob-legal"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="Optional registered name"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-type" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Business Type
                    </label>
                    <select
                      id="ob-type"
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
                    >
                      <option value="sole_proprietorship">Sole Proprietorship</option>
                      <option value="partnership">Partnership</option>
                      <option value="limited_company">Limited Company (Ltd)</option>
                      <option value="enterprise">Enterprise / Group</option>
                      <option value="non_profit">Non-Profit Organization</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-industry" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Industry
                    </label>
                    <select
                      id="ob-industry"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
                    >
                      {INDUSTRY_OPTIONS.map((ind) => (
                        <option key={ind} value={ind}>
                          {ind}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-email" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Business Email
                    </label>
                    <input
                      id="ob-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-phone" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Business Phone
                    </label>
                    <input
                      id="ob-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+233 ..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-country" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Country
                    </label>
                    <select
                      id="ob-country"
                      value={country}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
                    >
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-currency" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Base Currency
                    </label>
                    <select
                      id="ob-currency"
                      value={baseCurrency}
                      onChange={(e) => setBaseCurrency(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-tz" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Time Zone
                    </label>
                    <input
                      id="ob-tz"
                      value={timeZone}
                      onChange={(e) => setTimeZone(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-fy" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Financial Year Start Month
                    </label>
                    <select
                      id="ob-fy"
                      value={fyStartMonth}
                      onChange={(e) => setFyStartMonth(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
                    >
                      {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-tin" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Tax Identification Number (Optional)
                    </label>
                    <input
                      id="ob-tin"
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder="TIN / Tax ID"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-city" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      City
                    </label>
                    <input
                      id="ob-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Accra"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ob-addr" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                    Business Address
                  </label>
                  <input
                    id="ob-addr"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street address or digital address"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ob-branch-name" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Headquarters Branch Name *
                    </label>
                    <input
                      id="ob-branch-name"
                      required
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-branch-code" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                      Branch Code *
                    </label>
                    <input
                      id="ob-branch-code"
                      required
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm font-mono focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F2F5F3] border border-[#DDE4E0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={initCoa}
                    onChange={(e) => setInitCoa(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#064E3B]"
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#080B09]">
                      Initialize IFRS-aligned Chart of Accounts (zero balances)
                    </div>
                    <p className="text-xs text-[#4B5852] mt-0.5 leading-relaxed">
                      Creates standard Asset, Liability, Equity, Revenue, Cost of Goods Sold, and Expense accounts with
                      no fake transactions or invented opening balances. You can edit accounts or post a balanced opening
                      journal anytime.
                    </p>
                  </div>
                </label>

                <div className="rounded-xl border border-[#DDE4E0] p-4 text-xs text-[#4B5852] space-y-1">
                  <div className="font-semibold text-[#080B09]">Summary</div>
                  <div>
                    <span className="font-medium">{name || 'Unnamed Business'}</span> · {baseCurrency} · {timeZone} ·
                    HQ Branch: {branchName} ({branchCode})
                  </div>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-[#DDE4E0] flex items-center justify-between gap-3">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(step - 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DDE4E0] text-sm font-medium text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (step === 1 && name.trim().length < 2) {
                      setErrorMsg('Please enter your business name before continuing.');
                      return;
                    }
                    setErrorMsg(null);
                    setStep(step + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] disabled:opacity-60 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>{submitting ? 'Creating workspace...' : 'Launch Business Workspace'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};
