-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- System-wide training schedule & student class planning update.
-- Adds: training sites (open/close control), training plans (four learning modes),
-- backend schedule validation + conflict detection, administrative approval with
-- automatic course-specific enrolment, revision history and notifications.
-- Reuses cohorts/cohort_students/course_enrollments/self_paced_participations/
-- notifications/approval_events. No existing data is removed.

begin;

-- ---------------------------------------------------------------------------
-- 1. Training sites (Monrovia / BoysTown)
-- ---------------------------------------------------------------------------
create table if not exists public.training_sites (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  town text not null check (town in ('Monrovia', 'BoysTown')),
  active boolean not null default true,
  sort_order integer not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

insert into public.training_sites (name, town, sort_order)
values ('Monrovia Training Site', 'Monrovia', 1), ('BoysTown Training Site', 'BoysTown', 2)
on conflict (name) do nothing;

alter table public.training_sites enable row level security;
revoke all on public.training_sites from anon, authenticated;
grant select on public.training_sites to anon, authenticated;

drop policy if exists training_sites_read on public.training_sites;
create policy training_sites_read on public.training_sites for select using (true);

-- ---------------------------------------------------------------------------
-- 2. Mode-specific cohorts / enrolment records by learning mode
-- ---------------------------------------------------------------------------
alter table public.cohorts add column if not exists learning_mode text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cohorts_learning_mode_check'
  ) then
    alter table public.cohorts
      add constraint cohorts_learning_mode_check
      check (learning_mode is null or learning_mode in ('online', 'blended', 'onsite', 'self_paced'));
  end if;
end $$;

create unique index if not exists cohorts_mode_unique
  on public.cohorts (program_id, learning_mode)
  where learning_mode is not null;

alter table public.course_enrollments drop constraint if exists course_enrollments_learning_arrangement_check;
alter table public.course_enrollments
  add constraint course_enrollments_learning_arrangement_check
  check (learning_arrangement = any (array['self_paced', 'blended', 'full_onsite', 'online', 'onsite']));

-- approval history (existing table) accepts training plan events and the 'superseded' action
alter table public.approval_events drop constraint if exists approval_events_entity_type_check;
alter table public.approval_events
  add constraint approval_events_entity_type_check
  check (entity_type = any (array['enrollment', 'course_plan', 'class_session', 'learning_unit', 'training_material', 'training_plan']));
alter table public.approval_events drop constraint if exists approval_events_action_check;
alter table public.approval_events
  add constraint approval_events_action_check
  check (action = any (array['draft', 'submitted', 'approved', 'rejected', 'revision_requested', 'cancelled', 'completed', 'active', 'withdrawn', 'superseded']));

-- ---------------------------------------------------------------------------
-- 3. Training plans
-- ---------------------------------------------------------------------------
create table if not exists public.training_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  cohort_id uuid references public.cohorts(id) on delete set null,
  learning_mode text not null check (learning_mode in ('online', 'blended', 'onsite', 'self_paced')),
  residential_location text not null default 'Other' check (residential_location in ('Monrovia', 'BoysTown', 'Other')),
  training_site_id uuid references public.training_sites(id) on delete set null,
  training_days smallint[] not null default '{}'::smallint[]
    check (cardinality(training_days) between 1 and 2 and training_days <@ array[1, 2, 3, 4, 5, 6]::smallint[]),
  session text check (session is null or session in ('morning', 'afternoon', 'evening')),
  physical_required boolean not null default false,
  physical_day smallint,
  weekly_hours numeric(4, 1) not null default 0,
  proposed_start_date date not null,
  commitment_confirmed boolean not null default false,
  status text not null default 'submitted'
    check (status in ('submitted', 'approved', 'rejected', 'revision_requested', 'superseded', 'cancelled')),
  supersedes_plan_id uuid references public.training_plans(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  revision_note text not null default '',
  approved_at timestamptz,
  exception_granted boolean not null default false,
  exception_reason text,
  enrolled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (0 = any(training_days)))
);

create unique index if not exists training_plans_one_approved
  on public.training_plans (student_id, program_id) where status = 'approved';
create unique index if not exists training_plans_one_open
  on public.training_plans (student_id, program_id) where status = 'submitted';
create index if not exists training_plans_student_idx on public.training_plans (student_id);
create index if not exists training_plans_status_idx on public.training_plans (status);

drop trigger if exists training_plans_touch on public.training_plans;
create trigger training_plans_touch before update on public.training_plans
  for each row execute function public._touch_academic_row();

drop trigger if exists training_plans_audit on public.training_plans;
create trigger training_plans_audit after insert or update of status on public.training_plans
  for each row execute function public._record_approval_event('training_plan');

alter table public.training_plans enable row level security;
revoke all on public.training_plans from anon, authenticated;
grant select on public.training_plans to authenticated;

drop policy if exists training_plans_read on public.training_plans;
create policy training_plans_read on public.training_plans for select using (
  student_id = auth.uid()
  or public.is_academic_reviewer()
  or public.is_portal_admin()
  or (cohort_id is not null and public.is_cohort_teacher(cohort_id))
);

-- ---------------------------------------------------------------------------
-- 4. Schedule helpers
-- ---------------------------------------------------------------------------
create or replace function public._tp_day_label(d integer)
returns text language sql immutable as $$
  select (array['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])[d + 1]
$$;

create or replace function public._tp_hm(p_min integer)
returns text language sql immutable as $$
  select lpad((p_min / 60)::text, 2, '0') || ':' || lpad((p_min % 60)::text, 2, '0')
$$;

create or replace function public._tp_mode_label(p_mode text)
returns text language sql immutable as $$
  select case p_mode
    when 'online' then 'Strictly Online Cohort-Based'
    when 'blended' then 'Blended Online/On-Site Cohort-Based'
    when 'onsite' then 'Strictly On-Site Cohort-Based'
    when 'self_paced' then 'Self-Paced Learning'
    else coalesce(p_mode, 'Training')
  end
$$;

-- Weekly slots for a plan: morning 09:00-11:00 (540-660), afternoon 14:00-16:00 (840-1020),
-- evening 18:00-20:00 (1080-1200), Friday physical 14:00-16:00 (840-960), Saturday on-site 10:00-16:00 (600-960).
create or replace function public._tp_slots(p_mode text, p_days smallint[], p_session text)
returns table(day_of_week smallint, starts_min integer, ends_min integer, kind text)
language sql immutable as $$
  with base as (
    select d::smallint as day_of_week,
      case
        when p_mode = 'onsite' then 600
        when p_mode = 'blended' and d = 5 then 840
        when p_session = 'morning' then 540
        when p_session = 'afternoon' then 840
        when p_session = 'evening' then 1080
      end as starts_min,
      case
        when p_mode = 'onsite' then 960
        when p_mode = 'blended' and d = 5 then 960
        when p_session = 'morning' then 660
        when p_session = 'afternoon' then 960
        when p_session = 'evening' then 1200
      end as ends_min,
      case
        when p_mode = 'onsite' then 'physical'
        when p_mode = 'blended' and d = 5 then 'physical'
        when p_mode = 'self_paced' then 'self_paced'
        else 'online'
      end as kind
    from unnest(coalesce(p_days, '{}'::smallint[])) as d
    where p_mode in ('online', 'blended', 'onsite', 'self_paced')
      and d between 1 and 6
  )
  select day_of_week, starts_min, ends_min, kind
  from base
  where starts_min is not null and ends_min is not null
$$;

-- ---------------------------------------------------------------------------
-- 5. Backend validation + conflict detection
-- ---------------------------------------------------------------------------
create or replace function public._training_plan_validate(
  p_student_id uuid,
  p_plan jsonb,
  p_exclude uuid default null
) returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_prog public.programs%rowtype;
  v_mode text := nullif(coalesce(p_plan ->> 'learning_mode', ''), '');
  v_location text := coalesce(nullif(coalesce(p_plan ->> 'residential_location', ''), ''), 'Other');
  v_site uuid;
  v_site_row public.training_sites%rowtype;
  v_session text := nullif(coalesce(p_plan ->> 'session', ''), '');
  v_days smallint[] := '{}'::smallint[];
  v_raw_count integer := 0;
  v_start date;
  v_commit boolean := coalesce((p_plan ->> 'commitment_confirmed')::boolean, false);
  v_errors text[] := '{}';
  v_exceptions text[] := '{}';
  v_conflicts jsonb := '[]'::jsonb;
  v_physical boolean := false;
  v_physical_day smallint;
  v_weekly numeric := 0;
  v_timetable jsonb := '[]'::jsonb;
begin
  -- training days
  if jsonb_typeof(p_plan -> 'training_days') = 'array' then
    select count(*) into v_raw_count from jsonb_array_elements(p_plan -> 'training_days');
    begin
      select coalesce(array_agg(distinct x::smallint order by x::smallint), '{}'::smallint[])
        into v_days
      from jsonb_array_elements_text(p_plan -> 'training_days') as t(x)
      where x ~ '^[0-6]$';
    exception when others then
      v_days := '{}'::smallint[];
      v_errors := array_append(v_errors, 'invalid_training_days');
    end;
    if v_raw_count <> cardinality(v_days) and not ('invalid_training_days' = any(v_errors)) then
      v_errors := array_append(v_errors, 'invalid_training_days');
    end if;
  else
    v_errors := array_append(v_errors, 'invalid_training_days');
  end if;
  if 0 = any(v_days) then
    v_errors := array_append(v_errors, 'sunday_not_allowed');
  end if;

  -- course
  begin
    select * into v_prog from public.programs where id = nullif(coalesce(p_plan ->> 'program_id', ''), '')::uuid;
  exception when others then
    v_prog := null;
  end;
  if v_prog.id is null then
    v_errors := array_append(v_errors, 'program_not_found');
  else
    if coalesce(v_prog.closed, false) then
      v_errors := array_append(v_errors, 'course_closed');
    end if;
  end if;

  if v_mode is null or v_mode not in ('online', 'blended', 'onsite', 'self_paced') then
    v_errors := array_append(v_errors, 'invalid_learning_mode');
  elsif v_prog.id is not null then
    -- All three cohort arrangements are offered for every course under the
    -- institutional policy. Self-paced needs the course's LMS materials enabled.
    if v_mode = 'self_paced' and not coalesce(v_prog.self_paced_enabled, false) then
      v_errors := array_append(v_errors, 'mode_not_offered');
    end if;
  end if;

  if v_location not in ('Monrovia', 'BoysTown', 'Other') then
    v_errors := array_append(v_errors, 'invalid_location');
  end if;

  -- mode rules
  if v_mode = 'online' then
    if not (
      (v_days @> array[1, 3]::smallint[] and v_days <@ array[1, 3]::smallint[])
      or (v_days @> array[2, 4]::smallint[] and v_days <@ array[2, 4]::smallint[])
      or (v_days @> array[5, 6]::smallint[] and v_days <@ array[5, 6]::smallint[])
    ) then
      v_errors := array_append(v_errors, 'invalid_day_combination');
    end if;
    if v_session is null or v_session not in ('morning', 'afternoon', 'evening') then
      v_errors := array_append(v_errors, 'invalid_session');
    end if;
    v_weekly := 4;
  elsif v_mode = 'blended' then
    if cardinality(v_days) <> 2 or not (5 = any(v_days))
       or not exists (select 1 from unnest(v_days) d where d between 1 and 4)
       or exists (select 1 from unnest(v_days) d where d = 6) then
      v_errors := array_append(v_errors, 'invalid_day_combination');
    end if;
    if v_session is null or v_session not in ('morning', 'afternoon', 'evening') then
      v_errors := array_append(v_errors, 'invalid_session');
    end if;
    if v_location not in ('Monrovia', 'BoysTown') then
      v_exceptions := array_append(v_exceptions, 'blended_location_ineligible');
    end if;
    v_physical := true;
    v_physical_day := 5;
    v_weekly := 4;
  elsif v_mode = 'onsite' then
    if cardinality(v_days) <> 1 or not (6 = any(v_days)) then
      v_errors := array_append(v_errors, 'onsite_saturday_required');
    end if;
    v_session := null;
    v_physical := true;
    v_physical_day := 6;
    v_weekly := 6;
  elsif v_mode = 'self_paced' then
    if cardinality(v_days) <> 2 then
      v_errors := array_append(v_errors, 'self_paced_two_days_required');
    end if;
    if v_session is null or v_session not in ('morning', 'afternoon', 'evening') then
      v_errors := array_append(v_errors, 'invalid_session');
    end if;
    v_weekly := 4;
  end if;

  -- training site (on-site and blended physical day)
  begin
    v_site := nullif(coalesce(p_plan ->> 'training_site_id', ''), '')::uuid;
  exception when others then
    v_site := null;
  end;
  if v_mode in ('onsite', 'blended') then
    if v_site is null then
      v_errors := array_append(v_errors, 'training_site_required');
    else
      select * into v_site_row from public.training_sites where id = v_site;
      if v_site_row.id is null then
        v_errors := array_append(v_errors, 'training_site_required');
      elsif not v_site_row.active then
        v_errors := array_append(v_errors, 'training_site_unavailable');
      end if;
    end if;
  else
    v_site := null;
  end if;

  -- start date and commitment
  begin
    v_start := (p_plan ->> 'proposed_start_date')::date;
  exception when others then
    v_start := null;
  end;
  if v_start is null then
    v_errors := array_append(v_errors, 'start_date_required');
  elsif v_start < current_date then
    v_errors := array_append(v_errors, 'start_date_in_past');
  end if;
  if not v_commit then
    v_errors := array_append(v_errors, 'commitment_not_confirmed');
  end if;

  -- timetable preview
  if v_mode in ('online', 'blended', 'onsite', 'self_paced') and cardinality(v_days) > 0 and not (0 = any(v_days)) then
    select coalesce(jsonb_agg(jsonb_build_object(
        'day_of_week', s.day_of_week,
        'day', public._tp_day_label(s.day_of_week),
        'starts_at', public._tp_hm(s.starts_min),
        'ends_at', public._tp_hm(s.ends_min),
        'kind', s.kind
      ) order by s.day_of_week, s.starts_min), '[]'::jsonb)
      into v_timetable
    from public._tp_slots(v_mode, v_days, v_session) s;
  end if;

  -- conflicts against every other approved plan of the student (day + time overlap)
  if v_mode in ('online', 'blended', 'onsite', 'self_paced') and cardinality(v_days) > 0 and v_mode <> 'onsite' and v_session is not null
     or (v_mode = 'onsite' and 6 = any(v_days)) then
    with target as (
      select * from public._tp_slots(v_mode, v_days, v_session)
    ),
    others as (
      select tp.id, tp.program_id, tp.learning_mode, pr.title as program_title,
             s.day_of_week, s.starts_min, s.ends_min, s.kind
      from public.training_plans tp
      join public.programs pr on pr.id = tp.program_id
      cross join lateral public._tp_slots(tp.learning_mode, tp.training_days, tp.session) s
      where tp.student_id = p_student_id
        and tp.status = 'approved'
        and (p_exclude is null or tp.id <> p_exclude)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'day_of_week', t.day_of_week,
        'day', public._tp_day_label(t.day_of_week),
        'starts_at', public._tp_hm(t.starts_min),
        'ends_at', public._tp_hm(t.ends_min),
        'other_plan_id', o.id,
        'program_id', o.program_id,
        'program_title', o.program_title,
        'learning_mode', o.learning_mode,
        'message', format(
          'Your proposed %s session on %s (%s–%s) overlaps your approved %s for %s on %s (%s–%s).',
          public._tp_mode_label(v_mode), public._tp_day_label(t.day_of_week), public._tp_hm(t.starts_min), public._tp_hm(t.ends_min),
          public._tp_mode_label(o.learning_mode), o.program_title, public._tp_day_label(o.day_of_week), public._tp_hm(o.starts_min), public._tp_hm(o.ends_min)
        )
      )), '[]'::jsonb)
      into v_conflicts
    from target t
    join others o
      on o.day_of_week = t.day_of_week
     and t.starts_min < o.ends_min
     and t.ends_min > o.starts_min;
  end if;
  if jsonb_array_length(v_conflicts) > 0 then
    v_errors := array_append(v_errors, 'schedule_conflict');
  end if;

  return jsonb_build_object(
    'valid', cardinality(v_errors) = 0,
    'errors', to_jsonb(v_errors),
    'exceptions_required', to_jsonb(v_exceptions),
    'conflicts', v_conflicts,
    'computed', jsonb_build_object(
      'learning_mode', v_mode,
      'residential_location', v_location,
      'training_site_id', v_site,
      'training_days', to_jsonb(v_days),
      'session', v_session,
      'physical_required', v_physical,
      'physical_day', v_physical_day,
      'weekly_hours', v_weekly,
      'proposed_start_date', v_start,
      'timetable', v_timetable
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Mode cohorts + automatic enrolment
-- ---------------------------------------------------------------------------
create or replace function public._ensure_mode_cohort(p_program_id uuid, p_mode text, p_start date)
returns uuid
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_id uuid;
  v_title text;
  v_label text;
  v_code text;
  v_room text;
begin
  select id into v_id from public.cohorts where program_id = p_program_id and learning_mode = p_mode limit 1;
  if v_id is not null then return v_id; end if;

  perform pg_advisory_xact_lock(hashtext('mode_cohort:' || p_program_id::text || ':' || p_mode)::bigint);
  select id into v_id from public.cohorts where program_id = p_program_id and learning_mode = p_mode limit 1;
  if v_id is not null then return v_id; end if;

  select title into v_title from public.programs where id = p_program_id;
  v_label := case p_mode
    when 'online' then 'Online Cohort'
    when 'blended' then 'Blended Cohort'
    when 'onsite' then 'On-Site Cohort'
    when 'self_paced' then 'Self-Paced Cohort'
    else 'Cohort' end;
  v_room := case p_mode
    when 'online' then 'Online Cohort Student List'
    when 'blended' then 'Blended Cohort Student List'
    when 'onsite' then 'On-Site Cohort Student List'
    when 'self_paced' then 'Self-Paced Student List'
    else 'Cohort Student List' end;
  v_code := upper(p_mode) || '-' || upper(substr(replace(p_program_id::text, '-', ''), 1, 8));
  if exists (select 1 from public.cohorts where code = v_code) then
    v_code := v_code || '-' || floor(random() * 9000 + 1000)::text;
  end if;

  insert into public.cohorts (program_id, name, code, start_date, end_date, enrollment_status, room, learning_mode)
  values (
    p_program_id,
    v_label || ' — ' || coalesce(v_title, 'Course'),
    v_code,
    coalesce(p_start, current_date),
    coalesce(p_start, current_date) + 365,
    'closed',
    v_room,
    p_mode
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public._training_plan_enrol(p_plan_id uuid, p_previous_plan_id uuid default null)
returns uuid
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_plan public.training_plans%rowtype;
  v_prev public.training_plans%rowtype;
  v_cohort uuid;
  v_title text;
begin
  select * into v_plan from public.training_plans where id = p_plan_id;
  if v_plan.id is null then raise exception 'training_plan_not_found' using errcode = 'P0002'; end if;
  select title into v_title from public.programs where id = v_plan.program_id;

  -- student programme access (existing mechanism used by the portal)
  update public.profiles
    set program_ids = coalesce(program_ids, '{}'::uuid[]) || v_plan.program_id
  where id = v_plan.student_id
    and not (v_plan.program_id = any(coalesce(program_ids, '{}'::uuid[])));

  -- release the previous approved destination when the revision changes mode
  if p_previous_plan_id is not null then
    select * into v_prev from public.training_plans where id = p_previous_plan_id;
    if v_prev.id is not null then
      if v_prev.learning_mode = 'self_paced' and v_plan.learning_mode <> 'self_paced' then
        update public.self_paced_participations
          set status = 'withdrawn'
        where user_id = v_plan.student_id and program_id = v_plan.program_id;
        if v_prev.cohort_id is not null then
          update public.cohort_students
            set active = false
          where cohort_id = v_prev.cohort_id and student_id = v_plan.student_id;
        end if;
      elsif v_prev.learning_mode <> 'self_paced' and v_plan.learning_mode <> 'self_paced'
            and v_prev.cohort_id is not null
            and v_prev.cohort_id is distinct from (
              select id from public.cohorts where program_id = v_plan.program_id and learning_mode = v_plan.learning_mode limit 1
            ) then
        update public.cohort_students
          set active = false
        where cohort_id = v_prev.cohort_id and student_id = v_plan.student_id;
      end if;
    end if;
  end if;

  if v_plan.learning_mode = 'self_paced' then
    v_cohort := public._ensure_mode_cohort(v_plan.program_id, 'self_paced', v_plan.proposed_start_date);
    insert into public.self_paced_participations (user_id, program_id, cohort_id, status, requires_approval, approved_by, approved_at, selected_at)
    values (v_plan.student_id, v_plan.program_id, v_cohort, 'active', false, auth.uid(), now(), now())
    on conflict (user_id, program_id) do update
      set status = 'active', requires_approval = false, approved_by = excluded.approved_by,
          approved_at = excluded.approved_at, cohort_id = excluded.cohort_id;
    insert into public.cohort_students (cohort_id, student_id, enrolled_at, enrollment_source, active)
    values (v_cohort, v_plan.student_id, now(), 'training_plan', true)
    on conflict (cohort_id, student_id) do update
      set active = true, enrolled_at = excluded.enrolled_at, enrollment_source = 'training_plan', completed_at = null;
    update public.training_plans set cohort_id = v_cohort where id = v_plan.id;
  else
    v_cohort := public._ensure_mode_cohort(v_plan.program_id, v_plan.learning_mode, v_plan.proposed_start_date);
    insert into public.cohort_students (cohort_id, student_id, enrolled_at, enrollment_source, active)
    values (v_cohort, v_plan.student_id, now(), 'training_plan', true)
    on conflict (cohort_id, student_id) do update
      set active = true, enrolled_at = excluded.enrolled_at, enrollment_source = 'training_plan', completed_at = null;
    update public.training_plans set cohort_id = v_cohort where id = v_plan.id;
  end if;

  update public.training_plans set enrolled_at = now() where id = v_plan.id;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
  values (
    v_plan.student_id, 'course_enrolled', 'Enrolled in ' || coalesce(v_title, 'your course'),
    'You are enrolled in ' || coalesce(v_title, 'your course') || ' — ' || public._tp_mode_label(v_plan.learning_mode)
      || case when v_plan.learning_mode = 'self_paced' then '. Your course materials are ready now.' else ' cohort student list.' end,
    'training_plan', v_plan.id, '/'
  );

  return v_cohort;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Student RPCs: preview + submit (new plan and schedule change request)
-- ---------------------------------------------------------------------------
create or replace function public.preview_training_plan(p_plan jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'Student' and status = 'Active') then
    raise exception 'active_student_required' using errcode = 'P0001';
  end if;
  return public._training_plan_validate(
    auth.uid(),
    p_plan,
    nullif(coalesce(p_plan ->> 'supersedes_plan_id', ''), '')::uuid
  );
end;
$$;

create or replace function public.submit_training_plan(p_plan jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_student uuid := auth.uid();
  v_mode text := nullif(coalesce(p_plan ->> 'learning_mode', ''), '');
  v_program uuid;
  v_supersedes uuid;
  v_prev public.training_plans%rowtype;
  v_check jsonb;
  v_days smallint[];
  v_row public.training_plans%rowtype;
  v_student_name text;
  v_program_title text;
  v_admin_count integer := 0;
begin
  if v_student is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = v_student and role = 'Student' and status = 'Active') then
    raise exception 'active_student_required' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('student:' || v_student::text)::bigint);

  begin
    v_program := nullif(coalesce(p_plan ->> 'program_id', ''), '')::uuid;
    v_supersedes := nullif(coalesce(p_plan ->> 'supersedes_plan_id', ''), '')::uuid;
  exception when others then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('program_not_found'));
  end;
  if v_program is null then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('program_not_found'));
  end if;

  if v_supersedes is not null then
    select * into v_prev from public.training_plans where id = v_supersedes and student_id = v_student for update;
    if v_prev.id is null then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('superseded_plan_not_found'));
    end if;
    if v_prev.status <> 'approved' then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('superseded_plan_not_approved'));
    end if;
    if v_prev.program_id <> v_program then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('supersedes_program_mismatch'));
    end if;
  else
    if exists (select 1 from public.training_plans where student_id = v_student and program_id = v_program and status = 'approved') then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('approved_plan_exists'));
    end if;
  end if;

  if exists (select 1 from public.training_plans where student_id = v_student and program_id = v_program and status = 'submitted') then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('pending_plan_exists'));
  end if;

  v_check := public._training_plan_validate(v_student, p_plan, v_supersedes);
  if not coalesce((v_check ->> 'valid')::boolean, false) then
    return jsonb_build_object(
      'ok', false,
      'errors', v_check -> 'errors',
      'exceptions_required', v_check -> 'exceptions_required',
      'conflicts', v_check -> 'conflicts',
      'computed', v_check -> 'computed'
    );
  end if;

  select coalesce(array_agg(x::smallint order by x::smallint), '{}'::smallint[])
    into v_days
  from jsonb_array_elements_text(v_check -> 'computed' -> 'training_days') t(x);

  insert into public.training_plans (
    student_id, program_id, learning_mode, residential_location, training_site_id, training_days,
    session, physical_required, physical_day, weekly_hours, proposed_start_date, commitment_confirmed,
    status, supersedes_plan_id, submitted_at
  ) values (
    v_student, v_program, v_mode,
    coalesce(v_check -> 'computed' ->> 'residential_location', 'Other'),
    nullif(v_check -> 'computed' ->> 'training_site_id', '')::uuid,
    v_days,
    nullif(v_check -> 'computed' ->> 'session', ''),
    coalesce((v_check -> 'computed' ->> 'physical_required')::boolean, false),
    nullif(v_check -> 'computed' ->> 'physical_day', '')::smallint,
    coalesce((v_check -> 'computed' ->> 'weekly_hours')::numeric, 0),
    (v_check -> 'computed' ->> 'proposed_start_date')::date,
    true,
    'submitted', v_supersedes, now()
  )
  returning * into v_row;

  select coalesce(full_name, name, email, 'Student') into v_student_name from public.profiles where id = v_student;
  select title into v_program_title from public.programs where id = v_program;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
  select p.id, 'training_plan_submitted', 'Training plan submitted for review',
    format('%s submitted a %s plan for %s (start %s)%s.',
      coalesce(v_student_name, 'A student'), public._tp_mode_label(v_mode), coalesce(v_program_title, 'a course'),
      to_char(v_row.proposed_start_date, 'DD Mon YYYY'),
      case when jsonb_array_length(v_check -> 'exceptions_required') > 0
        then ' — administrator exception required: ' || (select string_agg(value, ', ') from jsonb_array_elements_text(v_check -> 'exceptions_required'))
        else '' end),
    'training_plan', v_row.id, '/'
  from public.profiles p
  where p.status = 'Active' and p.role <> 'Student'
    and (p.role = 'Super Admin' or exists (
      select 1 from public.role_permissions rp where rp.role = p.role and rp.permission = 'academic_plans.approve'));
  get diagnostics v_admin_count = row_count;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
  values (
    v_student,
    case when v_supersedes is not null then 'training_plan_revision_submitted' else 'training_plan_submitted' end,
    case when v_supersedes is not null then 'Schedule change request submitted' else 'Training plan submitted' end,
    format('Your %s plan for %s is awaiting administrative approval. Your current approved schedule stays active until the change is approved.',
      public._tp_mode_label(v_mode), coalesce(v_program_title, 'your course')),
    'training_plan', v_row.id, '/'
  );

  return jsonb_build_object(
    'ok', true,
    'plan', to_jsonb(v_row),
    'exceptions_required', v_check -> 'exceptions_required',
    'computed', v_check -> 'computed',
    'notified_admins', v_admin_count
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Administrative review: approve / reject / request correction
-- ---------------------------------------------------------------------------
create or replace function public.review_training_plan(
  p_plan_id uuid,
  p_decision text,
  p_note text default '',
  p_grant_exception boolean default false
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_plan public.training_plans%rowtype;
  v_old public.training_plans%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_check jsonb;
  v_payload jsonb;
  v_program_title text;
  v_student_name text;
  v_timetable text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('academic_plans.approve') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected', 'revision_requested') then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('invalid_decision'));
  end if;

  select * into v_plan from public.training_plans where id = p_plan_id for update;
  if v_plan.id is null then raise exception 'training_plan_not_found' using errcode = 'P0002'; end if;
  if v_plan.status <> 'submitted' then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('plan_not_pending'));
  end if;

  select coalesce(p.title, 'your course') into v_program_title from public.programs p where p.id = v_plan.program_id;
  select coalesce(full_name, name, email, 'Student') into v_student_name from public.profiles where id = v_plan.student_id;

  if p_decision = 'rejected' or p_decision = 'revision_requested' then
    if v_note = '' then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('review_note_required'));
    end if;
    update public.training_plans
      set status = p_decision, reviewed_at = now(), reviewed_by = auth.uid(), revision_note = v_note
    where id = v_plan.id
    returning * into v_plan;

    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
    values (
      v_plan.student_id,
      case when p_decision = 'rejected' then 'training_plan_rejected' else 'training_plan_correction' end,
      case when p_decision = 'rejected' then 'Training plan rejected' else 'Correction requested on your training plan' end,
      format('%s plan for %s: %s', public._tp_mode_label(v_plan.learning_mode), v_program_title, v_note),
      'training_plan', v_plan.id, '/'
    );
    return jsonb_build_object('ok', true, 'plan', to_jsonb(v_plan));
  end if;

  -- decision = approved: re-validate against the latest approved plans and site availability
  v_payload := jsonb_build_object(
    'program_id', v_plan.program_id,
    'learning_mode', v_plan.learning_mode,
    'residential_location', v_plan.residential_location,
    'training_site_id', v_plan.training_site_id,
    'training_days', to_jsonb(v_plan.training_days),
    'session', v_plan.session,
    'proposed_start_date', v_plan.proposed_start_date,
    'commitment_confirmed', v_plan.commitment_confirmed
  );
  v_check := public._training_plan_validate(v_plan.student_id, v_payload, v_plan.supersedes_plan_id);

  if jsonb_array_length(v_check -> 'conflicts') > 0 then
    select string_agg(c ->> 'message', ' ') into v_timetable from jsonb_array_elements(v_check -> 'conflicts') c;
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
    values (
      v_plan.student_id, 'training_plan_conflict', 'Schedule conflict detected',
      format('Your %s plan for %s conflicts with an approved schedule: %s', public._tp_mode_label(v_plan.learning_mode), v_program_title, coalesce(v_timetable, 'overlapping day and time.')),
      'training_plan', v_plan.id, '/'
    );
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('schedule_conflict'), 'conflicts', v_check -> 'conflicts');
  end if;

  if not coalesce((v_check ->> 'valid')::boolean, false) then
    return jsonb_build_object('ok', false, 'errors', v_check -> 'errors', 'computed', v_check -> 'computed');
  end if;

  if jsonb_array_length(v_check -> 'exceptions_required') > 0 then
    if not coalesce(p_grant_exception, false) then
      return jsonb_build_object(
        'ok', false,
        'errors', v_check -> 'exceptions_required',
        'exceptions_required', v_check -> 'exceptions_required'
      );
    end if;
    if v_note = '' then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('exception_reason_required'));
    end if;
  end if;

  if v_plan.supersedes_plan_id is not null then
    select * into v_old from public.training_plans where id = v_plan.supersedes_plan_id for update;
    if v_old.id is null or v_old.status <> 'approved' then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array('superseded_plan_changed'));
    end if;
    -- replace the schedule only now that the revision is approved; keep the old row for history
    update public.training_plans
      set status = 'superseded', reviewed_at = now(), reviewed_by = auth.uid(),
          revision_note = case when v_note = '' then 'Replaced by an approved revised schedule.' else v_note end
    where id = v_old.id;
  end if;

  update public.training_plans
    set status = 'approved', approved_at = now(), reviewed_at = now(), reviewed_by = auth.uid(),
        revision_note = v_note,
        exception_granted = (jsonb_array_length(v_check -> 'exceptions_required') > 0 and coalesce(p_grant_exception, false)),
        exception_reason = case when jsonb_array_length(v_check -> 'exceptions_required') > 0 and coalesce(p_grant_exception, false) then v_note else null end
  where id = v_plan.id
  returning * into v_plan;

  perform public._training_plan_enrol(v_plan.id, v_plan.supersedes_plan_id);

  select * into v_plan from public.training_plans where id = v_plan.id;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
  values (
    v_plan.student_id,
    case when v_plan.supersedes_plan_id is not null then 'training_plan_revision_approved' else 'training_plan_approved' end,
    case when v_plan.supersedes_plan_id is not null then 'Revised training schedule approved' else 'Training plan approved' end,
    format('Your %s plan for %s is approved and active%s.%s',
      public._tp_mode_label(v_plan.learning_mode), v_program_title,
      case when v_plan.exception_granted then ' (administrator exception)' else '' end,
      case when v_note = '' then '' else ' Note: ' || v_note end),
    'training_plan', v_plan.id, '/'
  );

  return jsonb_build_object('ok', true, 'plan', to_jsonb(v_plan));
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Site availability, approaching-session reminders, revision history
-- ---------------------------------------------------------------------------
create or replace function public.set_training_site_availability(p_site_id uuid, p_active boolean)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_row public.training_sites%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.is_portal_admin() or public.has_permission('cohorts.manage') or public.has_permission('academic_plans.approve')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  update public.training_sites
    set active = coalesce(p_active, true), updated_by = auth.uid(), updated_at = now()
  where id = p_site_id
  returning * into v_row;
  if v_row.id is null then raise exception 'training_site_not_found' using errcode = 'P0002'; end if;
  return to_jsonb(v_row);
end;
$$;

-- Creates one "session approaching" notification (within 24 hours) per approved session slot.
create or replace function public.notify_approaching_training_sessions()
returns integer
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_count integer := 0;
  r record;
  v_local timestamp := now() at time zone 'Africa/Lagos';
  v_dow integer := extract(dow from v_local)::integer;
  v_next timestamptz;
  v_when text;
  v_title text;
begin
  if auth.uid() is null then return 0; end if;
  for r in
    select tp.id, tp.program_id, tp.learning_mode, tp.session, s.day_of_week, s.starts_min, s.kind, s.starts_min as start_min,
           p.title as program_title
    from public.training_plans tp
    join public.programs p on p.id = tp.program_id
    cross join lateral public._tp_slots(tp.learning_mode, tp.training_days, tp.session) s
    where tp.student_id = auth.uid() and tp.status = 'approved'
  loop
    v_next := ((date_trunc('day', v_local)
        + make_interval(days => ((r.day_of_week - v_dow + 7) % 7), mins => r.starts_min)) at time zone 'Africa/Lagos');
    if v_next < now() then
      v_next := v_next + interval '7 days';
    end if;
    if v_next <= now() + interval '24 hours' then
      if not exists (
        select 1 from public.notifications n
        where n.recipient_id = auth.uid() and n.kind = 'training_session_soon'
          and n.entity_id = r.id and n.created_at > now() - interval '24 hours'
          and n.body like '%' || r.day_of_week || '%' || r.starts_min || '%'
      ) then
        v_when := to_char(v_next at time zone 'Africa/Lagos', 'Dy DD Mon, HH24:MI');
        v_title := case r.kind when 'physical' then 'Physical training session approaching' when 'self_paced' then 'Self-paced learning block approaching' else 'Online cohort session approaching' end;
        insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
        values (
          auth.uid(), 'training_session_soon', v_title,
          format('%s — %s on %s WAT. Day %s time slot %s.',
            coalesce(r.program_title, 'Your course'), public._tp_mode_label(r.learning_mode), v_when, r.day_of_week, r.starts_min),
          'training_plan', r.id, '/'
        );
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  return v_count;
end;
$$;

create or replace function public.training_plan_history(p_plan_id uuid)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_plan public.training_plans%rowtype;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_plan from public.training_plans where id = p_plan_id;
  if v_plan.id is null then return '[]'::jsonb; end if;
  if not (v_plan.student_id = auth.uid() or public.is_academic_reviewer() or public.is_portal_admin()
          or (v_plan.cohort_id is not null and public.is_cohort_teacher(v_plan.cohort_id))) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id,
      'plan_id', e.entity_id,
      'action', e.action,
      'note', coalesce(e.note, ''),
      'actor', coalesce(pr.full_name, pr.name, pr.email, 'System'),
      'snapshot', e.snapshot,
      'created_at', e.created_at
    ) order by e.created_at desc), '[]'::jsonb)
    into v_result
  from public.approval_events e
  left join public.profiles pr on pr.id = e.actor_id
  where e.entity_type = 'training_plan'
    and e.entity_id in (
      select id from public.training_plans
      where student_id = v_plan.student_id and program_id = v_plan.program_id
    );
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Execute privileges
-- ---------------------------------------------------------------------------
grant execute on function public._tp_day_label(integer) to authenticated, anon;
grant execute on function public._tp_hm(integer) to authenticated, anon;
grant execute on function public._tp_mode_label(text) to authenticated, anon;
grant execute on function public._tp_slots(text, smallint[], text) to authenticated, anon;
grant execute on function public.preview_training_plan(jsonb) to authenticated;
grant execute on function public.submit_training_plan(jsonb) to authenticated;
grant execute on function public.review_training_plan(uuid, text, text, boolean) to authenticated;
grant execute on function public.set_training_site_availability(uuid, boolean) to authenticated;
grant execute on function public.notify_approaching_training_sessions() to authenticated;
grant execute on function public.training_plan_history(uuid) to authenticated;
revoke all on function public._training_plan_validate(uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function public._ensure_mode_cohort(uuid, text, date) from public, anon, authenticated;
revoke all on function public._training_plan_enrol(uuid, uuid) from public, anon, authenticated;

commit;
