-- AFRICA OF HOPE — messaging for every active member, classroom live updates,
-- and one-email application/account dedupe. Safe to run more than once.

begin;

-- ---------------------------------------------------------------------------
-- 1. Messaging: grant chat.use to every non-super role and add a safe
--    messaging directory so students can message staff and classmates.
-- ---------------------------------------------------------------------------

insert into public.role_permissions (role, permission)
select r.name, 'chat.use'
from public.roles r
where r.name <> 'Super Admin'
on conflict (role, permission) do nothing;

create or replace function public.messaging_directory()
returns table (
  id uuid,
  name text,
  email text,
  phone text,
  role text,
  status text,
  avatar_url text,
  title text,
  bio text,
  last_seen_at timestamptz,
  is_online boolean
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    p.id,
    coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.full_name), ''), p.email, 'Portal member') as name,
    coalesce(p.email, '') as email,
    coalesce(p.phone, '') as phone,
    p.role::text as role,
    p.status::text as status,
    p.avatar_url,
    p.title,
    p.bio,
    p.last_seen_at,
    p.is_online
  from public.profiles p
  where auth.uid() is not null
    and exists (
      select 1 from public.profiles me
      where me.id = auth.uid() and me.status = 'Active'
    )
    and p.status = 'Active'
  order by 2;
$$;

revoke all on function public.messaging_directory() from public;
grant execute on function public.messaging_directory() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. One account per email (students, staff and administrators).
-- ---------------------------------------------------------------------------

create unique index if not exists profiles_email_unique
  on public.profiles (lower(btrim(email)))
  where email is not null and btrim(email) <> '';

-- ---------------------------------------------------------------------------
-- 3. One staff application per email across staff-interest and vacancy forms.
-- ---------------------------------------------------------------------------

-- The public vacancy form allows anon in its RLS policy, but the table grant
-- was missing; add it so signed-out applicants can actually submit.
grant insert on public.vacancy_applications to anon;

create unique index if not exists support_pledges_staff_email_unique
  on public.support_pledges (lower(btrim(email)))
  where kind = 'staff' and btrim(coalesce(email, '')) <> '';

create unique index if not exists vacancy_applications_email_unique
  on public.vacancy_applications (lower(btrim(contact)))
  where contact ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$';

-- Public/anon safe pre-check used by the student and staff forms for a clear
-- message before the insert or signup. Returns one of:
--   ok | invalid | account_exists | staff_application_exists
create or replace function public.application_email_check(
  p_email text,
  p_purpose text default 'student'
)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  has_staff boolean := false;
begin
  if e = '' or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return 'invalid';
  end if;
  if exists (select 1 from public.profiles p where lower(btrim(p.email)) = e) then
    return 'account_exists';
  end if;
  select exists (
    select 1 from public.support_pledges sp
    where sp.kind = 'staff' and lower(btrim(sp.email)) = e
    union all
    select 1 from public.vacancy_applications va
    where lower(btrim(va.contact)) = e
  ) into has_staff;
  if has_staff then
    return 'staff_application_exists';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.application_email_check(text, text) from public;
grant execute on function public.application_email_check(text, text) to anon, authenticated;

-- Server-side guard for direct inserts (bypasses the friendly UI message).
create or replace function public.enforce_application_email_dedupe()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e text;
begin
  if TG_TABLE_NAME = 'support_pledges' then
    if NEW.kind = 'staff' then
      e := lower(btrim(coalesce(NEW.email, '')));
      if e <> '' then
        if exists (select 1 from public.profiles p where lower(btrim(p.email)) = e) then
          raise exception 'This email already has a portal account. Sign in instead of applying again.'
            using errcode = 'unique_violation';
        end if;
        if exists (
          select 1 from public.vacancy_applications va
          where lower(btrim(va.contact)) = e
        ) then
          raise exception 'This email already has a staff application. One email can apply only once.'
            using errcode = 'unique_violation';
        end if;
        if exists (
          select 1 from public.support_pledges sp
          where sp.kind = 'staff' and lower(btrim(sp.email)) = e and sp.id <> NEW.id
        ) then
          raise exception 'This email already has a staff application. One email can apply only once.'
            using errcode = 'unique_violation';
        end if;
      end if;
    end if;
  elsif TG_TABLE_NAME = 'vacancy_applications' then
    e := lower(btrim(coalesce(NEW.contact, '')));
    if e ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      if exists (select 1 from public.profiles p where lower(btrim(p.email)) = e) then
        raise exception 'This email already has a portal account. Sign in instead of applying again.'
          using errcode = 'unique_violation';
      end if;
      if exists (
        select 1 from public.support_pledges sp
        where sp.kind = 'staff' and lower(btrim(sp.email)) = e
      ) then
        raise exception 'This email already has a staff application. One email can apply only once.'
          using errcode = 'unique_violation';
      end if;
      if exists (
        select 1 from public.vacancy_applications va
        where lower(btrim(va.contact)) = e and va.id <> NEW.id
      ) then
        raise exception 'This email already has a staff application. One email can apply only once.'
          using errcode = 'unique_violation';
      end if;
    end if;
  end if;
  return NEW;
end;
$$;

revoke all on function public.enforce_application_email_dedupe() from public, anon, authenticated;

drop trigger if exists support_pledges_application_dedupe on public.support_pledges;
create trigger support_pledges_application_dedupe
  before insert or update of kind, email on public.support_pledges
  for each row execute function public.enforce_application_email_dedupe();

drop trigger if exists vacancy_applications_application_dedupe on public.vacancy_applications;
create trigger vacancy_applications_application_dedupe
  before insert or update of contact on public.vacancy_applications
  for each row execute function public.enforce_application_email_dedupe();

-- ---------------------------------------------------------------------------
-- 4. Virtual Classroom: live-list and recordings realtime updates.
-- ---------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.virtual_classes;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.virtual_recordings;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.virtual_class_attendance;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

commit;
