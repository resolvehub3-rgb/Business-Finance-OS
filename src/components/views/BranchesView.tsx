import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, Building2, CheckCircle2 } from 'lucide-react';
import type { Branch, Business } from '../../types/domain';
import type { EntitlementSnapshot } from '../../types/subscription';
import { checkResourceLimit } from '../../lib/entitlements';

interface BranchesViewProps {
  supabase: SupabaseClient;
  business: Business;
  branches: Branch[];
  entitlements?: EntitlementSnapshot | null;
  onOpenBilling?: () => void;
  onRefresh: () => Promise<void>;
}

export const BranchesView: React.FC<BranchesViewProps> = ({
  supabase,
  business,
  branches,
  entitlements,
  onOpenBilling,
  onRefresh,
}) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const branchCheck = checkResourceLimit(entitlements, 'branches', 1);

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error('Session expired. Please sign in again.');

      const res = await fetch('/api/branches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId: business.id,
          name: name.trim(),
          code: code.trim().toUpperCase(),
          city: city.trim() || null,
          address: address.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Unable to create branch.');

      setName('');
      setCode('');
      setCity('');
      setAddress('');
      setFeedback({ type: 'success', text: 'Branch created and isolated under this business workspace.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create branch.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (b: Branch) => {
    if (b.is_headquarters) return;
    setBusy(true);
    try {
      const next = b.status === 'active' ? 'inactive' : 'active';
      const { error } = await supabase.from('branches').update({ status: next }).eq('id', b.id);
      if (error) throw error;
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Status update failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Branch Management</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Manage operational branches under {business.name}. Inter-branch transfers are eliminated during consolidated reporting.
          </p>
        </div>
        {entitlements && (
          <div className="px-3 py-1.5 rounded-lg bg-white border border-[#DDE4E0] text-xs font-medium text-[#4B5852]">
            Branches: <strong className="text-[#080B09] tabular-nums">{entitlements.usage.branchesUsed} / {entitlements.limits.maxBranches ?? 'Custom'}</strong>
          </div>
        )}
      </div>

      {!branchCheck.allowed && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <span>{branchCheck.reason}</span>
          {onOpenBilling && (
            <button type="button" onClick={onOpenBilling} className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white font-semibold cursor-pointer">
              Upgrade Plan
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2 border ${
            feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
          }`}
        >
          {feedback.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleAddBranch} className="bg-white border border-[#DDE4E0] rounded-xl p-6 grid sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-[#4B5852] mb-1">Branch Name *</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tema Branch" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#4B5852] mb-1">Code *</label>
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="TM-02" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm font-mono" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#4B5852] mb-1">City</label>
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Tema" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#4B5852] mb-1">Address</label>
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address" className="w-full px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
        </div>
        <button type="submit" disabled={busy || !branchCheck.allowed} className="py-2 px-4 rounded-lg bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#08634A] disabled:opacity-50 cursor-pointer">
          Add Branch
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {branches.map((b) => (
          <div key={b.id} className="bg-white border border-[#DDE4E0] rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-[#064E3B] text-white flex items-center justify-center">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-[#080B09]">{b.name}</div>
                  <div className="text-xs font-mono text-[#5A6761]">{b.code}</div>
                </div>
              </div>
              <span className={`text-xs font-semibold capitalize ${b.status === 'active' ? 'text-[#064E3B]' : 'text-[#5A6761]'}`}>
                {b.status}
              </span>
            </div>
            <div className="text-xs text-[#4B5852]">
              {b.city || b.address ? `${b.city ?? ''} ${b.address ?? ''}`.trim() : 'No address recorded'}
              {b.is_headquarters && ' · Headquarters'}
            </div>
            {!b.is_headquarters && (
              <button
                type="button"
                onClick={() => handleToggleStatus(b)}
                className="text-xs font-semibold text-[#064E3B] hover:underline cursor-pointer"
              >
                {b.status === 'active' ? 'Deactivate branch' : 'Activate branch'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
