import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCode2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
  AlertCircle,
  Layers,
  BookOpen,
} from 'lucide-react';
import type { MigrationMeta, PublicAppConfig } from '../types/domain';
import { BrandMark } from './BrandMark';

interface SupabaseSetupViewProps {
  config: PublicAppConfig;
  onRetryConfig: () => void;
}

type SetupTab = 'guide' | 'migrations' | 'architecture' | 'readiness';

export const SupabaseSetupView: React.FC<SupabaseSetupViewProps> = ({ config, onRetryConfig }) => {
  const [activeTab, setActiveTab] = useState<SetupTab>('guide');
  const [migrations, setMigrations] = useState<MigrationMeta[]>([]);
  const [selectedMigration, setSelectedMigration] = useState<string>('0001_core_schema.sql');
  const [loadingMigrations, setLoadingMigrations] = useState(false);
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoadingMigrations(true);
    fetch('/api/migrations')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load SQL migrations.');
        return res.json();
      })
      .then((data: { migrations: MigrationMeta[] }) => {
        setMigrations(data.migrations ?? []);
        if (data.migrations?.length) {
          setSelectedMigration(data.migrations[0].name);
        }
      })
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch migrations.'))
      .finally(() => setLoadingMigrations(false));
  }, []);

  const currentMigration = migrations.find((m) => m.name === selectedMigration) ?? migrations[0];

  const handleCopySql = async (migration: MigrationMeta) => {
    try {
      await navigator.clipboard.writeText(migration.sql);
      setCopiedName(migration.name);
      setTimeout(() => setCopiedName(null), 2200);
    } catch {
      setErrorMsg('Clipboard access blocked. Please select and copy the SQL text or download the file.');
    }
  };

  const handleDownloadSql = (migration: MigrationMeta) => {
    const blob = new Blob([migration.sql], { type: 'text/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = migration.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const navItems: Array<{ id: SetupTab; label: string; icon: React.ReactNode }> = [
    { id: 'guide', label: 'Setup Guide', icon: <Terminal className="h-4 w-4" /> },
    { id: 'migrations', label: 'SQL Migrations', icon: <FileCode2 className="h-4 w-4" /> },
    { id: 'architecture', label: 'Security & Accounting', icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'readiness', label: 'System Readiness', icon: <Layers className="h-4 w-4" /> },
  ];

  const envRows = [
    {
      name: 'SUPABASE_URL',
      configured: config.supabaseConfigured,
      scope: 'Public URL',
      note: 'Project URL from Supabase Project Settings → API.',
    },
    {
      name: 'SUPABASE_ANON_KEY',
      configured: config.supabaseConfigured,
      scope: 'Public Anon Key',
      note: 'Used by browser client with PostgreSQL Row Level Security enforced.',
    },
    {
      name: 'SUPABASE_SERVICE_ROLE_KEY',
      configured: config.supabaseServiceRoleConfigured,
      scope: 'Server Only',
      note: 'Required on server for AI usage logging and SamTill webhook ingestion. Never exposed to browser.',
      optionalForLogin: true,
    },
    {
      name: 'GEMINI_API_KEY',
      configured: config.aiConfigured,
      scope: 'Server Only',
      note: 'Powers the RLS-scoped AI Financial Intelligence Assistant.',
    },
    {
      name: 'SAMTILL_WEBHOOK_SECRET',
      configured: config.samtillWebhookConfigured,
      scope: 'Server Only',
      note: 'Optional HMAC secret to verify incoming SamTill POS events.',
      optionalForLogin: true,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F2F5F3] text-[#080B09] flex flex-col lg:flex-row">
      {/* Dark Forest Green Sidebar */}
      <aside className="w-full lg:w-72 bg-[#032219] text-white flex flex-col justify-between p-4 lg:p-5 lg:min-h-screen shrink-0">
        <div>
          <div className="pb-3 lg:pb-6 border-b border-white/10">
            <BrandMark variant="light" subtitle="SamTeck Digital" />
          </div>

          <nav aria-label="Setup navigation" className="mt-3 lg:mt-6 flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 lg:gap-3 px-3 lg:px-3.5 py-2 lg:py-2.5 rounded-lg text-xs lg:text-sm font-medium transition-colors text-left whitespace-nowrap shrink-0 lg:w-full cursor-pointer ${
                    active
                      ? 'bg-[#0B7A53] text-white'
                      : 'text-emerald-100/75 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block mt-8 pt-5 border-t border-white/10 space-y-4">
          <div className="rounded-lg bg-white/6 p-3.5 border border-white/10">
            <div className="text-xs font-semibold text-white">No Sample Data Policy</div>
            <p className="mt-1 text-xs text-emerald-100/70 leading-relaxed">
              This workspace strictly enforces real Supabase persistence with zero mock transactions or simulated balances.
            </p>
          </div>
          <div className="flex items-center justify-between text-[11px] text-emerald-200/65">
            <span>SamTeck Digital Ltd</span>
            <span>Supabase + PostgreSQL</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#DDE4E0] px-6 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-[#080B09] tracking-tight">
              Connect Supabase Backend
            </h1>
            <p className="text-sm text-[#4B5852] mt-0.5">
              One platform. Complete financial visibility. Smarter business decisions.
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryConfig}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-medium hover:bg-[#08634A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Check Connection</span>
          </button>
        </header>

        <main className="flex-1 px-6 lg:px-10 py-8 max-w-6xl w-full">
          {errorMsg && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center gap-2.5"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'guide' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                <div className="flex items-start gap-4">
                  <div className="h-11 w-11 rounded-xl bg-[#064E3B] text-white flex items-center justify-center shrink-0">
                    <Database className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-[#080B09]">
                      Supabase credentials are not configured yet
                    </h2>
                    <p className="mt-1.5 text-sm text-[#4B5852] leading-relaxed max-w-3xl">
                      Business Finance OS requires your live Supabase project URL and keys to activate real
                      authentication, double-entry PostgreSQL accounting, Row Level Security, private document
                      storage, and real-time subscriptions. No fake accounts or sample financial records are loaded.
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid gap-4 md:grid-cols-3">
                  <div className="rounded-lg bg-[#F2F5F3] p-4 border border-[#DDE4E0]">
                    <div className="text-xs font-semibold text-[#064E3B]">01. Create Supabase Project</div>
                    <p className="mt-1.5 text-sm text-[#37433E] leading-relaxed">
                      Open Supabase Dashboard, create a PostgreSQL project, and enable Email Auth under Authentication → Providers.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F2F5F3] p-4 border border-[#DDE4E0]">
                    <div className="text-xs font-semibold text-[#064E3B]">02. Run SQL Migrations</div>
                    <p className="mt-1.5 text-sm text-[#37433E] leading-relaxed">
                      Open the SQL Migrations tab and execute files <span className="font-mono text-xs">0001</span> through <span className="font-mono text-xs">0004</span> in order inside the Supabase SQL Editor.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F2F5F3] p-4 border border-[#DDE4E0]">
                    <div className="text-xs font-semibold text-[#064E3B]">03. Add Secrets</div>
                    <p className="mt-1.5 text-sm text-[#37433E] leading-relaxed">
                      Add <span className="font-mono text-xs">SUPABASE_URL</span>, <span className="font-mono text-xs">SUPABASE_ANON_KEY</span>, and <span className="font-mono text-xs">SUPABASE_SERVICE_ROLE_KEY</span> in Settings → Secrets, then click Check Connection.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#DDE4E0] flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-[#080B09]">Environment Configuration Status</h2>
                  <span className="text-xs text-[#4B5852]">Read from server environment</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F2F5F3] text-xs font-semibold text-[#4B5852] border-b border-[#DDE4E0]">
                      <tr>
                        <th className="px-6 py-3">Variable</th>
                        <th className="px-6 py-3">Scope</th>
                        <th className="px-6 py-3">Status</th>
                        <th className="px-6 py-3">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDE4E0]">
                      {envRows.map((row) => (
                        <tr key={row.name} className="hover:bg-[#F8FAF9]">
                          <td className="px-6 py-3.5 font-mono text-xs font-medium text-[#080B09] whitespace-nowrap">
                            {row.name}
                          </td>
                          <td className="px-6 py-3.5 text-xs text-[#4B5852] whitespace-nowrap">{row.scope}</td>
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            {row.configured ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#064E3B]">
                                <CheckCircle2 className="h-4 w-4 text-[#0B7A53]" />
                                Configured
                              </span>
                            ) : row.optionalForLogin ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                                <AlertCircle className="h-4 w-4 text-amber-600" />
                                Optional / Pending
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                                <XCircle className="h-4 w-4 text-red-600" />
                                Missing
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-xs text-[#4B5852]">{row.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'migrations' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-[#DDE4E0]">
                  {migrations.map((m) => (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() => setSelectedMigration(m.name)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        selectedMigration === m.name
                          ? 'bg-[#064E3B] text-white'
                          : 'text-[#37433E] hover:bg-[#F2F5F3]'
                      }`}
                    >
                      {m.name.replace('.sql', '')}
                    </button>
                  ))}
                </div>

                {currentMigration && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopySql(currentMigration)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DDE4E0] text-xs font-medium text-[#080B09] hover:bg-[#F2F5F3] transition-colors cursor-pointer"
                    >
                      {copiedName === currentMigration.name ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0B7A53]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy SQL</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSql(currentMigration)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-medium hover:bg-[#08634A] transition-colors cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-[#080B09] text-emerald-50 rounded-xl border border-[#1E2924] overflow-hidden">
                <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between text-xs">
                  <span className="font-mono text-emerald-300">
                    supabase/migrations/{currentMigration?.name ?? 'loading...'}
                  </span>
                  <span className="text-emerald-100/60">{currentMigration?.title ?? ''}</span>
                </div>
                <div className="p-5 overflow-auto max-h-[560px] bfos-scroll-dark">
                  {loadingMigrations ? (
                    <div className="text-xs text-emerald-100/70">Loading SQL migration files...</div>
                  ) : (
                    <pre className="font-mono text-xs leading-relaxed whitespace-pre">
                      {currentMigration?.sql ?? 'No migration file selected.'}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'architecture' && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-[#064E3B] font-semibold text-sm">
                  <Lock className="h-4 w-4" />
                  <span>Multi-Business & Branch Isolation (RLS)</span>
                </div>
                <p className="mt-2.5 text-sm text-[#4B5852] leading-relaxed">
                  Every tenant table enables PostgreSQL Row Level Security. Access is validated on the database server
                  via <span className="font-mono text-xs">is_business_member</span>,{' '}
                  <span className="font-mono text-xs">has_business_permission</span>, and{' '}
                  <span className="font-mono text-xs">has_branch_access</span> helper functions scoped to{' '}
                  <span className="font-mono text-xs">auth.uid()</span>.
                </p>
              </div>

              <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-[#064E3B] font-semibold text-sm">
                  <BookOpen className="h-4 w-4" />
                  <span>Strict Double-Entry Accounting Engine</span>
                </div>
                <p className="mt-2.5 text-sm text-[#4B5852] leading-relaxed">
                  All monetary columns use <span className="font-mono text-xs">NUMERIC(19,4)</span>. Atomic RPCs
                  enforce <span className="font-mono text-xs">total_debit = total_credit</span>, accounting period
                  locks, idempotency keys, and database triggers that block editing or deleting posted journals or audit logs.
                </p>
              </div>

              <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-[#064E3B] font-semibold text-sm">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Segregation of Duties & Approvals</span>
                </div>
                <p className="mt-2.5 text-sm text-[#4B5852] leading-relaxed">
                  Role templates (Business Owner, Finance Manager, Accountant, Cashier, Employee, Auditor) map to 18
                  granular permission codes. When enabled, RLS blocks users from approving their own submitted transactions.
                </p>
              </div>

              <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-[#064E3B] font-semibold text-sm">
                  <Database className="h-4 w-4" />
                  <span>AI Intelligence & SamTill Security</span>
                </div>
                <p className="mt-2.5 text-sm text-[#4B5852] leading-relaxed">
                  The AI Financial Assistant runs exclusively on the server via <span className="font-mono text-xs">/api/ai/chat</span>,
                  forwarding the caller&apos;s Supabase JWT so Gemini only reads authorized ledger figures. SamTill POS
                  events require HMAC-SHA256 verification and unique idempotency keys.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'readiness' && (
            <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#DDE4E0]">
                <h2 className="font-display text-base font-bold text-[#080B09]">Implementation & Integration Readiness</h2>
                <p className="text-xs text-[#4B5852] mt-0.5">
                  Honest status of implemented platform modules versus external credentials pending configuration.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F2F5F3] text-xs font-semibold text-[#4B5852] border-b border-[#DDE4E0]">
                    <tr>
                      <th className="px-6 py-3">Module / Integration</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE4E0]">
                    {[
                      {
                        mod: 'Database Schema, RPCs & RLS Migrations',
                        status: 'Ready to Apply',
                        tone: 'emerald',
                        detail: '4 versioned SQL files covering 45+ tables, atomic double-entry posting, immutability triggers, and private storage.',
                      },
                      {
                        mod: 'Supabase Auth, Onboarding & Multi-Branch Shell',
                        status: 'Awaiting Credentials',
                        tone: 'amber',
                        detail: 'Real email/password auth, workspace bootstrap RPC, branch switcher, and scoped Realtime subscriptions ready.',
                      },
                      {
                        mod: 'Financial Command Centre & Apache ECharts',
                        status: 'Built (Real Data Only)',
                        tone: 'emerald',
                        detail: 'Reads posted ledger entries from PostgreSQL. Displays honest empty states when no transactions exist.',
                      },
                      {
                        mod: 'Accounting, Banking, Reconciliation, AR/AP & Reports',
                        status: 'Built (Real Data Only)',
                        tone: 'emerald',
                        detail: 'Exact minor-unit math, CSV statement validation, inter-branch eliminations, formula-safe CSV export.',
                      },
                      {
                        mod: 'AI Financial Intelligence (Gemini)',
                        status: config.aiConfigured ? 'Key Detected' : 'Awaiting Key',
                        tone: config.aiConfigured ? 'emerald' : 'amber',
                        detail: 'Server-side /api/ai/chat route strictly scoped to verified user JWT and RLS-authorized ledger figures.',
                      },
                      {
                        mod: 'SamTill POS Webhook',
                        status: config.samtillWebhookConfigured ? 'Configured' : 'Not Connected',
                        tone: config.samtillWebhookConfigured ? 'emerald' : 'neutral',
                        detail: 'HMAC-verified idempotent ingestion endpoint built at /api/integrations/samtill/events.',
                      },
                      {
                        mod: 'Live Bank / MTN MoMo / Telecel Cash Feeds',
                        status: 'Not Connected',
                        tone: 'neutral',
                        detail: 'Manual account classification and CSV/Excel statement reconciliation supported until provider API agreements exist.',
                      },
                      {
                        mod: 'Subscription Billing Gateway / Email / SMS',
                        status: 'Foundation Only',
                        tone: 'neutral',
                        detail: 'Configurable plan tables and notification centre ready; external payment/email/SMS delivery not simulated.',
                      },
                    ].map((row) => (
                      <tr key={row.mod} className="hover:bg-[#F8FAF9]">
                        <td className="px-6 py-3.5 font-medium text-[#080B09]">{row.mod}</td>
                        <td className="px-6 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              row.tone === 'emerald'
                                ? 'text-[#064E3B]'
                                : row.tone === 'amber'
                                ? 'text-amber-700'
                                : 'text-[#5A6761]'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-xs text-[#4B5852]">{row.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-[#DDE4E0] bg-white px-6 lg:px-10 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6761]">
          <span>Business Finance OS · Powered by SamTeck Digital</span>
          <span>Secure · Reliable · Intelligent · Zero Sample Data</span>
        </footer>
      </div>
    </div>
  );
};
