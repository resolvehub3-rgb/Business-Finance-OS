import React, { useCallback, useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { fetchPublicConfig, getSupabaseClient } from './lib/supabaseClient';
import type { Business, Profile, PublicAppConfig } from './types/domain';
import { SupabaseSetupView } from './components/SupabaseSetupView';
import { AuthView } from './components/AuthView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { WorkspaceShell } from './components/WorkspaceShell';
import { PlatformAdminShell } from './components/PlatformAdminShell';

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
  const [loading, setLoading] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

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

  const loadUserWorkspaces = useCallback(async () => {
    if (!supabase || !currentUserId) {
      setProfile(null);
      setBusinesses([]);
      setActiveBusinessId(null);
      setIsPlatformAdmin(false);
      setViewMode('auto');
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
      setIsPlatformAdmin(Boolean(adminRes.data));
      setBusinesses(memberBusinesses);
      setActiveBusinessId((prev) => {
        if (memberBusinesses.length === 0) return null;
        return prev && memberBusinesses.some((b) => b.id === prev) ? prev : memberBusinesses[0].id;
      });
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
    setLoadedUserId(null);
    setWorkspaceError(null);
  };

  const resolvingUserWorkspace = Boolean(
    session && (workspaceLoading || loadedUserId !== session.user.id)
  );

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

  // Real Supabase Authentication screen
  if (!session) {
    return <AuthView supabase={supabase} />;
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
        onSignOut={() => void handleSignOut()}
        onComplete={async (businessId) => {
          setActiveBusinessId(businessId);
          setViewMode('business');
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
      onSignOut={() => void handleSignOut()}
    />
  );
}
