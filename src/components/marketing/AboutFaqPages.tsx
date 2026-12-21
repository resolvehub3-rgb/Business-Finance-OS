import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, MessageSquare, Search, ShieldCheck, Sparkles, Target, X } from 'lucide-react';
import { FAQ_ENTRIES, type PublicRoutePath } from '../../lib/marketing';

interface AboutPageProps {
  onNavigate: (path: PublicRoutePath) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => (
  <div className="bg-white">
    <section className="bg-[#032219] text-white py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">About</div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight max-w-3xl">
          Built to make business financial management clear, structured, and intelligent
        </h1>
      </div>
    </section>

    <section className="py-16 sm:py-20 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#080B09]">About Business Finance OS &amp; SamTeck Digital</h2>
        <p className="text-base sm:text-lg text-[#37433D] leading-relaxed">
          Business Finance OS is developed by SamTeck Digital to help businesses gain better control of their financial
          operations through integrated accounting, financial visibility and intelligent business insights.
        </p>
        <p className="text-sm sm:text-base text-[#4B5852] leading-relaxed">
          Many growing businesses rely on disconnected spreadsheets, paper receipts, and delayed reconciliations. That
          makes everyday questions—such as true cash position, overdue invoices, branch profitability, or top expense
          drivers—harder to answer than they should be. Business Finance OS addresses those challenges with a single
          PostgreSQL double-entry ledger, branch-level visibility, and ledger-grounded AI explanations.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {[
          {
            icon: Target,
            title: 'Structured Foundations',
            text: 'Atomic double-entry accounting, balanced journals, and exact decimal arithmetic instead of informal spreadsheets.',
          },
          {
            icon: Sparkles,
            title: 'Understandable Intelligence',
            text: 'AI financial briefings explain verified numbers clearly so owners and managers can act confidently.',
          },
          {
            icon: ShieldCheck,
            title: 'Control & Integrity',
            text: 'Row-level business isolation, audit trails, and server-verified subscription billing protect every workspace.',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="rounded-xl border border-[#DDE4E0] bg-[#F2F5F3] p-6 space-y-3">
              <Icon className="h-5 w-5 text-[#064E3B]" />
              <h3 className="font-display text-base font-bold text-[#080B09]">{card.title}</h3>
              <p className="text-sm text-[#4B5852] leading-relaxed">{card.text}</p>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-[#DDE4E0] bg-white p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#080B09]">Ready to see it in your own workspace?</h2>
          <p className="text-sm text-[#4B5852] mt-1">Create an account with SamTeck Digital and configure your business ledger.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/register')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] cursor-pointer"
        >
          <span>Get Started</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  </div>
);

interface FaqPageProps {
  onNavigate: (path: PublicRoutePath) => void;
}

export const FaqPage: React.FC<FaqPageProps> = ({ onNavigate }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openQuestions, setOpenQuestions] = useState<Set<string>>(
    () => new Set(FAQ_ENTRIES.slice(0, 2).map((item) => item.question))
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(FAQ_ENTRIES.map((item) => item.category)));
    return ['All', ...unique];
  }, []);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ENTRIES.filter((item) => {
      const matchesCat = selectedCategory === 'All' || item.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery]);

  const toggleQuestion = (question: string) => {
    setOpenQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(question)) {
        next.delete(question);
      } else {
        next.add(question);
      }
      return next;
    });
  };

  const allVisibleOpen =
    filteredEntries.length > 0 && filteredEntries.every((item) => openQuestions.has(item.question));

  const handleToggleAll = () => {
    if (allVisibleOpen) {
      setOpenQuestions((prev) => {
        const next = new Set(prev);
        filteredEntries.forEach((item) => next.delete(item.question));
        return next;
      });
    } else {
      setOpenQuestions((prev) => {
        const next = new Set(prev);
        filteredEntries.forEach((item) => next.add(item.question));
        return next;
      });
    }
  };

  const isOddCount = filteredEntries.length % 2 === 1;

  return (
    <div className="bg-[#F7F9F8]">
      {/* Dark Forest Hero Header */}
      <section className="bg-[#032219] text-white py-16 sm:py-20 border-b border-emerald-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
                Help Centre · FAQ
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1]">
                Frequently asked questions
              </h1>
              <p className="text-base text-emerald-100/80 max-w-2xl leading-relaxed">
                Clear, straightforward answers covering onboarding, subscriptions, Moolre payments, AI credits,
                multi-branch governance, and data security.
              </p>
            </div>

            <div className="lg:col-span-5">
              <label htmlFor="faq-search" className="sr-only">
                Search frequently asked questions
              </label>
              <div className="relative">
                <Search className="h-4 w-4 text-emerald-200/70 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="faq-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search FAQs (Moolre, billing, branches)..."
                  className="w-full pl-11 pr-10 py-3.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-emerald-100/55 focus:outline-none focus:bg-white/15 focus:border-emerald-300/60 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-emerald-100/70 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar + 2-Column FAQ Grid */}
      <section className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-[#DDE4E0]">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="FAQ categories">
            {categories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(category)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[#064E3B] border-[#064E3B] text-white'
                      : 'bg-white border-[#DDE4E0] text-[#37433D] hover:border-[#064E3B]/40 hover:text-[#064E3B]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
            <span className="text-xs font-medium text-[#4B5852]">
              {filteredEntries.length} {filteredEntries.length === 1 ? 'question' : 'questions'}
            </span>
            {filteredEntries.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="text-xs font-semibold text-[#064E3B] hover:text-[#0B7A53] underline underline-offset-4 cursor-pointer"
              >
                {allVisibleOpen ? 'Collapse all' : 'Expand all'}
              </button>
            )}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-[#DDE4E0] bg-white p-12 text-center space-y-3">
            <p className="font-display text-lg font-bold text-[#080B09]">No matching questions found</p>
            <p className="text-sm text-[#4B5852]">
              Try a different keyword or clear the active filter to browse all Business Finance OS FAQs.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#064E3B] text-[#064E3B] text-xs font-semibold hover:bg-[#064E3B] hover:text-white transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {filteredEntries.map((item) => {
              const open = openQuestions.has(item.question);
              const numberIndex = FAQ_ENTRIES.findIndex((e) => e.question === item.question) + 1;
              const formattedNum = String(numberIndex).padStart(2, '0');

              return (
                <article
                  key={item.question}
                  className={`rounded-2xl border bg-white transition-all duration-200 ${
                    open
                      ? 'border-[#064E3B]/45 shadow-sm shadow-[#064E3B]/5'
                      : 'border-[#DDE4E0] hover:border-[#064E3B]/30'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleQuestion(item.question)}
                    className="w-full p-6 text-left flex items-start justify-between gap-4 cursor-pointer"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
                        <span className="font-mono text-[#064E3B]/60">{formattedNum}</span>
                        <span className="text-[#DDE4E0]">·</span>
                        <span className="text-[#0B7A53]">{item.category}</span>
                      </div>
                      <h2 className="font-display text-[15px] sm:text-base font-bold text-[#080B09] leading-snug">
                        {item.question}
                      </h2>
                    </div>
                    <span
                      className={`mt-1 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        open
                          ? 'bg-[#064E3B] text-white'
                          : 'bg-[#F2F5F3] text-[#064E3B]'
                      }`}
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </button>

                  {open && (
                    <div className="px-6 pb-6 pt-3.5 border-t border-[#EEF2F0] text-sm text-[#4B5852] leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </article>
              );
            })}

            {/* Symmetrical support card fills the last slot when odd, or spans cleanly across both columns when even */}
            <div
              className={`rounded-2xl bg-[#032219] text-white p-6 flex flex-col justify-between gap-4 border border-[#064E3B] ${
                isOddCount ? 'sm:flex-row sm:items-center lg:flex-col lg:items-start' : 'lg:col-span-2 sm:flex-row sm:items-center'
              }`}
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>SamTeck Digital Support</span>
                </div>
                <h2 className="font-display text-base sm:text-lg font-bold tracking-tight">
                  Still have a question about your setup?
                </h2>
                <p className="text-xs sm:text-sm text-emerald-100/80 leading-relaxed max-w-xl">
                  Get help with onboarding, Enterprise quotations, or payment verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('/contact')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#064E3B] text-xs font-bold hover:bg-emerald-50 transition-colors cursor-pointer"
                >
                  <span>Contact Support</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/enterprise')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/20 text-white text-xs font-semibold hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <span>Enterprise Enquiry</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
