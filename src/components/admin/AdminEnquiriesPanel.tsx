import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertTriangle, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { formatRelativeTime } from '../../lib/format';

interface EnquiryRow {
  id: string;
  enquiry_type: 'contact' | 'enterprise';
  full_name: string;
  business_name: string | null;
  email: string;
  phone: string | null;
  subject: string | null;
  industry: string | null;
  estimated_branches: number | null;
  estimated_users: number | null;
  requirements: string | null;
  message: string;
  status: 'new' | 'contacted' | 'qualified' | 'closed' | 'spam';
  admin_notes: string | null;
  created_at: string;
}

interface AdminEnquiriesPanelProps {
  supabase: SupabaseClient;
}

export const AdminEnquiriesPanel: React.FC<AdminEnquiriesPanelProps> = ({ supabase }) => {
  const [rows, setRows] = useState<EnquiryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'contact' | 'enterprise'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase
        .from('marketing_enquiries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        throw error;
      }
      setRows((data ?? []) as EnquiryRow[]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to load enquiries. Ensure migration 0007_marketing_enquiries.sql is applied.',
      });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  const handleStatusChange = async (id: string, status: EnquiryRow['status']) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error('Session expired.');

      const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'Could not update enquiry status.');
      setFeedback({ type: 'success', text: `Enquiry updated to "${status}".` });
      await loadEnquiries();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const visible = rows.filter((r) => filterType === 'all' || r.enquiry_type === filterType);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#DDE4E0] bg-white p-1 text-xs">
          {([
            ['all', `All (${rows.length})`],
            ['enterprise', `Enterprise (${rows.filter((r) => r.enquiry_type === 'enterprise').length})`],
            ['contact', `Contact (${rows.filter((r) => r.enquiry_type === 'contact').length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterType(key)}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                filterType === key ? 'bg-[#064E3B] text-white' : 'text-[#4B5852] hover:bg-[#F2F5F3]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadEnquiries()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDE4E0] bg-white text-xs font-semibold text-[#080B09] hover:bg-[#F2F5F3] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'
          }`}
        >
          {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#5A6761]">Loading enquiries...</div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#5A6761]">
            <Mail className="h-6 w-6 mx-auto mb-2 text-[#5A6761]/50" />
            No enquiries submitted yet.
          </div>
        ) : (
          <div className="divide-y divide-[#EEF2F0]">
            {visible.map((row) => (
              <div key={row.id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-[#080B09]">{row.full_name}</span>
                      {row.business_name && (
                        <span className="text-xs text-[#4B5852]">· {row.business_name}</span>
                      )}
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-[#F2F5F3] border border-[#DDE4E0] text-[#064E3B]">
                        {row.enquiry_type}
                      </span>
                    </div>
                    <div className="text-xs text-[#5A6761] mt-0.5">
                      {row.email}
                      {row.phone ? ` · ${row.phone}` : ''}
                      {' · '}
                      {formatRelativeTime(row.created_at)}
                    </div>
                  </div>

                  <select
                    aria-label={`Status for ${row.full_name}`}
                    disabled={busyId === row.id}
                    value={row.status}
                    onChange={(e) => void handleStatusChange(row.id, e.target.value as EnquiryRow['status'])}
                    className="px-2.5 py-1.5 rounded-lg border border-[#DDE4E0] text-xs font-semibold bg-[#F2F5F3] text-[#080B09]"
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="qualified">Qualified</option>
                    <option value="closed">Closed</option>
                    <option value="spam">Spam</option>
                  </select>
                </div>

                {(row.industry || row.estimated_branches !== null || row.estimated_users !== null) && (
                  <div className="text-xs text-[#37433D] flex flex-wrap gap-4">
                    {row.industry && <span><strong>Industry:</strong> {row.industry}</span>}
                    {row.estimated_branches !== null && <span><strong>Branches:</strong> {row.estimated_branches}</span>}
                    {row.estimated_users !== null && <span><strong>Users:</strong> {row.estimated_users}</span>}
                  </div>
                )}

                {row.requirements && (
                  <div className="text-xs text-[#37433D]">
                    <strong>Requirements:</strong> {row.requirements}
                  </div>
                )}

                <p className="text-sm text-[#2A3731] whitespace-pre-wrap leading-relaxed bg-[#F8FAF9] border border-[#EEF2F0] rounded-lg p-3">
                  {row.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
