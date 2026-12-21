import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { fetchPublicConfig, getSupabaseClient } from './lib/supabaseClient';
import type { Business, Profile, PublicAppConfig } from './types/domain';
import type { EntitlementSnapshot } from './types/subscription';
import {
  applyPageSeo,
  normalizePathname,
  readPendingPlanSelection,
  savePendingPlanSelection,
  type PendingPlanSelection,
  type PublicPlansResponse,
  type PublicRoutePath,
} from './lib/marketing';
import { SupabaseSetupView } from './components/SupabaseSetupView';
import { AuthView } from './components/AuthView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { WorkspaceShell } from './components/WorkspaceShell';
import { PlatformAdminShell } from './components/PlatformAdminShell';
import { MarketingLayout } from './components/marketing/MarketingLayout';
import { HomePage } from './components/marketing/HomePage';
import { FeaturesPage } from './components/marketing/FeaturesPage';
import { SolutionsPage } from './components/marketing/SolutionsPage';
import { PricingPage } from './components/marketing/PricingPage';
import { ContactPage, EnterprisePage } from './components/marketing/ContactEnterprisePages';
import { AboutPage, FaqPage } from './components/marketing/AboutFaqPages';
import { LegalPage } from './components/marketing/LegalPage';

function isMarketingPath(path: PublicRoutePath): boolean {
  return ![
    '/login',
    '/register',
    '/app',
  ].includes(path);
}

export default function App() {
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [creatingNewBusiness, setCreatingNewBusiness] = useState(false);
  const [viewMode, setViewMode] = useState<'auto' | 'admin' | 'business'>('auto');
  const [initialWorkspaceNav, setInitialWorkspaceNav] = useState<'dashboard' | 'billing'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  // Public marketing routing & live DB pricing state
  const [currentPath, setCurrentPath] = useState<PublicRoutePath>(() =>
    normalizePathname(window.location.pathname)
  );
  const [pendingPlan, setPendingPlan] = useState<PendingPlanSelection | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const planParam = params.get('plan');
    const cycleParam = params.get('cycle');
    if (planParam) {
      const sel: PendingPlanSelection = {
        planCode: planParam.toLowerCase(),
        billingCycle: cycleParam === 'annual' ? 'annual' : 'monthly',
      };
      savePendingPlanSelection(sel);
      return sel;
    }
    return readPendingPlanSelection();
  });
  const [publicPlansData, setPublicPlansData] = useState<PublicPlansResponse | null>(null);
  const [publicPlansLoading, setPublicPlansLoading] = useState(true);

  const navigate = useCallback((nextPath: PublicRoutePath, query?: Record<string, string>) => {
    const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
    const targetUrl = `${nextPath}${qs}`;
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setCurrentPath(nextPath);
    applyPageSeo(nextPath);
  }, []);

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = normalizePathname(window.location.pathname);
      setCurrentPath(next);
      applyPageSeo(next);
    };
    window.addEventListener('popstate', onPopState);
    applyPageSeo(currentPath);
    return () => window.removeEventListener('popstate', onPopState);
  }, [currentPath]);

  // Load live public subscription plans from server (single source of truth)
  const loadPublicPlans = useCallback(async () => {
    setPublicPlansLoading(true);
    try {
      const res = await fetch('/api/public/plans', { cache: 'no-store' });
      const data = (await res.json()) as PublicPlansResponse;
      setPublicPlansData(data);
    } catch {
      setPublicPlansData({
        available: false,
        plans: [],
        activityPricing: [],
        paymentProviderConfigured: false,
        paymentProviderName: 'Moolre (Mobile Money & Card)',
        error: 'Unable to reach pricing service.',
      });
    } finally {
      setPublicPlansLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicPlans();
  }, [loadPublicPlans]);

  const loadConfig = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setBootError(null);
    try {
      const cfg = await fetchPublicConfig(forceRefresh);
      setConfig(cfg);
      const client = getSupabaseClient(cfg);
      setSupabase(client);
      if (client) {
        const { data } = await client.auth.getSession();
        setSession(data.session ?? null);
      } else {
        setSession(null);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to initialize application.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const currentUserId = session?.user?.id ?? null;
  const activeBusinessIdRef = useRef<string | null>(activeBusinessId);
  const pendingPlanRef = useRef<PendingPlanSelection | null>(pendingPlan);

  useEffect(() => {
    activeBusinessIdRef.current = activeBusinessId;
  }, [activeBusinessId]);

  useEffect(() => {
    pendingPlanRef.current = pendingPlan;
  }, [pendingPlan]);

  const loadUserWorkspaces = useCallback(async () => {
    if (!supabase || !currentUserId) {
      setProfile(null);
      setBusinesses([]);
      setActiveBusinessId(null);
      setIsPlatformAdmin(false);
      setViewMode('auto');
      setInitialWorkspaceNav('dashboard');
      setCreatingNewBusiness(false);
      setLoadedUserId(null);
      setWorkspaceError(null);
      setWorkspaceLoading(false);
      return;
    }

    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const [profRes, adminRes, membershipRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', currentUserId).maybeSingle(),
        supabase.from('platform_admins').select('user_id, role').eq('user_id', currentUserId).maybeSingle(),
        supabase.from('business_memberships').select('business_id').eq('user_id', currentUserId),
      ]);

      if (adminRes.error) throw adminRes.error;
      if (profRes.error) throw profRes.error;
      if (membershipRes.error) throw membershipRes.error;

      const memberBusinessIds = Array.from(
        new Set((membershipRes.data ?? []).map((m) => String(m.business_id)))
      );

      let memberBusinesses: Business[] = [];
      if (memberBusinessIds.length > 0) {
        const bizRes = await supabase
          .from('businesses')
          .select('*')
          .in('id', memberBusinessIds)
          .order('created_at', { ascending: true });
        if (bizRes.error) throw bizRes.error;
        memberBusinesses = (bizRes.data ?? []) as Business[];
      }

      setProfile((profRes.data as Profile | null) ?? null);
      const isAdmin = Boolean(adminRes.data);
      setIsPlatformAdmin(isAdmin);
      setBusinesses(memberBusinesses);

      const currentActiveBizId = activeBusinessIdRef.current;
      const resolvedBizId =
        memberBusinesses.length === 0
          ? null
          : currentActiveBizId && memberBusinesses.some((b) => b.id === currentActiveBizId)
          ? currentActiveBizId
          : memberBusinesses[0].id;
      setActiveBusinessId(resolvedBizId);

      // Authoritative subscription status routing check for returning / newly onboarded customers
      if (!isAdmin && resolvedBizId) {
        try {
          const { data: sessData } = await supabase.auth.getSession();
          const token = sessData.session?.access_token;
          if (token) {
            const entRes = await fetch(
              `/api/billing/entitlements?businessId=${encodeURIComponent(resolvedBizId)}`,
              { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
            );
            if (entRes.ok) {
              const entJson = (await entRes.json()) as { entitlements?: EntitlementSnapshot };
              const st = entJson.entitlements?.status;
              if (
                st &&
                ['pending_payment', 'expired', 'suspended', 'cancelled'].includes(st)
              ) {
                setInitialWorkspaceNav('billing');
              } else if (st === 'no_subscription' && pendingPlanRef.current) {
                setInitialWorkspaceNav('billing');
              } else {
                setInitialWorkspaceNav('dashboard');
              }
            }
          }
        } catch {
          // Keep dashboard usable if migration 0006 is not applied yet
          setInitialWorkspaceNav('dashboard');
        }
      }

      setLoadedUserId(currentUserId);
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to verify your account role and workspaces.'
      );
      setLoadedUserId(currentUserId);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [supabase, currentUserId]);

  useEffect(() => {
    void loadUserWorkspaces();
  }, [loadUserWorkspaces]);

  // Redirect authenticated users cleanly from /login or /register straight into /app
  useEffect(() => {
    if (session && (currentPath === '/login' || currentPath === '/register')) {
      navigate('/app');
    }
  }, [session, currentPath, navigate]);

  const selectedPlanLabel = useMemo(() => {
    if (!pendingPlan) return null;
    const match = publicPlansData?.plans.find((p) => p.code.toLowerCase() === pendingPlan.planCode.toLowerCase());
    const name = match?.name || pendingPlan.planCode.charAt(0).toUpperCase() + pendingPlan.planCode.slice(1);
    return `${name} (${pendingPlan.billingCycle === 'annual' ? 'Annual' : 'Monthly'})`;
  }, [pendingPlan, publicPlansData]);

  const handleSelectPlanFromMarketing = (planCode: string, cycle: 'monthly' | 'annual') => {
    const sel: PendingPlanSelection = { planCode: planCode.toLowerCase(), billingCycle: cycle };
    setPendingPlan(sel);
    savePendingPlanSelection(sel);
    if (session) {
      setInitialWorkspaceNav('billing');
      navigate('/app');
    } else {
      navigate('/register', { plan: sel.planCode, cycle: sel.billingCycle });
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setBusinesses([]);
    setActiveBusinessId(null);
    setIsPlatformAdmin(false);
    setCreatingNewBusiness(false);
    setViewMode('auto');
    setInitialWorkspaceNav('dashboard');
    setLoadedUserId(null);
    setWorkspaceError(null);
    navigate('/');
  };

  const resolvingUserWorkspace = Boolean(
    session && (workspaceLoading || loadedUserId !== session.user.id)
  );

  // Render public marketing pages directly without blocking on auth setup when unauthenticated
  const renderMarketingPage = () => {
    const plans = publicPlansData?.plans ?? [];
    let content: React.ReactNode;
    switch (currentPath) {
      case '/features':
        content = <FeaturesPage onNavigate={navigate} />;
        break;
      case '/solutions':
        content = <SolutionsPage onNavigate={navigate} />;
        break;
      case '/pricing':
        content = (
          <PricingPage
            plansData={publicPlansData}
            loading={publicPlansLoading}
            onSelectPlan={handleSelectPlanFromMarketing}
            onNavigate={navigate}
          />
        );
        break;
      case '/enterprise':
        content = <EnterprisePage />;
        break;
      case '/about':
        content = <AboutPage onNavigate={navigate} />;
        break;
      case '/contact':
        content = <ContactPage onNavigate={navigate} />;
        break;
      case '/faq':
        content = <FaqPage onNavigate={navigate} />;
        break;
      case '/legal/terms':
        content = <LegalPage kind="terms" onNavigate={navigate} />;
        break;
      case '/legal/privacy':
        content = <LegalPage kind="privacy" onNavigate={navigate} />;
        break;
      case '/legal/billing':
        content = <LegalPage kind="billing" onNavigate={navigate} />;
        break;
      case '/legal/refunds':
        content = <LegalPage kind="refunds" onNavigate={navigate} />;
        break;
      case '/':
      default:
        content = (
          <HomePage
            plans={plans}
            plansLoading={publicPlansLoading}
            onNavigate={navigate}
            onSelectPlan={handleSelectPlanFromMarketing}
          />
        );
        break;
    }

    return (
      <MarketingLayout
        currentPath={currentPath}
        onNavigate={navigate}
        isAuthenticated={Boolean(session)}
        onGoToDashboard={() => navigate('/app')}
      >
        {content}
      </MarketingLayout>
    );
  };

  // Moolre redirect callback (?billing_ref=...) always enters the authenticated app flow
  const hasBillingCallback =
    new URLSearchParams(window.location.search).has('billing_ref') ||
    new URLSearchParams(window.location.search).has('reference') ||
    new URLSearchParams(window.location.search).has('trxref');

  // Public marketing pages stay accessible even if signed in (unless arriving from billing redirect)
  if (!hasBillingCallback && isMarketingPath(currentPath)) {
    return renderMarketingPage();
  }

  if (loading || resolvingUserWorkspace) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center">
        <div className="text-sm font-medium text-[#064E3B]">Loading Business Finance OS...</div>
      </div>
    );
  }

  if (bootError || !config) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-bold text-[#080B09]">Connection Error</h1>
          <p className="text-xs text-[#4B5852]">{bootError || 'Could not load server configuration.'}</p>
          <button
            type="button"
            onClick={() => void loadConfig(true)}
            className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Honest Setup Console when Supabase credentials are not yet configured
  if (!config.supabaseConfigured || !supabase) {
    return <SupabaseSetupView config={config} onRetryConfig={() => void loadConfig(true)} />;
  }

  // Real Supabase Authentication screen (/login, /register, or unauthenticated /app)
  if (!session) {
    return (
      <AuthView
        supabase={supabase}
        initialMode={currentPath === '/register' ? 'signup' : 'signin'}
        selectedPlanLabel={currentPath === '/register' ? selectedPlanLabel : null}
        onBackToSite={() => navigate('/')}
        onOpenLegal={(legalPath) => navigate(legalPath)}
      />
    );
  }

  // Surface role/workspace lookup errors instead of misrouting a super-admin into onboarding
  if (workspaceError) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-bold text-[#080B09]">Account Verification Failed</h1>
          <p className="text-xs text-[#4B5852]">{workspaceError}</p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void loadUserWorkspaces()}
              className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="px-4 py-2 rounded-lg border border-[#DDE4E0] text-[#080B09] text-xs font-semibold cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Explicit business creation flow (can be cancelled when returning to admin or an existing workspace)
  if (creatingNewBusiness) {
    return (
      <OnboardingWizard
        supabase={supabase}
        userEmail={session.user.email ?? ''}
        selectedPlanSummary={selectedPlanLabel}
        onSignOut={() => void handleSignOut()}
        onCancel={
          isPlatformAdmin || businesses.length > 0
            ? () => setCreatingNewBusiness(false)
            : undefined
        }
        onComplete={async (businessId) => {
          setCreatingNewBusiness(false);
          setViewMode('business');
          setActiveBusinessId(businessId);
          setInitialWorkspaceNav(pendingPlan ? 'billing' : 'dashboard');
          await loadUserWorkspaces();
        }}
      />
    );
  }

  // Route platform_admins directly to the dedicated SamTeck Super Admin Dashboard
  if (isPlatformAdmin && (viewMode === 'auto' || viewMode === 'admin')) {
    return (
      <PlatformAdminShell
        supabase={supabase}
        config={config}
        profile={profile}
        userEmail={session.user.email ?? ''}
        hasBusinessWorkspaces={businesses.length > 0}
        onOpenBusinessWorkspace={() => setViewMode('business')}
        onCreateBusinessWorkspace={() => setCreatingNewBusiness(true)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  // Business Onboarding Wizard when a tenant user has zero workspaces
  if (businesses.length === 0) {
    return (
      <OnboardingWizard
        supabase={supabase}
        userEmail={session.user.email ?? ''}
        selectedPlanSummary={selectedPlanLabel}
        onSignOut={() => void handleSignOut()}
        onComplete={async (businessId) => {
          setActiveBusinessId(businessId);
          setViewMode('business');
          setInitialWorkspaceNav('billing');
          await loadUserWorkspaces();
        }}
      />
    );
  }

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) ?? businesses[0];

  return (
    <WorkspaceShell
      supabase={supabase}
      config={config}
      profile={profile}
      businesses={businesses}
      activeBusiness={activeBusiness}
      onSelectBusiness={setActiveBusinessId}
      onCreateAnotherBusiness={() => setCreatingNewBusiness(true)}
      isPlatformAdmin={isPlatformAdmin}
      onOpenPlatformAdmin={isPlatformAdmin ? () => setViewMode('admin') : undefined}
      initialNav={initialWorkspaceNav}
      onOpenWebsite={() => navigate('/')}
      onSignOut={() => void handleSignOut()}
    />
  );
}
