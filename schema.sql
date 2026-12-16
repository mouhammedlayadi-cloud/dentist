-- ============================================================================
-- Dr. Mohamed Zouaoui Dental Clinic — Complete CMS Schema (Supabase / Postgres)
-- Run once inside Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- 1. Admin profiles linked to Supabase Auth users
create table if not exists public.admin_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'admin' check (role in ('admin', 'secretary')),
  created_at timestamptz not null default now()
);

alter table public.admin_profiles enable row level security;

-- Helper function checking admin/secretary role securely
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_profiles
    where id = auth.uid()
      and role in ('admin', 'secretary')
  );
$$;

drop policy if exists "Admins can view own profile" on public.admin_profiles;
create policy "Admins can view own profile"
  on public.admin_profiles for select
  using (auth.uid() = id);

-- 2. Server-side opaque sessions (service_role only — zero client exposure)
create table if not exists public.admin_sessions (
  id bigserial primary key,
  token_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'admin',
  csrf_token text not null,
  expires_at bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_sessions_expires on public.admin_sessions(expires_at);
alter table public.admin_sessions enable row level security;
-- Intentionally NO client policies on admin_sessions (service_role bypasses RLS)

-- 3. Single-row site configuration (draft + published JSON)
create table if not exists public.site_config (
  id integer primary key check (id = 1),
  draft_json jsonb not null default '{}'::jsonb,
  published_json jsonb not null default '{}'::jsonb,
  has_draft_changes boolean not null default false,
  updated_at timestamptz not null default now(),
  published_at timestamptz not null default now()
);

alter table public.site_config enable row level security;

drop policy if exists "Admins manage site_config" on public.site_config;
create policy "Admins manage site_config"
  on public.site_config for all
  using (public.is_admin())
  with check (public.is_admin());

-- Safe RPC exposing only published_json (never draft_json)
create or replace function public.get_published_site_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select published_json from public.site_config where id = 1;
$$;
grant execute on function public.get_published_site_config() to anon, authenticated;

-- 4. Section ordering and visibility (published + draft)
create table if not exists public.site_sections (
  key text primary key,
  label_ar text not null,
  sort_order integer not null,
  is_visible boolean not null default true,
  draft_sort_order integer not null,
  draft_is_visible boolean not null default true
);

alter table public.site_sections enable row level security;

drop policy if exists "Public view visible sections" on public.site_sections;
create policy "Public view visible sections"
  on public.site_sections for select
  using (is_visible = true);

drop policy if exists "Admins manage sections" on public.site_sections;
create policy "Admins manage sections"
  on public.site_sections for all
  using (public.is_admin())
  with check (public.is_admin());

-- 5. Services (trilingual)
create table if not exists public.services (
  id bigserial primary key,
  slug text not null unique,
  icon text not null default 'tooth',
  title_ar text not null,
  title_fr text not null default '',
  title_en text not null default '',
  desc_ar text not null default '',
  desc_fr text not null default '',
  desc_en text not null default '',
  tags_ar jsonb not null default '[]'::jsonb,
  tags_fr jsonb not null default '[]'::jsonb,
  tags_en jsonb not null default '[]'::jsonb,
  image_url text not null default '',
  sort_order integer not null default 1,
  is_visible boolean not null default true,
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_services_order on public.services(sort_order, id);
alter table public.services enable row level security;

drop policy if exists "Public read published services" on public.services;
create policy "Public read published services"
  on public.services for select
  using (is_visible = true and status = 'published');

drop policy if exists "Admins manage services" on public.services;
create policy "Admins manage services"
  on public.services for all
  using (public.is_admin())
  with check (public.is_admin());

-- 6. Media library (images + videos)
create table if not exists public.media_assets (
  id bigserial primary key,
  kind text not null check (kind in ('image', 'video')),
  usage text not null default 'gallery' check (usage in ('gallery', 'doctor', 'logo', 'favicon', 'video', 'general')),
  title_ar text not null default '',
  title_fr text not null default '',
  title_en text not null default '',
  alt_ar text not null default '',
  alt_fr text not null default '',
  alt_en text not null default '',
  url text not null,
  storage_path text not null default '',
  mime_type text not null default 'image/jpeg',
  size_bytes bigint not null default 0,
  width integer,
  height integer,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_media_usage on public.media_assets(usage, sort_order, id);
alter table public.media_assets enable row level security;

drop policy if exists "Public read visible media" on public.media_assets;
create policy "Public read visible media"
  on public.media_assets for select
  using (is_visible = true);

drop policy if exists "Admins manage media" on public.media_assets;
create policy "Admins manage media"
  on public.media_assets for all
  using (public.is_admin())
  with check (public.is_admin());

-- 7. Custom pages (trilingual)
create table if not exists public.pages (
  id bigserial primary key,
  slug text not null unique,
  title_ar text not null,
  title_fr text not null default '',
  title_en text not null default '',
  excerpt_ar text not null default '',
  excerpt_fr text not null default '',
  excerpt_en text not null default '',
  body_ar text not null default '',
  body_fr text not null default '',
  body_en text not null default '',
  cover_image_url text not null default '',
  show_in_nav boolean not null default false,
  show_in_footer boolean not null default true,
  sort_order integer not null default 1,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pages_order on public.pages(sort_order, id);
alter table public.pages enable row level security;

drop policy if exists "Public read published pages" on public.pages;
create policy "Public read published pages"
  on public.pages for select
  using (is_published = true);

drop policy if exists "Admins manage pages" on public.pages;
create policy "Admins manage pages"
  on public.pages for all
  using (public.is_admin())
  with check (public.is_admin());

-- 8. Appointment requests (inserted server-side only after anti-spam & validation)
create table if not exists public.appointments (
  id bigserial primary key,
  first_name text not null,
  last_name text not null,
  phone text not null,
  service text not null,
  appointment_date text not null,
  appointment_time text not null,
  note text,
  lang text not null default 'ar',
  consent_given smallint not null check (consent_given = 1),
  consent_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'confirmed', 'no_answer', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_appointments_schedule on public.appointments(appointment_date, appointment_time);
create index if not exists idx_appointments_status on public.appointments(status);
create index if not exists idx_appointments_created on public.appointments(created_at desc);
alter table public.appointments enable row level security;

drop policy if exists "Admins read appointments" on public.appointments;
create policy "Admins read appointments"
  on public.appointments for select
  using (public.is_admin());

drop policy if exists "Admins update appointments" on public.appointments;
create policy "Admins update appointments"
  on public.appointments for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete appointments" on public.appointments;
create policy "Admins delete appointments"
  on public.appointments for delete
  using (public.is_admin());

-- 9. Email notification logs
create table if not exists public.email_logs (
  id bigserial primary key,
  appointment_id bigint references public.appointments(id) on delete set null,
  recipient text not null,
  subject text not null,
  body_text text not null,
  status text not null check (status in ('sent', 'preview', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

alter table public.email_logs enable row level security;

drop policy if exists "Admins read email logs" on public.email_logs;
create policy "Admins read email logs"
  on public.email_logs for select
  using (public.is_admin());

-- 10. Privacy-friendly aggregated daily page views (no IPs, no PII)
create table if not exists public.daily_stats (
  stat_date date not null,
  path text not null,
  views integer not null default 0,
  primary key (stat_date, path)
);

alter table public.daily_stats enable row level security;

drop policy if exists "Admins read daily stats" on public.daily_stats;
create policy "Admins read daily stats"
  on public.daily_stats for select
  using (public.is_admin());

create or replace function public.increment_page_view(p_date date, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.daily_stats (stat_date, path, views)
  values (p_date, left(coalesce(p_path, '/'), 120), 1)
  on conflict (stat_date, path)
  do update set views = public.daily_stats.views + 1;
end;
$$;
grant execute on function public.increment_page_view(date, text) to anon, authenticated;

-- 10b. Atomic public booking submission (allows separated public site to run WITHOUT service_role_key)
-- Performs duplicate + 24h rate checks without ever exposing any existing appointment rows.
create or replace function public.submit_appointment_request(
  p_first_name text,
  p_last_name text,
  p_phone text,
  p_service text,
  p_appointment_date text,
  p_appointment_time text,
  p_note text,
  p_lang text default 'ar'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dup boolean;
  v_recent integer;
  v_id bigint;
  v_created timestamptz;
begin
  select exists (
    select 1 from public.appointments
    where phone = p_phone
      and appointment_date = p_appointment_date
      and appointment_time = p_appointment_time
      and status <> 'cancelled'
  ) into v_dup;

  if v_dup then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;

  select count(*) into v_recent
  from public.appointments
  where phone = p_phone
    and status = 'new'
    and created_at >= now() - interval '24 hours';

  if v_recent >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;

  insert into public.appointments (
    first_name, last_name, phone, service, appointment_date, appointment_time,
    note, lang, consent_given, consent_at, status
  )
  values (
    left(coalesce(p_first_name, ''), 60),
    left(coalesce(p_last_name, ''), 60),
    left(coalesce(p_phone, ''), 20),
    left(coalesce(p_service, ''), 120),
    left(coalesce(p_appointment_date, ''), 16),
    left(coalesce(p_appointment_time, ''), 10),
    nullif(left(coalesce(p_note, ''), 500), ''),
    case when p_lang in ('ar', 'fr', 'en') then p_lang else 'ar' end,
    1,
    now(),
    'new'
  )
  returning id, created_at into v_id, v_created;

  return jsonb_build_object('ok', true, 'id', v_id, 'created_at', v_created);
end;
$$;
grant execute on function public.submit_appointment_request(text, text, text, text, text, text, text, text) to anon, authenticated;

-- 10c. Insert-only email notification log RPC (never exposes SELECT/UPDATE/DELETE)
create or replace function public.log_email_notification(
  p_appointment_id bigint,
  p_recipient text,
  p_subject text,
  p_body_text text,
  p_status text,
  p_error_message text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('sent', 'preview', 'failed') then
    return;
  end if;
  insert into public.email_logs (appointment_id, recipient, subject, body_text, status, error_message)
  values (
    p_appointment_id,
    left(coalesce(p_recipient, ''), 160),
    left(coalesce(p_subject, ''), 240),
    left(coalesce(p_body_text, ''), 8000),
    p_status,
    nullif(left(coalesce(p_error_message, ''), 500), '')
  );
end;
$$;
grant execute on function public.log_email_notification(bigint, text, text, text, text, text) to anon, authenticated;

-- 11. Public Storage bucket for clinic media (images & videos)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  52428800,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/svg+xml',
    'image/x-icon',
    'image/vnd.microsoft.icon',
    'video/mp4',
    'video/webm'
  ]
)
on conflict (id) do update set
  public = true,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public view media files" on storage.objects;
create policy "Public view media files"
  on storage.objects for select
  using (bucket_id = 'media');

drop policy if exists "Admins upload media files" on storage.objects;
create policy "Admins upload media files"
  on storage.objects for insert
  with check (bucket_id = 'media' and public.is_admin());

drop policy if exists "Admins update media files" on storage.objects;
create policy "Admins update media files"
  on storage.objects for update
  using (bucket_id = 'media' and public.is_admin());

drop policy if exists "Admins delete media files" on storage.objects;
create policy "Admins delete media files"
  on storage.objects for delete
  using (bucket_id = 'media' and public.is_admin());

-- ============================================================================
-- AFTER RUNNING THIS FILE:
-- 1. Create your admin user in Supabase -> Authentication -> Users -> Add user
--    (e.g. email: mouhammedlayadi@gmail.com, check "Auto Confirm User").
-- 2. Grant admin role by running (replace the email with yours):
--
--    insert into public.admin_profiles (id, email, full_name, role)
--    select id, email, 'مدير العيادة', 'admin'
--    from auth.users
--    where email = 'mouhammedlayadi@gmail.com'
--    on conflict (id) do update set role = 'admin';
--
-- 3. Default clinic content (AR/FR/EN) seeds automatically on first site visit!
-- ============================================================================
