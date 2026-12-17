-- AFRICA OF HOPE Virtual Classroom (Zoho Meeting AV SDK)
-- Safe to run more than once. Adds classroom tables, RLS, helpers and the
-- reminder sweep. Zoho secrets are never stored here; they live only in
-- Supabase Edge Function secrets.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.virtual_classes (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  instructor_id uuid not null references public.profiles(id) on delete restrict,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text not null default '',
  scheduled_start timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 5 and 480),
  timezone text not null default 'Africa/Monrovia',
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  allow_chat boolean not null default true,
  recording_available_to_students boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  cancelled_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists virtual_classes_schedule_idx on public.virtual_classes (scheduled_start);
create index if not exists virtual_classes_cohort_idx on public.virtual_classes (cohort_id);
create index if not exists virtual_classes_instructor_idx on public.virtual_classes (instructor_id);

-- Private Zoho session data. No client role can read this table directly.
create table if not exists public.virtual_class_meetings (
  class_id uuid primary key references public.virtual_classes(id) on delete cascade,
  zoho_meeting_key text,
  zoho_sys_id text,
  embed_url text,
  status text not null default 'created' check (status in ('created', 'live', 'ended')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.virtual_class_attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.virtual_classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('instructor', 'student')),
  status text not null default 'Present' check (status in ('Present', 'Late')),
  first_joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_left_at timestamptz,
  total_seconds integer not null default 0 check (total_seconds >= 0),
  join_count integer not null default 1 check (join_count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, user_id)
);

create index if not exists virtual_class_attendance_class_idx on public.virtual_class_attendance (class_id);
create index if not exists virtual_class_attendance_user_idx on public.virtual_class_attendance (user_id);

create table if not exists public.virtual_recordings (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.virtual_classes(id) on delete cascade,
  zoho_recording_id text not null unique,
  zoho_meeting_key text,
  topic text not null default '',
  duration_seconds integer,
  file_size text not null default '',
  recorded_at timestamptz,
  status text not null default 'available',
  visible_to_students boolean not null default false,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists virtual_recordings_class_idx on public.virtual_recordings (class_id);

-- Private playback/download links. Returned only by the Edge Function after
-- it verifies instructor ownership or student access.
create table if not exists public.virtual_recording_links (
  recording_id uuid primary key references public.virtual_recordings(id) on delete cascade,
  play_url text,
  share_url text,
  download_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.virtual_class_messages (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.virtual_classes(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists virtual_class_messages_class_idx on public.virtual_class_messages (class_id, created_at);

-- ---------------------------------------------------------------------------
-- Updated-at trigger
-- ---------------------------------------------------------------------------

create or replace function public.touch_virtual_classroom_updated_at()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.touch_virtual_classroom_updated_at() from public, anon, authenticated;

drop trigger if exists virtual_classes_touch_updated_at on public.virtual_classes;
create trigger virtual_classes_touch_updated_at
  before update on public.virtual_classes
  for each row execute function public.touch_virtual_classroom_updated_at();

drop trigger if exists virtual_class_meetings_touch_updated_at on public.virtual_class_meetings;
create trigger virtual_class_meetings_touch_updated_at
  before update on public.virtual_class_meetings
  for each row execute function public.touch_virtual_classroom_updated_at();

drop trigger if exists virtual_class_attendance_touch_updated_at on public.virtual_class_attendance;
create trigger virtual_class_attendance_touch_updated_at
  before update on public.virtual_class_attendance
  for each row execute function public.touch_virtual_classroom_updated_at();

drop trigger if exists virtual_recordings_touch_updated_at on public.virtual_recordings;
create trigger virtual_recordings_touch_updated_at
  before update on public.virtual_recordings
  for each row execute function public.touch_virtual_classroom_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_virtual_class_instructor(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.virtual_classes vc
    join public.profiles p on p.id = auth.uid()
    where vc.id = p_class_id
      and p.status = 'Active'
      and p.role <> 'Student'
      and (
        vc.instructor_id = auth.uid()
        or public.is_cohort_teacher(vc.cohort_id)
        or public.has_permission('academic_plans.approve')
        or public.has_permission('cohorts.manage')
      )
  );
$$;

create or replace function public.is_virtual_class_student(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.virtual_classes vc
    join public.profiles p on p.id = auth.uid()
    where vc.id = p_class_id
      and p.role = 'Student'
      and p.status = 'Active'
      and (
        exists (
          select 1 from public.cohort_students cs
          where cs.cohort_id = vc.cohort_id
            and cs.student_id = auth.uid()
            and coalesce(cs.active, true)
        )
        or exists (
          select 1 from public.course_enrollments ce
          where ce.cohort_id = vc.cohort_id
            and ce.student_id = auth.uid()
            and ce.status in ('approved', 'active')
        )
      )
  );
$$;

create or replace function public.can_access_virtual_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.is_virtual_class_instructor(p_class_id)
      or public.is_virtual_class_student(p_class_id);
$$;

create or replace function public.can_manage_virtual_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.is_virtual_class_instructor(p_class_id);
$$;

revoke all on function public.is_virtual_class_instructor(uuid) from public, anon;
revoke all on function public.is_virtual_class_student(uuid) from public, anon;
revoke all on function public.can_access_virtual_class(uuid) from public, anon;
revoke all on function public.can_manage_virtual_class(uuid) from public, anon;
grant execute on function public.is_virtual_class_instructor(uuid) to authenticated;
grant execute on function public.is_virtual_class_student(uuid) to authenticated;
grant execute on function public.can_access_virtual_class(uuid) to authenticated;
grant execute on function public.can_manage_virtual_class(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security and grants
-- ---------------------------------------------------------------------------

alter table public.virtual_classes enable row level security;
alter table public.virtual_class_meetings enable row level security;
alter table public.virtual_class_attendance enable row level security;
alter table public.virtual_recordings enable row level security;
alter table public.virtual_recording_links enable row level security;
alter table public.virtual_class_messages enable row level security;

revoke all on public.virtual_classes from anon, authenticated;
revoke all on public.virtual_class_meetings from anon, authenticated;
revoke all on public.virtual_class_attendance from anon, authenticated;
revoke all on public.virtual_recordings from anon, authenticated;
revoke all on public.virtual_recording_links from anon, authenticated;
revoke all on public.virtual_class_messages from anon, authenticated;

grant all on public.virtual_classes to service_role;
grant all on public.virtual_class_meetings to service_role;
grant all on public.virtual_class_attendance to service_role;
grant all on public.virtual_recordings to service_role;
grant all on public.virtual_recording_links to service_role;
grant all on public.virtual_class_messages to service_role;

grant select on public.virtual_classes to authenticated;
grant select on public.virtual_class_attendance to authenticated;
grant select on public.virtual_recordings to authenticated;
grant select, insert on public.virtual_class_messages to authenticated;

drop policy if exists virtual_classes_read on public.virtual_classes;
create policy virtual_classes_read on public.virtual_classes
  for select to authenticated
  using (public.can_access_virtual_class(id));

drop policy if exists virtual_class_attendance_read on public.virtual_class_attendance;
create policy virtual_class_attendance_read on public.virtual_class_attendance
  for select to authenticated
  using (public.can_access_virtual_class(class_id));

drop policy if exists virtual_recordings_read on public.virtual_recordings;
create policy virtual_recordings_read on public.virtual_recordings
  for select to authenticated
  using (
    public.is_virtual_class_instructor(class_id)
    or (
      public.is_virtual_class_student(class_id)
      and visible_to_students
      and exists (
        select 1 from public.virtual_classes vc
        where vc.id = class_id and vc.status in ('ended', 'cancelled')
      )
    )
  );

drop policy if exists virtual_class_messages_read on public.virtual_class_messages;
create policy virtual_class_messages_read on public.virtual_class_messages
  for select to authenticated
  using (public.can_access_virtual_class(class_id));

drop policy if exists virtual_class_messages_insert on public.virtual_class_messages;
create policy virtual_class_messages_insert on public.virtual_class_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.virtual_classes vc
      where vc.id = class_id
        and vc.status = 'live'
        and vc.allow_chat
        and (
          public.is_virtual_class_instructor(class_id)
          or public.is_virtual_class_student(class_id)
        )
    )
  );

-- ---------------------------------------------------------------------------
-- Realtime chat
-- ---------------------------------------------------------------------------

alter table public.virtual_class_messages replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.virtual_class_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Reminder sweep: called by pg_cron, writes the canonical notifications rows
-- so the existing Knock / push / email fan-out delivers them.
-- ---------------------------------------------------------------------------

create or replace function public.classroom_reminder_sweep()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select vc.id, vc.title, vc.scheduled_start, vc.cohort_id,
           coalesce(p.title, 'Course') as course_title
    from public.virtual_classes vc
    left join public.programs p on p.id = vc.program_id
    where vc.status = 'scheduled'
      and vc.reminder_sent_at is null
      and vc.scheduled_start > now()
      and vc.scheduled_start <= now() + interval '15 minutes'
  loop
    insert into public.notifications (recipient_id, user_id, kind, title, body, entity_type, entity_id, url, read)
    select distinct recipients.student_id, recipients.student_id, 'classroom-reminder',
           left('Class starts soon: ' || r.title, 160),
           left(r.course_title || ' starts at ' ||
             to_char(r.scheduled_start at time zone 'UTC', 'DD Mon YYYY HH24:MI "UTC"') ||
             '. Open Virtual Classroom to join when it is live.', 600),
           'virtual_class', r.id, '/?push_view=virtual-classroom', false
    from (
      select cs.student_id
      from public.cohort_students cs
      where cs.cohort_id = r.cohort_id and coalesce(cs.active, true)
      union
      select ce.student_id
      from public.course_enrollments ce
      where ce.cohort_id = r.cohort_id and ce.status in ('approved', 'active')
    ) recipients
    join public.profiles pr on pr.id = recipients.student_id and pr.status = 'Active';

    update public.virtual_classes
      set reminder_sent_at = now(), updated_at = now()
      where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.classroom_reminder_sweep() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('aoh-classroom-reminders');
exception
  when others then null;
end $$;

select cron.schedule(
  'aoh-classroom-reminders',
  '*/5 * * * *',
  'select public.classroom_reminder_sweep();'
);

commit;
