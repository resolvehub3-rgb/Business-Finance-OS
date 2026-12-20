import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Bell,
  BookOpen,
  Bot,
  Building2,
  CheckSquare,
  FileBarChart2,
  FileText,
  Home,
  Landmark,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
  History,
  TrendingUp,
} from 'lucide-react';
import type {
  AccountingPeriod,
  AuditLogRecord,
  Branch,
  BudgetRecord,
  Business,
  ChartAccount,
  Customer,
  DocumentRecord,
  ExpenseRecord,
  FinancialAccount,
  IntegrationEventRecord,
  IntegrationRecord,
  InvoiceRecord,
  JournalEntryRecord,
  JournalLineRecord,
  NotificationRecord,
  Profile,
  PublicAppConfig,
  Supplier,
  SupplierBillRecord,
  TaxCodeRecord,
} from '../types/domain';
import { BrandMark } from './BrandMark';
import { DashboardView } from './views/DashboardView';
import { AccountingView } from './views/AccountingView';
import { BankingView } from './views/BankingView';
import { OperationsView } from './views/OperationsView';
import { ReportsView } from './views/ReportsView';
import { BranchesView } from './views/BranchesView';
import { AiAssistantView } from './views/AiAssistantView';
import { GovernanceView } from './views/GovernanceView';

interface WorkspaceShellProps {
  supabase: SupabaseClient;
  config: PublicAppConfig;
  profile: Profile | null;
  businesses: Business[];
  activeBusiness: Business;
  onSelectBusiness: (id: string) => void;
  onCreateAnotherBusiness: () => void;
  isPlatformAdmin: boolean;
  onOpenPlatformAdmin?: () => void;
  onSignOut: () => void;
}

type NavId =
  | 'dashboard'
  | 'accounting'
  | 'banking'
  | 'reconciliation'
  | 'sales'
  | 'payables'
  | 'contacts'
  | 'reports'
  | 'budgets'
  | 'branches'
  | 'ai'
  | 'documents'
  | 'audit'
  | 'settings'
  | 'platform_admin';

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  supabase,
  config,
  profile,
  businesses,
  activeBusiness,
  onSelectBusiness,
  onCreateAnotherBusiness,
  isPlatformAdmin,
  onOpenPlatformAdmin,
  onSignOut,
}) => {
  const [activeNav, setActiveNav] = useState<NavId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<string | 'all'>('all');
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [pendingAiQuestion, setPendingAiQuestion] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Live persisted workspace datasets
  const [branches, setBranches] = useState<Branch[]>([]);
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>([]);
  const [journalLines, setJournalLines] = useState<JournalLineRecord[]>([]);
  const [financialAccounts, setFinancialAccounts] = useState<FinancialAccount[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [supplierBills, setSupplierBills] = useState<SupplierBillRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [taxCodes, setTaxCodes] = useState<TaxCodeRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<IntegrationEventRecord[]>([]);

  const loadWorkspaceData = useCallback(async () => {
    setLoadError(null);
    const bid = activeBusiness.id;
    try {
      const [
        brRes,
        coaRes,
        perRes,
        jeRes,
        jlRes,
        faRes,
        custRes,
        supRes,
        invRes,
        billRes,
        expRes,
        notifRes,
        auditRes,
        docRes,
        taxRes,
        budRes,
        intRes,
        ieRes,
      ] = await Promise.all([
        supabase.from('branches').select('*').eq('business_id', bid).order('is_headquarters', { ascending: false }),
        supabase.from('chart_of_accounts').select('*').eq('business_id', bid).order('code'),
        supabase.from('accounting_periods').select('*').eq('business_id', bid).order('start_date', { ascending: false }),
        supabase.from('journal_entries').select('*, branches(name, code)').eq('business_id', bid).order('entry_date', { ascending: false }).limit(200),
        supabase.from('journal_lines').select('*, chart_of_accounts(code, name, account_type, normal_balance)').eq('business_id', bid).limit(1000),
        supabase.from('financial_accounts').select('*').eq('business_id', bid).order('name'),
        supabase.from('customers').select('*').eq('business_id', bid).order('name'),
        supabase.from('suppliers').select('*').eq('business_id', bid).order('name'),
        supabase.from('invoices').select('*, customers(name, company_name, email)').eq('business_id', bid).order('issue_date', { ascending: false }).limit(200),
        supabase.from('supplier_bills').select('*, suppliers(name, company_name, email)').eq('business_id', bid).order('bill_date', { ascending: false }).limit(200),
        supabase.from('expenses').select('*').eq('business_id', bid).order('expense_date', { ascending: false }).limit(200),
        supabase.from('notifications').select('*').eq('business_id', bid).order('created_at', { ascending: false }).limit(50),
        supabase.from('audit_logs').select('*').eq('business_id', bid).order('created_at', { ascending: false }).limit(100),
        supabase.from('documents').select('*').eq('business_id', bid).order('created_at', { ascending: false }),
        supabase.from('tax_codes').select('*').eq('business_id', bid).order('code'),
        supabase.from('budgets').select('*').eq('business_id', bid).order('fiscal_year', { ascending: false }),
        supabase.from('inventory_integrations').select('*').eq('business_id', bid),
        supabase.from('integration_events').select('*').eq('business_id', bid).order('received_at', { ascending: false }).limit(50),
      ]);

      setBranches((brRes.data ?? []) as Branch[]);
      setAccounts((coaRes.data ?? []) as ChartAccount[]);
      setPeriods((perRes.data ?? []) as AccountingPeriod[]);
      setJournalEntries((jeRes.data ?? []) as JournalEntryRecord[]);
      setJournalLines((jlRes.data ?? []) as JournalLineRecord[]);
      setFinancialAccounts((faRes.data ?? []) as FinancialAccount[]);
      setCustomers((custRes.data ?? []) as Customer[]);
      setSuppliers((supRes.data ?? []) as Supplier[]);
      setInvoices((invRes.data ?? []) as InvoiceRecord[]);
      setSupplierBills((billRes.data ?? []) as SupplierBillRecord[]);
      setExpenses((expRes.data ?? []) as ExpenseRecord[]);
      setNotifications((notifRes.data ?? []) as NotificationRecord[]);
      setAuditLogs((auditRes.data ?? []) as AuditLogRecord[]);
      setDocuments((docRes.data ?? []) as DocumentRecord[]);
      setTaxCodes((taxRes.data ?? []) as TaxCodeRecord[]);
      setBudgets((budRes.data ?? []) as BudgetRecord[]);
      setIntegrations((intRes.data ?? []) as IntegrationRecord[]);
      setIntegrationEvents((ieRes.data ?? []) as IntegrationEventRecord[]);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to refresh financial data.');
    }
  }, [supabase, activeBusiness.id]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Scoped Supabase Realtime subscription strictly filtered to active business_id
  useEffect(() => {
    setRealtimeStatus('connecting');
    const bid = activeBusiness.id;
    const channel = supabase
      .channel(`bfos-business-${bid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'journal_entries', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supplier_bills', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branches', filter: `business_id=eq.${bid}` }, () => void loadWorkspaceData())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtimeStatus('offline');
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, activeBusiness.id, loadWorkspaceData]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const navItems: Array<{ id: NavId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'accounting', label: 'Accounting', icon: BookOpen },
    { id: 'banking', label: 'Cash & Banking', icon: Landmark },
    { id: 'reconciliation', label: 'Reconciliation', icon: CheckSquare },
    { id: 'sales', label: 'Sales & Invoicing', icon: Receipt },
    { id: 'payables', label: 'Expenses & Payables', icon: Wallet },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'reports', label: 'Reports & Analytics', icon: FileBarChart2 },
    { id: 'budgets', label: 'Budgets & Forecasts', icon: TrendingUp },
    { id: 'branches', label: 'Branches', icon: Building2 },
    { id: 'ai', label: 'AI Assistant', icon: Bot },
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'audit', label: 'Audit Trail', icon: History },
    { id: 'settings', label: 'Settings & Admin', icon: Settings },
  ];

  if (isPlatformAdmin) {
    navItems.push({ id: 'platform_admin', label: 'Platform Admin', icon: Shield });
  }

  const handleMarkAllRead = async () => {
    await supabase.from('notifications').update({ is_read: true }).eq('business_id', activeBusiness.id).eq('is_read', false);
    await loadWorkspaceData();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between p-4 bg-[#032219] text-white">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="pb-4 border-b border-white/10 flex items-center justify-between">
          <BrandMark variant="light" subtitle="Grow. Manage. Thrive." />
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-white/70 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="py-3 border-b border-white/10">
          <label htmlFor="ws-select" className="block text-[10px] uppercase tracking-wider text-emerald-200/60 mb-1">
            Workspace
          </label>
          <select
            id="ws-select"
            value={activeBusiness.id}
            onChange={(e) => {
              if (e.target.value === '__new__') onCreateAnotherBusiness();
              else onSelectBusiness(e.target.value);
            }}
            className="w-full rounded-lg bg-white/10 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id} className="text-[#080B09]">
                {b.name}
              </option>
            ))}
            <option value="__new__" className="text-[#080B09]">+ Create new business</option>
          </select>
        </div>

        <nav aria-label="Primary navigation" className="mt-3 space-y-0.5 overflow-y-auto flex-1 pr-1 bfos-scroll-dark">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'platform_admin' && onOpenPlatformAdmin) {
                    onOpenPlatformAdmin();
                    setMobileMenuOpen(false);
                    return;
                  }
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                  active ? 'bg-[#0B7A53] text-white' : 'text-emerald-100/75 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-emerald-200/70">
        <span>SamTeck Digital Ltd</span>
        <span className="font-mono">{activeBusiness.base_currency}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F2F5F3] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{sidebarContent}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#DDE4E0] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#DDE4E0] text-[#080B09]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block text-sm font-semibold text-[#080B09] truncate">
              {activeBusiness.name}
            </div>
            <select
              aria-label="Branch scope"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#DDE4E0] text-xs bg-[#F2F5F3] text-[#080B09] font-medium"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                realtimeStatus === 'live'
                  ? 'bg-emerald-50 text-[#064E3B] border border-emerald-200'
                  : realtimeStatus === 'connecting'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-[#F2F5F3] text-[#5A6761] border border-[#DDE4E0]'
              }`}
              title="Supabase Realtime channel status"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  realtimeStatus === 'live'
                    ? 'bg-[#0B7A53]'
                    : realtimeStatus === 'connecting'
                    ? 'bg-amber-500'
                    : 'bg-[#5A6761]'
                }`}
              />
              {realtimeStatus === 'live' ? 'Live' : realtimeStatus === 'connecting' ? 'Connecting' : 'Offline'}
            </span>

            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg border border-[#DDE4E0] hover:bg-[#F2F5F3] cursor-pointer"
              >
                <Bell className="h-4 w-4 text-[#080B09]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#DDE4E0] rounded-xl shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F0]">
                    <span className="text-xs font-bold text-[#080B09]">Notifications</span>
                    {unreadCount > 0 && (
                      <button type="button" onClick={() => void handleMarkAllRead()} className="text-[11px] font-medium text-[#064E3B] hover:underline cursor-pointer">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="mt-2 max-h-60 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#5A6761] py-4 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="text-xs p-2 rounded-lg bg-[#F8FAF9]">
                          <div className="font-semibold text-[#080B09]">{n.title}</div>
                          <div className="text-[#4B5852] mt-0.5">{n.body}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden md:block text-right leading-tight">
              <div className="text-xs font-semibold text-[#080B09]">{profile?.full_name || 'User'}</div>
              <div className="text-[10px] text-[#5A6761]">{profile?.email}</div>
            </div>

            <button
              type="button"
              aria-label="Sign out"
              onClick={onSignOut}
              className="p-2 rounded-lg border border-[#DDE4E0] hover:bg-[#F2F5F3] text-[#4B5852] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full ${activeNav !== 'ai' ? 'pb-24' : ''}`}>
          {loadError && (
            <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {loadError}
            </div>
          )}

          {activeNav === 'dashboard' && (
            <DashboardView
              business={activeBusiness}
              branches={branches}
              selectedBranchId={selectedBranchId}
              journalEntries={journalEntries}
              journalLines={journalLines}
              financialAccounts={financialAccounts}
              invoices={invoices}
              supplierBills={supplierBills}
              notifications={notifications}
              userName={profile?.full_name || 'User'}
              onNavigate={(v) => setActiveNav(v as NavId)}
              onAskAi={(q) => {
                setPendingAiQuestion(q);
                setActiveNav('ai');
              }}
            />
          )}

          {activeNav === 'accounting' && (
            <AccountingView
              supabase={supabase}
              business={activeBusiness}
              branches={branches}
              selectedBranchId={selectedBranchId}
              accounts={accounts}
              periods={periods}
              journalEntries={journalEntries}
              journalLines={journalLines}
              onRefresh={loadWorkspaceData}
            />
          )}

          {(activeNav === 'banking' || activeNav === 'reconciliation') && (
            <BankingView
              supabase={supabase}
              business={activeBusiness}
              branches={branches}
              accounts={accounts}
              financialAccounts={financialAccounts}
              journalEntries={journalEntries}
              journalLines={journalLines}
              mode={activeNav}
              onRefresh={loadWorkspaceData}
            />
          )}

          {(activeNav === 'sales' || activeNav === 'payables' || activeNav === 'contacts') && (
            <OperationsView
              supabase={supabase}
              business={activeBusiness}
              branches={branches}
              financialAccounts={financialAccounts}
              customers={customers}
              suppliers={suppliers}
              invoices={invoices}
              supplierBills={supplierBills}
              expenses={expenses}
              mode={activeNav}
              onRefresh={loadWorkspaceData}
            />
          )}

          {(activeNav === 'reports' || activeNav === 'budgets') && (
            <ReportsView
              business={activeBusiness}
              selectedBranchId={selectedBranchId}
              accounts={accounts}
              journalEntries={journalEntries}
              journalLines={journalLines}
              invoices={invoices}
              supplierBills={supplierBills}
              budgets={budgets}
              mode={activeNav}
            />
          )}

          {activeNav === 'branches' && (
            <BranchesView
              supabase={supabase}
              business={activeBusiness}
              branches={branches}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeNav === 'ai' && (
            <AiAssistantView
              supabase={supabase}
              business={activeBusiness}
              selectedBranchId={selectedBranchId}
              aiConfigured={config.aiConfigured}
              initialQuestion={pendingAiQuestion}
              onClearInitialQuestion={() => setPendingAiQuestion(null)}
            />
          )}

          {(activeNav === 'documents' || activeNav === 'audit' || activeNav === 'settings' || activeNav === 'platform_admin') && (
            <GovernanceView
              supabase={supabase}
              business={activeBusiness}
              documents={documents}
              auditLogs={auditLogs}
              taxCodes={taxCodes}
              integrations={integrations}
              integrationEvents={integrationEvents}
              samtillWebhookConfigured={config.samtillWebhookConfigured}
              mode={activeNav}
              onRefresh={loadWorkspaceData}
            />
          )}
        </main>
      </div>

      {/* Floating AI Assistant Robot Bubble */}
      {activeNav !== 'ai' && (
        <button
          type="button"
          onClick={() => {
            setActiveNav('ai');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="Open AI Financial Assistant"
          title="Ask AI Financial Assistant"
          className="group fixed bottom-5 right-5 z-40 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A53] focus-visible:ring-offset-2 cursor-pointer"
        >
          <span className="hidden sm:inline-flex items-center absolute right-full top-1/2 -translate-y-1/2 mr-3 px-3 py-1.5 rounded-full bg-[#032219] text-white text-xs font-semibold shadow-lg border border-emerald-400/30 opacity-0 translate-x-2 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-200 whitespace-nowrap">
            AI Assistant
          </span>
          <span className="relative block h-14 w-14 sm:h-16 sm:w-16 rounded-full overflow-hidden border-2 border-[#0B7A53] bg-[#032219] shadow-[0_8px_24px_rgba(3,34,25,0.38)] ring-4 ring-white/90 transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
            <img
              src="/assets/aistudio/robot_db224d58.jpeg"
              alt="AI Financial Assistant"
              className="h-full w-full object-cover object-[50%_26%] scale-125"
              referrerPolicy="no-referrer"
            />
          </span>
          <span
            aria-hidden="true"
            className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-[#10B981] border-2 border-white"
          />
        </button>
      )}
    </div>
  );
};
