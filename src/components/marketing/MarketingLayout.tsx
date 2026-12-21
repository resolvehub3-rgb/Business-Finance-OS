import React, { useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import type { PublicRoutePath } from '../../lib/marketing';
import { BrandMark } from '../BrandMark';

interface MarketingLayoutProps {
  currentPath: PublicRoutePath;
  onNavigate: (path: PublicRoutePath) => void;
  isAuthenticated: boolean;
  onGoToDashboard: () => void;
  children: React.ReactNode;
}

const NAV_LINKS: Array<{ path: PublicRoutePath; label: string }> = [
  { path: '/features', label: 'Features' },
  { path: '/solutions', label: 'Solutions' },
  { path: '/pricing', label: 'Pricing' },
  { path: '/about', label: 'About' },
  { path: '/faq', label: 'FAQ' },
  { path: '/contact', label: 'Contact' },
];

export const MarketingLayout: React.FC<MarketingLayoutProps> = ({
  currentPath,
  onNavigate,
  isAuthenticated,
  onGoToDashboard,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (path: PublicRoutePath) => {
    setMobileOpen(false);
    onNavigate(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#080B09]">
      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#064E3B] focus:text-white focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Sticky Navigation */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#DDE4E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => go('/')}
            className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#064E3B] rounded-lg cursor-pointer"
            aria-label="Business Finance OS Home"
          >
            <BrandMark variant="dark" subtitle="SamTeck Digital" />
          </button>

          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active = currentPath === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => go(item.path)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-[#064E3B] bg-[#F2F5F3] font-semibold'
                      : 'text-[#37433D] hover:text-[#064E3B] hover:bg-[#F2F5F3]/70'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] transition-colors cursor-pointer"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => go('/login')}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-[#080B09] hover:text-[#064E3B] hover:bg-[#F2F5F3] transition-colors cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => go('/register')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] transition-colors cursor-pointer"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="lg:hidden p-2 rounded-lg border border-[#DDE4E0] text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[#DDE4E0] bg-white px-4 pt-3 pb-5 space-y-2 shadow-lg">
            <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
              {NAV_LINKS.map((item) => {
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => go(item.path)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active ? 'bg-[#F2F5F3] text-[#064E3B] font-semibold' : 'text-[#080B09] hover:bg-[#F2F5F3]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-[#EEF2F0] flex flex-col gap-2">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onGoToDashboard();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#064E3B] text-white text-sm font-semibold cursor-pointer"
                >
                  Open Dashboard
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => go('/login')}
                    className="w-full py-2.5 px-4 rounded-lg border border-[#DDE4E0] text-[#080B09] text-sm font-semibold cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => go('/register')}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#064E3B] text-white text-sm font-semibold cursor-pointer"
                  >
                    Get Started
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer */}
      <footer className="bg-[#032219] text-white border-t border-[#064E3B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2 space-y-4">
            <BrandMark variant="light" subtitle="SamTeck Digital" />
            <p className="text-sm text-emerald-100/75 leading-relaxed max-w-sm">
              One platform. Complete financial visibility. Smarter business decisions. Structured accounting, cash-flow
              control, multi-branch reporting, and AI financial intelligence for growing businesses.
            </p>
            <div className="text-xs text-emerald-200/60">
              Developed by <span className="text-white font-semibold">SamTeck Digital</span>
            </div>
          </div>

          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300 mb-3">
              Product
            </h3>
            <ul className="space-y-2 text-sm text-emerald-100/80">
              <li><button type="button" onClick={() => go('/features')} className="hover:text-white cursor-pointer">Features</button></li>
              <li><button type="button" onClick={() => go('/solutions')} className="hover:text-white cursor-pointer">Solutions</button></li>
              <li><button type="button" onClick={() => go('/pricing')} className="hover:text-white cursor-pointer">Pricing</button></li>
              <li><button type="button" onClick={() => go('/enterprise')} className="hover:text-white cursor-pointer">Enterprise</button></li>
              <li><button type="button" onClick={() => go('/faq')} className="hover:text-white cursor-pointer">FAQ</button></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300 mb-3">
              Company
            </h3>
            <ul className="space-y-2 text-sm text-emerald-100/80">
              <li><button type="button" onClick={() => go('/about')} className="hover:text-white cursor-pointer">About Us</button></li>
              <li><button type="button" onClick={() => go('/contact')} className="hover:text-white cursor-pointer">Contact</button></li>
              <li><button type="button" onClick={() => go('/login')} className="hover:text-white cursor-pointer">Customer Login</button></li>
              <li><button type="button" onClick={() => go('/register')} className="hover:text-white cursor-pointer">Create Account</button></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300 mb-3">
              Legal
            </h3>
            <ul className="space-y-2 text-sm text-emerald-100/80">
              <li><button type="button" onClick={() => go('/legal/terms')} className="hover:text-white cursor-pointer">Terms of Service</button></li>
              <li><button type="button" onClick={() => go('/legal/privacy')} className="hover:text-white cursor-pointer">Privacy Policy</button></li>
              <li><button type="button" onClick={() => go('/legal/billing')} className="hover:text-white cursor-pointer">Subscription &amp; Billing</button></li>
              <li><button type="button" onClick={() => go('/legal/refunds')} className="hover:text-white cursor-pointer">Cancellation &amp; Refunds</button></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-emerald-200/65">
            <span>© {new Date().getFullYear()} Business Finance OS by SamTeck Digital. All rights reserved.</span>
            <span>Secure · Auditable · Built for Growing Businesses</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
