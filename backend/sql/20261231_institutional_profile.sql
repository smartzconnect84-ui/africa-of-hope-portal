-- Institutional Profile Builder & Publication System — 2026-12-31
-- Additive and idempotent. Existing data is not modified.
--
-- Tables:
--   institutional_profiles            draft document, design, settings and workflow state
--   institutional_profile_pages       normalised page rows mirrored from the draft document
--   institutional_profile_sections    normalised section rows mirrored from the draft document
--   institutional_profile_media       reusable image/media library
--   institutional_profile_versions    immutable published snapshots (public reads current only)
--   institutional_profile_history     publication and editing audit trail
--   institutional_profile_exports     PDF/DOCX export records
--
-- Access: administrators with cms.manage or settings.manage can edit.
-- Public visitors can read only the current published version and media metadata.

begin;

-- 1. Profiles (draft workspace) -------------------------------------------------
create table if not exists public.institutional_profiles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique default 'institutional-profile',
  title text not null default 'Institutional Profile',
  status text not null default 'draft'
    check (status in ('draft', 'pending_approval', 'published', 'unpublished')),
  approval_required boolean not null default false,
  document jsonb not null default '{}'::jsonb,
  design jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  has_unpublished_changes boolean not null default false,
  published_version_id uuid,
  published_at timestamptz,
  submitted_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Published versions (immutable snapshots) -----------------------------------
create table if not exists public.institutional_profile_versions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.institutional_profiles(id) on delete cascade,
  slug text not null default 'institutional-profile',
  version_number integer not null,
  title text not null default '',
  document jsonb not null default '{}'::jsonb,
  design jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  label text not null default '',
  is_current boolean not null default false,
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles(id) on delete set null,
  published_by_name text not null default '',
  created_at timestamptz not null default now(),
  unique (profile_id, version_number)
);

create unique index if not exists institutional_profile_versions_current_idx
  on public.institutional_profile_versions (profile_id) where is_current;

create index if not exists institutional_profile_versions_slug_idx
  on public.institutional_profile_versions (slug, is_current, published_at desc);

-- 3. Normalised page and section rows mirrored from the draft document ----------
create table if not exists public.institutional_profile_pages (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.institutional_profiles(id) on delete cascade,
  page_key text not null,
  position integer not null default 0,
  title text not null default '',
  layout text not null default 'standard',
  hidden boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (profile_id, page_key)
);

create table if not exists public.institutional_profile_sections (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.institutional_profiles(id) on delete cascade,
  page_key text not null,
  section_key text not null,
  position integer not null default 0,
  title text not null default '',
  visible boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (profile_id, page_key, section_key)
);

create or replace function public.sync_institutional_profile_structure()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  delete from public.institutional_profile_sections where profile_id = new.id;
  delete from public.institutional_profile_pages where profile_id = new.id;

  insert into public.institutional_profile_pages (profile_id, page_key, position, title, layout, hidden, updated_at)
  select new.id,
         coalesce(nullif(p->>'id', ''), 'page-' || ord),
         (ord - 1)::integer,
         coalesce(p->>'title', ''),
         coalesce(p->>'layout', 'standard'),
         coalesce((p->>'hidden')::boolean, false),
         now()
  from jsonb_array_elements(coalesce(new.document->'pages', '[]'::jsonb)) with ordinality as t(p, ord)
  on conflict (profile_id, page_key) do update
    set position = excluded.position,
        title = excluded.title,
        layout = excluded.layout,
        hidden = excluded.hidden,
        updated_at = now();

  insert into public.institutional_profile_sections (profile_id, page_key, section_key, position, title, visible, updated_at)
  select new.id,
         coalesce(nullif(p->>'id', ''), 'page-' || pord),
         coalesce(nullif(s->>'id', ''), 'section-' || sord),
         (sord - 1)::integer,
         coalesce(s->>'title', ''),
         coalesce((s->>'visible')::boolean, true),
         now()
  from jsonb_array_elements(coalesce(new.document->'pages', '[]'::jsonb)) with ordinality as pt(p, pord)
  cross join lateral jsonb_array_elements(coalesce(p->'sections', '[]'::jsonb)) with ordinality as st(s, sord)
  on conflict (profile_id, page_key, section_key) do update
    set position = excluded.position,
        title = excluded.title,
        visible = excluded.visible,
        updated_at = now();

  return new;
end;
$function$;

drop trigger if exists institutional_profiles_sync_structure on public.institutional_profiles;
create trigger institutional_profiles_sync_structure
  after insert or update of document on public.institutional_profiles
  for each row execute function public.sync_institutional_profile_structure();

-- 4. Media library --------------------------------------------------------------
create table if not exists public.institutional_profile_media (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.institutional_profiles(id) on delete set null,
  url text not null,
  storage_path text not null default '',
  file_name text not null default '',
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  width integer not null default 0,
  height integer not null default 0,
  category text not null default 'General',
  title text not null default '',
  alt_text text not null default '',
  caption text not null default '',
  description text not null default '',
  focal_x integer not null default 50,
  focal_y integer not null default 50,
  zoom integer not null default 100,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists institutional_profile_media_created_idx
  on public.institutional_profile_media (created_at desc);

-- 5. Publication history and export records -------------------------------------
create table if not exists public.institutional_profile_history (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.institutional_profiles(id) on delete cascade,
  action text not null,
  version_number integer,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists institutional_profile_history_created_idx
  on public.institutional_profile_history (profile_id, created_at desc);

create table if not exists public.institutional_profile_exports (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.institutional_profiles(id) on delete cascade,
  version_number integer,
  format text not null check (format in ('pdf', 'docx')),
  file_name text not null default '',
  size_bytes bigint not null default 0,
  source text not null default 'admin' check (source in ('admin', 'public')),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists institutional_profile_exports_created_idx
  on public.institutional_profile_exports (profile_id, created_at desc);

-- 6. Row level security ---------------------------------------------------------
alter table public.institutional_profiles enable row level security;
alter table public.institutional_profile_versions enable row level security;
alter table public.institutional_profile_pages enable row level security;
alter table public.institutional_profile_sections enable row level security;
alter table public.institutional_profile_media enable row level security;
alter table public.institutional_profile_history enable row level security;
alter table public.institutional_profile_exports enable row level security;

-- Profiles: administrators only.
drop policy if exists institutional_profiles_admin on public.institutional_profiles;
create policy institutional_profiles_admin on public.institutional_profiles
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

-- Versions: public reads only the current published snapshot; admins manage all.
drop policy if exists institutional_profile_versions_public_read on public.institutional_profile_versions;
create policy institutional_profile_versions_public_read on public.institutional_profile_versions
  for select to anon, authenticated
  using (is_current = true);

drop policy if exists institutional_profile_versions_admin on public.institutional_profile_versions;
create policy institutional_profile_versions_admin on public.institutional_profile_versions
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

-- Pages and sections: administrators only.
drop policy if exists institutional_profile_pages_admin on public.institutional_profile_pages;
create policy institutional_profile_pages_admin on public.institutional_profile_pages
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

drop policy if exists institutional_profile_sections_admin on public.institutional_profile_sections;
create policy institutional_profile_sections_admin on public.institutional_profile_sections
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

-- Media: public may read image metadata; admins manage it.
drop policy if exists institutional_profile_media_public_read on public.institutional_profile_media;
create policy institutional_profile_media_public_read on public.institutional_profile_media
  for select to anon, authenticated
  using (true);

drop policy if exists institutional_profile_media_admin on public.institutional_profile_media;
create policy institutional_profile_media_admin on public.institutional_profile_media
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

-- History and exports: administrators only.
drop policy if exists institutional_profile_history_admin on public.institutional_profile_history;
create policy institutional_profile_history_admin on public.institutional_profile_history
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

drop policy if exists institutional_profile_exports_admin on public.institutional_profile_exports;
create policy institutional_profile_exports_admin on public.institutional_profile_exports
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('settings.manage'));

-- 7. Grants ---------------------------------------------------------------------
grant select on public.institutional_profile_versions to anon, authenticated;
grant select on public.institutional_profile_media to anon, authenticated;
grant select, insert, update, delete on public.institutional_profiles to authenticated;
grant select, insert, update, delete on public.institutional_profile_versions to authenticated;
grant select, insert, update, delete on public.institutional_profile_pages to authenticated;
grant select, insert, update, delete on public.institutional_profile_sections to authenticated;
grant select, insert, update, delete on public.institutional_profile_media to authenticated;
grant select, insert, update, delete on public.institutional_profile_history to authenticated;
grant select, insert, update, delete on public.institutional_profile_exports to authenticated;

-- 8. Storage policy for profile images (existing public site-assets bucket) -----
update storage.buckets
set allowed_mime_types = array(
  select distinct m from unnest(
    coalesce(allowed_mime_types, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']) ||
    array['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
  ) as m
)
where id = 'site-assets';

drop policy if exists site_assets_institutional_profile_manage on storage.objects;
create policy site_assets_institutional_profile_manage on storage.objects
  for all to authenticated
  using (
    bucket_id = 'site-assets'
    and (storage.foldername(name))[1] = 'institutional-profile'
    and (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  )
  with check (
    bucket_id = 'site-assets'
    and (storage.foldername(name))[1] = 'institutional-profile'
    and (public.has_permission('cms.manage') or public.has_permission('settings.manage'))
  );

commit;
