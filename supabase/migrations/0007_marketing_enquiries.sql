-- Business Finance OS (SamTeck Digital)
-- Migration 0007: Marketing & Enterprise Enquiries
-- Strictly additive migration. Does not modify or delete any existing tables or records.

create table if not exists public.marketing_enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_type text not null default 'contact' check (enquiry_type in ('contact', 'enterprise')),
  full_name text not null,
  business_name text,
  email text not null,
  phone text,
  subject text,
  industry text,
  estimated_branches integer check (estimated_branches is null or estimated_branches >= 0),
  estimated_users integer check (estimated_users is null or estimated_users >= 0),
  requirements text,
  message text not null,
  source_path text not null default '/contact',
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'closed', 'spam')),
  admin_notes text,
  handled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_marketing_enquiries_type_status
  on public.marketing_enquiries (enquiry_type, status, created_at desc);

create index if not exists idx_marketing_enquiries_email
  on public.marketing_enquiries (lower(email));

-- Updated timestamp trigger (reuses existing trigger pattern safely)
create or replace function public.touch_marketing_enquiries_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_marketing_enquiries_updated on public.marketing_enquiries;
create trigger trg_marketing_enquiries_updated
  before update on public.marketing_enquiries
  for each row execute function public.touch_marketing_enquiries_updated_at();

alter table public.marketing_enquiries enable row level security;

-- Strict Super Admin only access for reading/updating/deleting enquiries.
-- Public inserts are performed strictly via the validated, rate-limited Express API endpoint
-- (/api/public/enquiries) using the server-side service role key so bots cannot bypass spam controls.
drop policy if exists "marketing_enquiries_admin_select" on public.marketing_enquiries;
create policy "marketing_enquiries_admin_select"
  on public.marketing_enquiries
  for select
  to authenticated
  using (public.is_platform_admin(auth.uid()));

drop policy if exists "marketing_enquiries_admin_update" on public.marketing_enquiries;
create policy "marketing_enquiries_admin_update"
  on public.marketing_enquiries
  for update
  to authenticated
  using (public.is_platform_admin(auth.uid()))
  with check (public.is_platform_admin(auth.uid()));

drop policy if exists "marketing_enquiries_admin_delete" on public.marketing_enquiries;
create policy "marketing_enquiries_admin_delete"
  on public.marketing_enquiries
  for delete
  to authenticated
  using (public.is_platform_admin(auth.uid()));
