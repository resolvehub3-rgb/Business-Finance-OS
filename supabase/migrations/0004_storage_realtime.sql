-- Business Finance OS (SamTeck Digital)
-- Migration 0004: Private Document Storage & Supabase Realtime Publication

-- Private bucket for invoices, receipts, statements, and supporting documents
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bfos-documents',
  'bfos-documents',
  false,
  26214400,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/csv',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- Path format: <business_id>/<entity_type>/<filename>
create policy "bfos_docs_read" on storage.objects
  for select using (
    bucket_id = 'bfos-documents'
    and public.is_business_member((storage.foldername(name))[1]::uuid)
  );

create policy "bfos_docs_upload" on storage.objects
  for insert with check (
    bucket_id = 'bfos-documents'
    and public.is_business_member((storage.foldername(name))[1]::uuid)
  );

create policy "bfos_docs_delete" on storage.objects
  for delete using (
    bucket_id = 'bfos-documents'
    and public.has_business_permission((storage.foldername(name))[1]::uuid, 'settings.manage')
  );

-- Enable Supabase Realtime replication for live financial updates
-- (RLS policies above strictly scope realtime broadcasts to authorized users)
alter publication supabase_realtime add table public.journal_entries;
alter publication supabase_realtime add table public.invoices;
alter publication supabase_realtime add table public.supplier_bills;
alter publication supabase_realtime add table public.expenses;
alter publication supabase_realtime add table public.cash_transactions;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.approvals;
alter publication supabase_realtime add table public.branches;
alter publication supabase_realtime add table public.integration_events;
