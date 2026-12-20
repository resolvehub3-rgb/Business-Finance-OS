import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, FileText, ShieldCheck, Upload } from 'lucide-react';
import type {
  AuditLogRecord,
  Business,
  DocumentRecord,
  IntegrationEventRecord,
  IntegrationRecord,
  TaxCodeRecord,
} from '../../types/domain';
import { formatDate, formatRelativeTime } from '../../lib/format';

interface GovernanceViewProps {
  supabase: SupabaseClient;
  business: Business;
  documents: DocumentRecord[];
  auditLogs: AuditLogRecord[];
  taxCodes: TaxCodeRecord[];
  integrations: IntegrationRecord[];
  integrationEvents: IntegrationEventRecord[];
  samtillWebhookConfigured: boolean;
  mode: 'documents' | 'audit' | 'settings' | 'platform_admin';
  onRefresh: () => Promise<void>;
}

export const GovernanceView: React.FC<GovernanceViewProps> = ({
  supabase,
  business,
  documents,
  auditLogs,
  taxCodes,
  integrations,
  integrationEvents,
  samtillWebhookConfigured,
  mode,
  onRefresh,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Tax code form
  const [taxCode, setTaxCode] = useState('');
  const [taxName, setTaxName] = useState('');
  const [taxRate, setTaxRate] = useState('');

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'File exceeds the 25MB limit.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const storagePath = `${business.id}/general/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error: upErr } = await supabase.storage
        .from('bfos-documents')
        .upload(storagePath, file, { upsert: false });
      if (upErr) throw upErr;

      const { error: dbErr } = await supabase.from('documents').insert({
        business_id: business.id,
        entity_type: 'general',
        file_name: file.name,
        storage_path: storagePath,
        mime_type: file.type || 'application/octet-stream',
        file_size_bytes: file.size,
        upload_status: 'uploaded',
      });
      if (dbErr) throw dbErr;

      setFeedback({ type: 'success', text: 'Document stored securely in private business-scoped Supabase Storage.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadDoc = async (doc: DocumentRecord) => {
    const { data, error } = await supabase.storage
      .from('bfos-documents')
      .createSignedUrl(doc.storage_path, 60);
    if (error || !data?.signedUrl) {
      setFeedback({ type: 'error', text: 'Unable to generate secure download link.' });
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const handleAddTaxCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('tax_codes').insert({
        business_id: business.id,
        code: taxCode.trim().toUpperCase(),
        name: taxName.trim(),
        rate: Number(taxRate),
        jurisdiction: business.country,
        pricing_mode: 'exclusive',
      });
      if (error) throw error;
      setTaxCode('');
      setTaxName('');
      setTaxRate('');
      setFeedback({ type: 'success', text: 'Tax code configured.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not save tax code.' });
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'documents') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#080B09]">Document Vault</h1>
            <p className="text-sm text-[#4B5852] mt-0.5">
              Private Supabase Storage bucket scoped strictly to {business.name}.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer hover:bg-[#08634A]">
            <Upload className="h-4 w-4" />
            <span>{busy ? 'Uploading...' : 'Upload Document'}</span>
            <input type="file" onChange={handleUploadDoc} className="hidden" />
          </label>
        </div>

        {feedback && (
          <div className={`rounded-xl px-4 py-3 text-xs border flex items-center gap-2 ${feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'}`}>
            {feedback.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          {documents.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5A6761]">
              <FileText className="h-7 w-7 mx-auto mb-2 text-[#5A6761]/50" />
              No supporting documents uploaded yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-5 py-3">File Name</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Size</th>
                  <th className="px-5 py-3">Uploaded</th>
                  <th className="px-5 py-3 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-5 py-3 font-medium text-[#080B09]">{doc.file_name}</td>
                    <td className="px-5 py-3 text-[#4B5852]">{doc.mime_type}</td>
                    <td className="px-5 py-3 tabular-nums text-[#4B5852]">{(doc.file_size_bytes / 1024).toFixed(1)} KB</td>
                    <td className="px-5 py-3 text-[#4B5852]">{formatDate(doc.created_at)}</td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" onClick={() => void handleDownloadDoc(doc)} className="text-[#064E3B] font-semibold hover:underline cursor-pointer">
                        Signed Link
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'audit') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">Immutable Audit Trail</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Protected by PostgreSQL triggers preventing edits or deletions.
          </p>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5A6761]">No audit events recorded yet.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F2F5F3] text-[#4B5852] border-b border-[#DDE4E0]">
                <tr>
                  <th className="px-5 py-3">When</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Entity</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 text-[#4B5852] whitespace-nowrap">{formatRelativeTime(log.created_at)}</td>
                    <td className="px-5 py-3 font-mono font-semibold text-[#064E3B]">{log.action}</td>
                    <td className="px-5 py-3 text-[#4B5852]">{log.entity_type}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-[#4B5852] truncate max-w-md">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'platform_admin') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#080B09]">SamTeck Platform Administration</h1>
          <p className="text-sm text-[#4B5852] mt-0.5">
            Platform operations area. Separated from customer business ledgers; exceptional support access is audited.
          </p>
        </div>
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#064E3B] shrink-0 mt-0.5" />
          <div className="text-sm text-[#4B5852] leading-relaxed">
            Platform-wide administration requires an authorized row inside <span className="font-mono text-xs">public.platform_admins</span>.
            No fabricated revenue, user counts, or mock uptime figures are displayed here.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#080B09]">Settings &amp; Integrations</h1>
        <p className="text-sm text-[#4B5852] mt-0.5">
          Business configuration, configurable tax codes, and SamTill POS integration monitoring.
        </p>
      </div>

      {feedback && (
        <div className={`rounded-xl px-4 py-3 text-xs border flex items-center gap-2 ${feedback.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-[#064E3B]'}`}>
          {feedback.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="bg-white border border-[#DDE4E0] rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-[#080B09] mb-3">Business Profile</h2>
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div><div className="text-[#5A6761]">Business Name</div><div className="font-semibold text-[#080B09] mt-0.5">{business.name}</div></div>
          <div><div className="text-[#5A6761]">Base Currency</div><div className="font-semibold text-[#080B09] mt-0.5">{business.base_currency}</div></div>
          <div><div className="text-[#5A6761]">Time Zone</div><div className="font-semibold text-[#080B09] mt-0.5">{business.time_zone}</div></div>
          <div><div className="text-[#5A6761]">Accounting Basis</div><div className="font-semibold text-[#080B09] capitalize mt-0.5">{business.accounting_basis}</div></div>
          <div><div className="text-[#5A6761]">Inventory Valuation</div><div className="font-semibold text-[#080B09] capitalize mt-0.5">{business.inventory_valuation_method.replace('_', ' ')}</div></div>
          <div><div className="text-[#5A6761]">Segregation of Duties</div><div className="font-semibold text-[#064E3B] mt-0.5">{business.enforce_segregation_of_duties ? 'Enforced' : 'Disabled'}</div></div>
        </div>
      </div>

      <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#080B09]">Configurable Tax Codes</h2>
        <p className="text-xs text-[#4B5852]">
          No tax rates are permanently hardcoded. Configure current applicable tax rates (e.g. GRA rules) for your jurisdiction.
        </p>
        <form onSubmit={handleAddTaxCode} className="grid sm:grid-cols-4 gap-3">
          <input required value={taxCode} onChange={(e) => setTaxCode(e.target.value)} placeholder="Code (e.g. VAT-STD)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm font-mono" />
          <input required value={taxName} onChange={(e) => setTaxName(e.target.value)} placeholder="Name (e.g. Standard VAT)" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm" />
          <input required type="number" step="0.01" min="0" max="100" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="Rate %" className="px-3 py-2 rounded-lg border border-[#DDE4E0] text-sm tabular-nums" />
          <button type="submit" disabled={busy} className="py-2 px-4 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer">
            Add Tax Code
          </button>
        </form>
        {taxCodes.length > 0 && (
          <div className="divide-y divide-[#EEF2F0] text-xs pt-2">
            {taxCodes.map((tc) => (
              <div key={tc.id} className="py-2 flex justify-between">
                <span className="font-mono font-semibold">{tc.code} — {tc.name}</span>
                <span className="tabular-nums">{tc.rate}% ({tc.pricing_mode})</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#DDE4E0] rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#080B09]">SamTill POS Integration</h2>
          <span className={`text-xs font-semibold ${samtillWebhookConfigured ? 'text-[#064E3B]' : 'text-amber-700'}`}>
            {samtillWebhookConfigured ? 'Webhook Secret Configured' : 'Not Connected Yet'}
          </span>
        </div>
        <p className="text-xs text-[#4B5852]">
          Authenticated, idempotent ingestion endpoint available at <span className="font-mono">/api/integrations/samtill/events</span>.
          Connected integrations: {integrations.length} · Recorded events: {integrationEvents.length}.
        </p>
      </div>
    </div>
  );
};
