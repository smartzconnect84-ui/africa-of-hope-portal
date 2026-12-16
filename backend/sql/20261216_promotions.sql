-- Promotional pop-up and public campaign management system.
-- Safe to run on production: creates new objects only.

create table if not exists public.promotion_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_custom boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.promotion_categories enable row level security;

drop policy if exists promotion_categories_read on public.promotion_categories;
create policy promotion_categories_read on public.promotion_categories
  for select using (true);

drop policy if exists promotion_categories_write on public.promotion_categories;
create policy promotion_categories_write on public.promotion_categories
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('announcements.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

grant select on public.promotion_categories to anon, authenticated;
grant insert, update, delete on public.promotion_categories to authenticated;

insert into public.promotion_categories (name, is_custom) values
  ('Black Friday Sales & Promotions', false),
  ('Christmas Greetings', false),
  ('New Year Greetings', false),
  ('Easter Celebrations', false),
  ('Independence Day Greetings', false),
  ('Valentine''s Day Promotions', false),
  ('Back-to-School Campaigns', false),
  ('Admissions Open Announcements', false),
  ('Scholarship Announcements', false),
  ('Registration Campaigns', false),
  ('Special Events & Celebrations', false),
  ('General Advertisements', false),
  ('Custom Campaigns', false)
on conflict (name) do nothing;

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  category text not null default 'General Advertisements',
  template text not null default 'custom',
  display_style text not null default 'modal'
    check (display_style in ('modal', 'fullscreen', 'side_banner', 'top_bar', 'bottom_notification', 'greeting_card')),
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'published', 'paused', 'archived')),
  banner_image_url text,
  background_image_url text,
  background_color text not null default '#16803C',
  text_color text not null default '#ffffff',
  accent_color text not null default '#D4AF37',
  font_family text not null default 'Inter',
  cta_text text not null default '',
  cta_url text not null default '',
  secondary_text text not null default '',
  secondary_url text not null default '',
  starts_at timestamptz,
  ends_at timestamptz,
  countdown_enabled boolean not null default false,
  countdown_target timestamptz,
  locations text[] not null default array['public_home'],
  selected_pages text[] not null default array[]::text[],
  trigger_type text not null default 'immediate' check (trigger_type in ('immediate', 'delay')),
  delay_seconds integer not null default 0 check (delay_seconds >= 0),
  frequency text not null default 'once_session'
    check (frequency in ('once_session', 'every_24h', 'every_7d', 'every_visit', 'once')),
  auto_dismiss_seconds integer not null default 0 check (auto_dismiss_seconds >= 0),
  show_close_button boolean not null default true,
  priority integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promotions_status_window_idx on public.promotions (status, starts_at, ends_at);
create index if not exists promotions_created_at_idx on public.promotions (created_at desc);

alter table public.promotions enable row level security;

drop policy if exists promotions_public_read on public.promotions;
create policy promotions_public_read on public.promotions
  for select using (
    status in ('published', 'scheduled')
    and coalesce(starts_at, published_at, created_at) <= now()
    and (ends_at is null or ends_at > now())
  );

drop policy if exists promotions_manage_read on public.promotions;
create policy promotions_manage_read on public.promotions
  for select to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

drop policy if exists promotions_manage_write on public.promotions;
create policy promotions_manage_write on public.promotions
  for all to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('announcements.manage'))
  with check (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

grant select on public.promotions to anon, authenticated;
grant insert, update, delete on public.promotions to authenticated;

create table if not exists public.promotion_events (
  id bigint generated always as identity primary key,
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  event_type text not null check (event_type in ('impression', 'click', 'dismiss')),
  visitor_id text not null default '',
  path text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists promotion_events_promo_type_idx on public.promotion_events (promotion_id, event_type, created_at desc);
create index if not exists promotion_events_created_at_idx on public.promotion_events (created_at desc);

alter table public.promotion_events enable row level security;

drop policy if exists promotion_events_insert on public.promotion_events;
create policy promotion_events_insert on public.promotion_events
  for insert to anon, authenticated
  with check (exists (select 1 from public.promotions p where p.id = promotion_id));

drop policy if exists promotion_events_read on public.promotion_events;
create policy promotion_events_read on public.promotion_events
  for select to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

grant insert on public.promotion_events to anon, authenticated;
grant select on public.promotion_events to authenticated;

create or replace function public.promotion_stats(
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  promotion_id uuid,
  impressions bigint,
  unique_visitors bigint,
  clicks bigint,
  dismissals bigint
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select e.promotion_id,
    count(*) filter (where e.event_type = 'impression') as impressions,
    count(distinct e.visitor_id) filter (where e.event_type = 'impression' and e.visitor_id <> '') as unique_visitors,
    count(*) filter (where e.event_type = 'click') as clicks,
    count(*) filter (where e.event_type = 'dismiss') as dismissals
  from public.promotion_events e
  where (p_from is null or e.created_at >= p_from)
    and (p_to is null or e.created_at <= p_to)
    and (public.has_permission('cms.manage') or public.has_permission('announcements.manage'))
  group by e.promotion_id;
$$;

revoke all on function public.promotion_stats(timestamptz, timestamptz) from public;
grant execute on function public.promotion_stats(timestamptz, timestamptz) to authenticated;

create table if not exists public.promotion_activity_log (
  id bigint generated always as identity primary key,
  promotion_id uuid references public.promotions(id) on delete set null,
  title text not null default '',
  action text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists promotion_activity_log_created_at_idx on public.promotion_activity_log (created_at desc);

alter table public.promotion_activity_log enable row level security;

drop policy if exists promotion_activity_log_read on public.promotion_activity_log;
create policy promotion_activity_log_read on public.promotion_activity_log
  for select to authenticated
  using (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

drop policy if exists promotion_activity_log_insert on public.promotion_activity_log;
create policy promotion_activity_log_insert on public.promotion_activity_log
  for insert to authenticated
  with check (public.has_permission('cms.manage') or public.has_permission('announcements.manage'));

grant select, insert on public.promotion_activity_log to authenticated;
