import React, { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Business } from '../../types/domain';
import type { EntitlementSnapshot } from '../../types/subscription';
import {
  formatStructuredAsCleanText,
  parseFallbackProseToStructured,
  sanitizePlainText,
  sanitizeStructuredResponse,
  type AiFinancialResponse,
} from '../../lib/aiFormat';
import { formatDate } from '../../lib/format';

interface AiAssistantViewProps {
  supabase: SupabaseClient;
  business: Business;
  selectedBranchId: string | 'all';
  aiConfigured: boolean;
  entitlements?: EntitlementSnapshot | null;
  onOpenBilling?: () => void;
  onCreditsChanged?: () => Promise<void>;
  initialQuestion?: string | null;
  onClearInitialQuestion?: () => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  structured?: AiFinancialResponse;
  meta?: string;
  timestamp: string;
}

const SUGGESTED_QUESTIONS = [
  {
    title: 'Revenue & Profitability',
    prompt: 'How much revenue and net profit did my business generate, and what does it mean?',
  },
  {
    title: 'Branch Comparison',
    prompt: 'Which branch performed best and how do their revenue and expenses compare?',
  },
  {
    title: 'Expense Drivers',
    prompt: 'What are my largest expense categories and where should I look first?',
  },
  {
    title: 'Cash & Overdue Risk',
    prompt: 'Do I have overdue invoices or upcoming supplier bills affecting my cash flow?',
  },
];

function StatusBadge({ status }: { status: AiFinancialResponse['dataStatus'] }) {
  if (status === 'verified_data') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#064E3B]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Verified Posted Ledger
      </span>
    );
  }
  if (status === 'no_posted_data') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F2F5F3] border border-[#DDE4E0] text-[11px] font-semibold text-[#4B5852]">
        <Info className="h-3.5 w-3.5" />
        No Posted Entries Yet
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
      <AlertCircle className="h-3.5 w-3.5" />
      Limited Ledger Data
    </span>
  );
}

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({
  supabase,
  business,
  selectedBranchId,
  aiConfigured,
  entitlements,
  onOpenBilling,
  onCreditsChanged,
  initialQuestion,
  onClearInitialQuestion,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const credit = entitlements?.aiCredits ?? null;
  const creditsExhausted = Boolean(credit && credit.totalCredits > 0 && credit.remainingCredits <= 0);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const askQuestion = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    setErrorMsg(null);

    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.structured ? formatStructuredAsCleanText(m.structured) : sanitizePlainText(m.content),
    }));

    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { role: 'user', content: trimmed, timestamp: timeLabel }]);
    setInput('');
    setLoading(true);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Your session has expired. Please sign in again.');

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId: business.id,
          branchId: selectedBranchId === 'all' ? null : selectedBranchId,
          periodLabel: 'All Posted Dates',
          question: trimmed,
          history: priorHistory,
        }),
      });
      const payload = (await res.json()) as {
        answer?: string;
        structured?: AiFinancialResponse;
        model?: string;
        scope?: {
          businessName?: string;
          baseCurrency?: string;
          branchScopeLabel: string;
          periodLabel?: string;
          postedJournalCount: number;
        };
        error?: string;
      };
      if (!res.ok || (!payload.answer && !payload.structured)) {
        throw new Error(payload.error || 'AI service could not complete this request.');
      }

      const fallbackStatus: AiFinancialResponse['dataStatus'] =
        payload.scope?.postedJournalCount === 0 ? 'no_posted_data' : 'verified_data';

      const structured = payload.structured
        ? sanitizeStructuredResponse(payload.structured, fallbackStatus)
        : parseFallbackProseToStructured(payload.answer ?? '', fallbackStatus);

      const cleanText = formatStructuredAsCleanText(structured);
      const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: cleanText,
          structured,
          meta: payload.scope
            ? `${payload.scope.branchScopeLabel} · ${payload.scope.periodLabel ?? 'All Posted Dates'} · ${payload.scope.postedJournalCount} posted entries`
            : undefined,
          timestamp: replyTime,
        },
      ]);
      if (onCreditsChanged) {
        void onCreditsChanged();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Financial Intelligence service.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuestion) {
      void askQuestion(initialQuestion);
      onClearInitialQuestion?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  const handleCopy = async (idx: number, msg: ChatMessage) => {
    try {
      const text = msg.structured ? formatStructuredAsCleanText(msg.structured) : sanitizePlainText(msg.content);
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 2000);
    } catch {
      // Clipboard may be restricted in some preview frames
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Executive Header */}
      <div className="bg-[#032219] text-white rounded-2xl p-6 flex flex-wrap items-center gap-5 border border-[#064E3B]">
        <img
          src="/assets/aistudio/robot_db224d58.jpeg"
          alt="Business Finance OS AI Assistant"
          className="h-24 w-32 object-cover rounded-xl shrink-0 border border-white/15"
          referrerPolicy="no-referrer"
        />
        <div className="flex-1 min-w-[240px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight">AI Financial Intelligence</h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-semibold text-emerald-100">
              {business.base_currency}
            </span>
          </div>
          <p className="text-xs text-emerald-100/80 mt-1.5 leading-relaxed max-w-2xl">
            Ask plain-language questions about {business.name} and receive clear, executive briefings grounded strictly
            in your posted PostgreSQL ledger entries. Read-only analysis — never invents figures or modifies records.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-emerald-200/90">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              {aiConfigured ? 'Live Ledger Analysis Ready' : 'AI service unavailable'}
            </span>
            {credit && credit.totalCredits > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono tabular-nums">
                {credit.remainingCredits} / {credit.totalCredits} AI credits left
              </span>
            )}
            <span className="text-emerald-200/60">
              Scope: {selectedBranchId === 'all' ? 'All Authorized Branches' : 'Selected Branch'}
            </span>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-medium text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New Brief</span>
          </button>
        )}
      </div>

      {credit && credit.warningLevel && credit.totalCredits > 0 && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
            credit.warningLevel === '100%'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>
            {credit.warningLevel === '100%'
              ? `Monthly AI credits exhausted (100%). Resets on ${credit.cycleEnd ? formatDate(credit.cycleEnd) : 'next billing cycle'}. Your accounting records and reports remain fully accessible.`
              : `Your business has used ${credit.usagePercent}% of its monthly AI credit allowance (${credit.remainingCredits} remaining).`}
          </span>
          {onOpenBilling && (
            <button type="button" onClick={onOpenBilling} className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white font-semibold cursor-pointer">
              Manage Plan
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Conversation Workspace */}
      <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 min-h-[420px] flex flex-col justify-between gap-5">
        <div className="space-y-5 overflow-y-auto max-h-[62vh] pr-1 bfos-scroll">
          {messages.length === 0 ? (
            <div className="py-6 sm:py-8 space-y-6">
              <div className="text-center max-w-lg mx-auto space-y-1.5">
                <div className="inline-flex items-center justify-center h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064E3B] mb-1">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#080B09]">
                  What would you like explained today?
                </h2>
                <p className="text-xs text-[#4B5852] leading-relaxed">
                  Every briefing highlights verified figures, explains what each topic means in everyday business terms,
                  and outlines practical next steps.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 max-w-3xl mx-auto">
                {SUGGESTED_QUESTIONS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void askQuestion(item.prompt)}
                    disabled={loading}
                    className="group text-left p-4 rounded-xl bg-[#F8FAF9] hover:bg-[#064E3B] border border-[#DDE4E0] hover:border-[#064E3B] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold underline decoration-[#0B7A53]/50 underline-offset-4 text-[#080B09] group-hover:text-white group-hover:decoration-emerald-200/70">
                        {item.title}
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#064E3B] group-hover:text-white shrink-0" />
                    </div>
                    <p className="text-xs text-[#4B5852] group-hover:text-emerald-100/85 mt-1.5 leading-relaxed">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => {
              if (m.role === 'user') {
                return (
                  <div key={i} className="flex flex-col items-end">
                    <div className="rounded-2xl rounded-tr-sm px-4 py-3 bg-[#064E3B] text-white text-sm leading-relaxed max-w-[82%]">
                      {m.content}
                    </div>
                    <span className="text-[10px] text-[#5A6761] mt-1 px-1">{m.timestamp}</span>
                  </div>
                );
              }

              const brief = m.structured ?? parseFallbackProseToStructured(m.content);

              return (
                <article
                  key={i}
                  className="rounded-2xl bg-[#F8FAF9] border border-[#DDE4E0] overflow-hidden max-w-[96%]"
                >
                  {/* Brief Header */}
                  <div className="bg-white border-b border-[#DDE4E0] px-5 py-4 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="font-display text-base sm:text-lg font-bold text-[#080B09] underline decoration-[#064E3B] decoration-2 underline-offset-4">
                        {brief.title}
                      </h3>
                      <div className="text-[11px] text-[#5A6761]">
                        Business Finance OS Financial Briefing · {m.timestamp}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={brief.dataStatus} />
                      <button
                        type="button"
                        onClick={() => void handleCopy(i, m)}
                        aria-label="Copy briefing"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DDE4E0] bg-white hover:bg-[#F2F5F3] text-[11px] font-medium text-[#080B09] cursor-pointer"
                      >
                        {copiedIdx === i ? <Check className="h-3 w-3 text-[#064E3B]" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedIdx === i ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Brief Body */}
                  <div className="p-5 space-y-5 text-sm text-[#080B09]">
                    {/* Executive Summary */}
                    {brief.summary && (
                      <p className="leading-relaxed text-[#1F2A25] font-normal">{brief.summary}</p>
                    )}

                    {/* Verified Key Figures */}
                    {brief.keyFigures.length > 0 && (
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#064E3B] underline decoration-[#064E3B]/40 underline-offset-4 mb-2.5">
                          Key Verified Figures
                        </h4>
                        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {brief.keyFigures.map((fig, fi) => (
                            <div
                              key={fi}
                              className="bg-white border border-[#DDE4E0] rounded-xl p-3.5 space-y-1"
                            >
                              <div className="text-[11px] font-bold text-[#4B5852]">{fig.label}</div>
                              <div className="font-mono text-base font-bold text-[#064E3B] tabular-nums">
                                {fig.value}
                              </div>
                              {fig.note && (
                                <p className="text-[11px] text-[#5A6761] leading-snug">{fig.note}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Explained Analytical Sections */}
                    {brief.sections.map((section, si) => (
                      <section
                        key={si}
                        className="bg-white border border-[#DDE4E0] rounded-xl p-4 sm:p-5 space-y-3"
                      >
                        {section.heading && (
                          <h4 className="font-display text-sm sm:text-base font-bold text-[#080B09] underline decoration-[#0B7A53]/70 decoration-2 underline-offset-4">
                            {section.heading}
                          </h4>
                        )}
                        {section.explanation && (
                          <p className="text-sm text-[#2A3731] leading-relaxed">{section.explanation}</p>
                        )}
                        {section.points.length > 0 && (
                          <div className="space-y-2.5 pt-1">
                            {section.points.map((pt, pi) => (
                              <div
                                key={pi}
                                className="pl-3.5 border-l-2 border-[#0B7A53] text-sm leading-relaxed"
                              >
                                {pt.label && (
                                  <span className="font-bold text-[#080B09] underline decoration-[#064E3B]/30 underline-offset-2 mr-1.5">
                                    {pt.label}:
                                  </span>
                                )}
                                <span className="text-[#2A3731]">{pt.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    ))}

                    {/* Recommended Next Steps */}
                    {brief.nextSteps.length > 0 && (
                      <section className="bg-[#EEF4F1] border border-[#C9DDD4] rounded-xl p-4 sm:p-5 space-y-3">
                        <h4 className="font-display text-sm font-bold text-[#064E3B] underline decoration-[#064E3B]/60 decoration-2 underline-offset-4">
                          Recommended Next Steps
                        </h4>
                        <ol className="space-y-2.5">
                          {brief.nextSteps.map((step, ni) => (
                            <li key={ni} className="flex items-start gap-3 text-sm leading-relaxed">
                              <span className="h-5 w-5 rounded-md bg-[#064E3B] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                                {ni + 1}
                              </span>
                              <div>
                                <span className="font-bold text-[#080B09] mr-1.5">{step.action}</span>
                                {step.reason && (
                                  <span className="text-[#2A3731]">— {step.reason}</span>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </section>
                    )}

                    {/* Verification Scope Footer */}
                    {m.meta && (
                      <div className="pt-2 border-t border-[#DDE4E0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6761]">
                        <span>Verified Scope: {m.meta}</span>
                        <span>Read-only ledger analysis</span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}

          {loading && (
            <div className="rounded-2xl bg-[#F8FAF9] border border-[#DDE4E0] p-5 max-w-[85%] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#064E3B]">
                <span className="h-2 w-2 rounded-full bg-[#0B7A53] animate-pulse" />
                <span>Reviewing posted ledger entries and preparing your briefing...</span>
              </div>
              <div className="space-y-2">
                <div className="h-3 w-2/5 rounded bg-[#DDE4E0] animate-pulse" />
                <div className="h-3 w-full rounded bg-[#E6ECE9] animate-pulse" />
                <div className="h-3 w-4/5 rounded bg-[#E6ECE9] animate-pulse" />
              </div>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Prompt Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(input);
          }}
          className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#DDE4E0]"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={creditsExhausted}
            placeholder={
              creditsExhausted
                ? 'Monthly AI credits exhausted — upgrade or wait for renewal date.'
                : 'Ask a question about revenue, cash flow, branches, expenses, or overdue invoices...'
            }
            className="flex-1 px-4 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/15 focus:border-[#064E3B] disabled:bg-[#F2F5F3]"
          />
          <button
            type="submit"
            disabled={loading || creditsExhausted || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>Analyze</span>
          </button>
        </form>
      </div>
    </div>
  );
};
