-- AFRICA OF HOPE LMS — advanced cohort, assignment, interactive and reader support.
-- Idempotent. Adds structures only; does not delete or rewrite existing learning records.

begin;

-- ---------------------------------------------------------------- content format
alter table public.learning_units add column if not exists content_format text not null default 'markdown';
alter table public.learning_units drop constraint if exists learning_units_content_format_check;
alter table public.learning_units add constraint learning_units_content_format_check check (content_format in ('markdown', 'html'));

-- Interactive activities are stored as training_materials rows with metadata and no file.
alter table public.training_materials drop constraint if exists training_materials_location_check;
alter table public.training_materials add constraint training_materials_location_check
  check (file_path is not null or external_url is not null or material_type = 'interactive');

-- ---------------------------------------------------------------- generic updated_at trigger
create or replace function public._touch_row_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- cohort settings
create table if not exists public.cohort_settings (
  cohort_id uuid primary key references public.cohorts(id) on delete cascade,
  category text not null default 'online',
  status text not null default 'active',
  capacity integer,
  registration_deadline date,
  weekly_requirement text not null default '',
  assessment_requirements text not null default '',
  completion_criteria text not null default '',
  plans jsonb not null default '[]'::jsonb,
  progression_mode text not null default 'sequential_unit',
  required_completion_percent numeric not null default 100,
  release_mode text not null default 'manual',
  release_interval_days integer not null default 7,
  cloned_from uuid references public.cohorts(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cohort_settings_category_check check (category in ('online', 'partial')),
  constraint cohort_settings_status_check check (status in ('draft', 'active', 'suspended', 'closed', 'archived')),
  constraint cohort_settings_progression_check check (progression_mode in ('open', 'sequential_unit', 'sequential_week')),
  constraint cohort_settings_release_mode_check check (release_mode in ('manual', 'scheduled')),
  constraint cohort_settings_percent_check check (required_completion_percent >= 0 and required_completion_percent <= 100),
  constraint cohort_settings_interval_check check (release_interval_days >= 1 and release_interval_days <= 90)
);

drop trigger if exists cohort_settings_touch on public.cohort_settings;
create trigger cohort_settings_touch before update on public.cohort_settings
  for each row execute function public._touch_row_updated_at();

alter table public.cohort_settings enable row level security;
drop policy if exists cohort_settings_read on public.cohort_settings;
create policy cohort_settings_read on public.cohort_settings for select using (true);
drop policy if exists cohort_settings_write on public.cohort_settings;
create policy cohort_settings_write on public.cohort_settings for all
  using (public.has_permission('cohorts.manage'))
  with check (public.has_permission('cohorts.manage'));

create table if not exists public.cohort_facilitators (
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  staff_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (cohort_id, staff_id)
);
create index if not exists cohort_facilitators_staff_idx on public.cohort_facilitators (staff_id);
alter table public.cohort_facilitators enable row level security;
drop policy if exists cohort_facilitators_read on public.cohort_facilitators;
create policy cohort_facilitators_read on public.cohort_facilitators for select using (true);
drop policy if exists cohort_facilitators_write on public.cohort_facilitators;
create policy cohort_facilitators_write on public.cohort_facilitators for all
  using (public.has_permission('cohorts.manage'))
  with check (public.has_permission('cohorts.manage'));

-- Co-teachers / facilitators assigned through the Cohort Management Centre get teacher access.
create or replace function public.is_cohort_teacher(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.cohorts where id = c and teacher_id = auth.uid()
  ) or exists (
    select 1 from public.cohort_facilitators where cohort_id = c and staff_id = auth.uid()
  );
$$;

create or replace function public._init_cohort_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.cohort_settings (cohort_id, capacity)
  values (new.id, new.capacity)
  on conflict (cohort_id) do nothing;
  return new;
end;
$$;
drop trigger if exists cohorts_init_settings on public.cohorts;
create trigger cohorts_init_settings after insert on public.cohorts
  for each row execute function public._init_cohort_settings();

insert into public.cohort_settings (cohort_id, capacity)
select c.id, c.capacity from public.cohorts c
on conflict (cohort_id) do nothing;

-- Preserve the previous shared cohort configuration stored in portal_kv.
do $$
declare
  r record;
  v_cohort uuid;
  v jsonb;
begin
  for r in select key, value from public.portal_kv where key like 'academic-cohort-config:%' loop
    begin
      v_cohort := replace(r.key, 'academic-cohort-config:', '')::uuid;
      v := r.value;
      if v is not null and exists (select 1 from public.cohorts where id = v_cohort) then
        update public.cohort_settings set
          category = case when v->>'category' in ('online', 'partial') then v->>'category' else category end,
          status = case when v->>'status' in ('draft', 'active', 'suspended', 'closed', 'archived') then v->>'status' else status end,
          capacity = coalesce(nullif(v->>'capacity', '')::integer, capacity),
          registration_deadline = case when nullif(v->>'registrationDeadline', '') ~ '^\d{4}-\d{2}-\d{2}' then (v->>'registrationDeadline')::date else registration_deadline end,
          weekly_requirement = coalesce(v->>'weeklyRequirement', weekly_requirement),
          assessment_requirements = coalesce(v->>'assessmentRequirements', assessment_requirements),
          completion_criteria = coalesce(v->>'completionCriteria', completion_criteria),
          plans = coalesce(v->'plans', '[]'::jsonb)
        where cohort_id = v_cohort;
      end if;
    exception when others then
      null;
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- release helpers
create or replace function public.cohort_unit_release_at(p_unit_id uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  with recursive chain as (
    select u.id, u.parent_id, u.available_from, 0 as depth
    from public.learning_units u where u.id = p_unit_id
    union all
    select p.id, p.parent_id, p.available_from, ch.depth + 1
    from public.learning_units p join chain ch on p.id = ch.parent_id
    where ch.depth < 20 and p.id <> ch.id
  )
  select max(available_from) from chain;
$$;

create or replace function public.cohort_unit_released(p_unit_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.cohort_unit_release_at(p_unit_id) <= now(), true);
$$;

create or replace function public.cohort_progression_allows(p_unit_id uuid, p_student_id uuid default auth.uid())
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_cohort uuid;
  v_mode text;
  v_required numeric;
  v_path integer[];
  v_root integer;
  v_total integer;
  v_done integer;
  v_student uuid := coalesce(p_student_id, auth.uid());
begin
  if v_student is null then return false; end if;
  select u.cohort_id into v_cohort from public.learning_units u where u.id = p_unit_id;
  if v_cohort is null then return false; end if;
  select cs.progression_mode, cs.required_completion_percent into v_mode, v_required
  from public.cohort_settings cs where cs.cohort_id = v_cohort;
  v_mode := coalesce(v_mode, 'sequential_unit');
  v_required := coalesce(v_required, 100);
  if v_mode = 'open' then return true; end if;
  if exists (
    select 1 from public.student_learning_progress sp
    where sp.student_id = v_student and sp.cohort_id = v_cohort
      and sp.learning_unit_id = p_unit_id and sp.status = 'completed'
  ) then return true; end if;

  with recursive chain as (
    select u.id, u.parent_id, u.position, array[u.position] as path, 0 as depth
    from public.learning_units u where u.id = p_unit_id
    union all
    select p.id, p.parent_id, p.position, array[p.position] || ch.path, ch.depth + 1
    from public.learning_units p join chain ch on p.id = ch.parent_id
    where ch.depth < 20 and p.id <> ch.id
  )
  select path into v_path from chain order by depth desc limit 1;
  if v_path is null then return false; end if;
  v_root := v_path[1];

  -- Traverse every non-archived unit (including draft containers) so the
  -- ordering path is stable, then count approved leaf lessons only.
  if v_mode = 'sequential_week' then
    with recursive tree as (
      select u.id, u.parent_id, u.position, u.status, array[u.position] as path
      from public.learning_units u
      where u.cohort_id = v_cohort and u.parent_id is null and u.archived_at is null
      union all
      select c.id, c.parent_id, c.position, c.status, t.path || c.position
      from public.learning_units c join tree t on c.parent_id = t.id
      where c.cohort_id = v_cohort and c.archived_at is null
    ), leaves as (
      select t.id, t.path from tree t
      where t.status = 'approved'
        and not exists (
          select 1 from public.learning_units ch
          where ch.parent_id = t.id and ch.status = 'approved' and ch.archived_at is null
        )
    )
    select count(*)::integer,
           count(*) filter (
             where exists (
               select 1 from public.student_learning_progress sp
               where sp.student_id = v_student and sp.cohort_id = v_cohort
                 and sp.learning_unit_id = l.id and sp.status = 'completed'
             )
           )::integer
    into v_total, v_done
    from leaves l where l.path[1] < v_root;
  else
    with recursive tree as (
      select u.id, u.parent_id, u.position, u.status, array[u.position] as path
      from public.learning_units u
      where u.cohort_id = v_cohort and u.parent_id is null and u.archived_at is null
      union all
      select c.id, c.parent_id, c.position, c.status, t.path || c.position
      from public.learning_units c join tree t on c.parent_id = t.id
      where c.cohort_id = v_cohort and c.archived_at is null
    ), leaves as (
      select t.id, t.path from tree t
      where t.status = 'approved'
        and not exists (
          select 1 from public.learning_units ch
          where ch.parent_id = t.id and ch.status = 'approved' and ch.archived_at is null
        )
    )
    select count(*)::integer,
           count(*) filter (
             where exists (
               select 1 from public.student_learning_progress sp
               where sp.student_id = v_student and sp.cohort_id = v_cohort
                 and sp.learning_unit_id = l.id and sp.status = 'completed'
             )
           )::integer
    into v_total, v_done
    from leaves l where l.path < v_path;
  end if;

  if coalesce(v_total, 0) = 0 then return true; end if;
  return (v_done::numeric * 100) >= (v_required * v_total);
end;
$$;

create or replace function public.student_can_access_cohort_unit(p_unit_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.learning_units u
    where u.id = p_unit_id
      and u.status = 'approved'
      and u.archived_at is null
      and u.cohort_id is not null
      and public.is_cohort_member(u.cohort_id)
      and public.cohort_unit_released(u.id)
      and public.cohort_progression_allows(u.id, auth.uid())
  );
$$;

-- ---------------------------------------------------------------- release policy updates
drop policy if exists learning_units_read on public.learning_units;
create policy learning_units_read on public.learning_units for select using (
  (archived_at is null and status = 'approved' and cohort_id is not null and public.student_can_access_cohort_unit(id))
  or public.can_manage_learning_unit(id)
  or public.is_academic_reviewer()
  or (archived_at is null and public.has_permission('lessons.manage') and cohort_id is not null and public.is_cohort_teacher(cohort_id))
  or (archived_at is not null and (public.is_academic_reviewer() or (public.has_permission('lessons.manage') and cohort_id is not null and public.is_cohort_teacher(cohort_id)) or created_by = auth.uid()))
);

drop policy if exists training_materials_read on public.training_materials;
create policy training_materials_read on public.training_materials for select using (
  (archived_at is null and status = 'approved' and (
    (cohort_id is not null and public.is_cohort_member(cohort_id) and (learning_unit_id is null or public.student_can_access_cohort_unit(learning_unit_id)))
    or (cohort_id is null and program_id is not null and public.is_program_student(program_id))
  ))
  or created_by = auth.uid()
  or (cohort_id is not null and public.is_cohort_teacher(cohort_id) and (public.has_permission('materials.manage') or public.has_permission('materials.approve')))
  or public.has_permission('materials.approve')
);

drop policy if exists training_materials_private_read on storage.objects;
create policy training_materials_private_read on storage.objects for select using (
  bucket_id = 'training-materials' and exists (
    select 1 from public.training_materials m
    where m.file_path = objects.name and (
      (m.status = 'approved' and m.archived_at is null and (
        (m.cohort_id is not null and public.is_cohort_member(m.cohort_id)
          and (m.learning_unit_id is null or public.student_can_access_cohort_unit(m.learning_unit_id)))
        or (m.cohort_id is null and m.program_id is not null and public.is_program_student(m.program_id))
      ))
      or (public.has_permission('materials.manage') and m.cohort_id is not null and public.is_cohort_teacher(m.cohort_id))
      or public.has_permission('materials.approve')
    )
  )
);

-- ---------------------------------------------------------------- progress trigger / RPC
create or replace function public._validate_student_learning_progress()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_unit_status text;
  v_unit_available timestamptz;
  v_cohort_end date;
  v_auto boolean := false;
begin
  if auth.uid() is null then
    return new;
  end if;
  if public.has_permission('academic_plans.approve') or public.is_cohort_teacher(new.cohort_id) then
    return new;
  end if;

  -- record_learning_progress auto-completes a parent chapter/module once every
  -- approved child lesson is complete. That derived row bypasses release and
  -- progression gates (the children already passed them).
  if exists (
    select 1 from public.learning_units c
    where c.parent_id = new.learning_unit_id and c.status = 'approved' and c.archived_at is null
  ) and not exists (
    select 1 from public.learning_units c
    where c.parent_id = new.learning_unit_id and c.status = 'approved' and c.archived_at is null
      and not exists (
        select 1 from public.student_learning_progress sp
        where sp.student_id = new.student_id and sp.cohort_id = new.cohort_id
          and sp.learning_unit_id = c.id and sp.status = 'completed'
      )
  ) then
    v_auto := true;
  end if;

  if not v_auto then
    select status, available_from into v_unit_status, v_unit_available
    from public.learning_units where id = new.learning_unit_id;
    if v_unit_status is distinct from 'approved' or (v_unit_available is not null and v_unit_available > now()) then
      raise exception 'unit_not_available' using errcode = 'P0001';
    end if;
    if not public.cohort_unit_released(new.learning_unit_id) then
      raise exception 'unit_not_available' using errcode = 'P0001';
    end if;
    if not public.cohort_progression_allows(new.learning_unit_id, new.student_id) then
      raise exception 'progression_requirements_not_met' using errcode = 'P0001';
    end if;
  end if;

  select end_date into v_cohort_end from public.cohorts where id = new.cohort_id;
  if v_cohort_end is not null and now()::date > v_cohort_end then
    raise exception 'course_window_closed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.record_learning_progress(p_unit_id uuid, p_status text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cohort uuid;
  v_parent uuid;
  v_parent_next uuid;
  v_children integer;
  v_unfinished integer;
  v_enrollment public.course_enrollments%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if p_status not in ('in_progress', 'completed') then
    raise exception 'invalid_progress_status' using errcode = 'P0001';
  end if;

  select cohort_id, parent_id into v_cohort, v_parent
  from public.learning_units where id = p_unit_id and archived_at is null;
  if v_cohort is null then raise exception 'learning_unit_not_found' using errcode = 'P0002'; end if;

  if not (public.has_permission('academic_plans.approve') or public.is_cohort_teacher(v_cohort))
     and not public.is_cohort_member(v_cohort) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if not (public.has_permission('academic_plans.approve') or public.is_cohort_teacher(v_cohort)) then
    if not public.cohort_unit_released(p_unit_id) then
      raise exception 'unit_not_available' using errcode = 'P0001';
    end if;
    if not public.cohort_progression_allows(p_unit_id, auth.uid()) then
      raise exception 'progression_requirements_not_met' using errcode = 'P0001';
    end if;
  end if;

  insert into public.student_learning_progress (student_id, cohort_id, learning_unit_id, status, progress_percent, completed_at)
  values (auth.uid(), v_cohort, p_unit_id, p_status, case when p_status = 'completed' then 100 else 50 end,
    case when p_status = 'completed' then now() else null end)
  on conflict (student_id, cohort_id, learning_unit_id) do update
    set status = excluded.status,
        progress_percent = greatest(public.student_learning_progress.progress_percent, excluded.progress_percent),
        completed_at = case when excluded.status = 'completed' then coalesce(public.student_learning_progress.completed_at, now()) else public.student_learning_progress.completed_at end;

  if p_status = 'completed' and v_parent is not null then
    loop
      select count(*) into v_children
      from public.learning_units c
      where c.parent_id = v_parent and c.status = 'approved' and c.archived_at is null;

      select count(*) into v_unfinished
      from public.learning_units c
      where c.parent_id = v_parent and c.status = 'approved' and c.archived_at is null
        and not exists (
          select 1 from public.student_learning_progress sp
          where sp.student_id = auth.uid() and sp.cohort_id = v_cohort
            and sp.learning_unit_id = c.id and sp.status = 'completed'
        );

      exit when v_children = 0 or v_unfinished > 0;

      insert into public.student_learning_progress (student_id, cohort_id, learning_unit_id, status, progress_percent, completed_at)
      values (auth.uid(), v_cohort, v_parent, 'completed', 100, now())
      on conflict (student_id, cohort_id, learning_unit_id) do update
        set status = 'completed',
            progress_percent = 100,
            completed_at = coalesce(public.student_learning_progress.completed_at, now());

      select parent_id into v_parent_next from public.learning_units where id = v_parent;
      exit when v_parent_next is null or v_parent_next = v_parent;
      v_parent := v_parent_next;
    end loop;
  end if;

  select * into v_enrollment from public.course_enrollments where cohort_id = v_cohort and student_id = auth.uid();
  return jsonb_build_object(
    'unit_id', p_unit_id, 'status', p_status,
    'progress_percent', v_enrollment.progress_percent,
    'completion_status', v_enrollment.completion_status
  );
end;
$$;

-- ---------------------------------------------------------------- release automation
create or replace function public.schedule_cohort_releases(
  p_cohort_id uuid,
  p_first_release date default null,
  p_interval_days integer default 7
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cohort public.cohorts%rowtype;
  v_first date;
  v_interval integer;
  v_root record;
  v_idx integer := 0;
  v_release timestamptz;
  v_updated integer;
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('cohorts.manage') or public.is_cohort_teacher(p_cohort_id)) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select * into v_cohort from public.cohorts where id = p_cohort_id;
  if v_cohort.id is null then raise exception 'cohort_not_found' using errcode = 'P0002'; end if;
  v_first := coalesce(p_first_release, v_cohort.start_date, current_date);
  v_interval := greatest(1, least(coalesce(p_interval_days, 7), 90));

  for v_root in
    select u.id from public.learning_units u
    where u.cohort_id = p_cohort_id and u.parent_id is null and u.archived_at is null
    order by u.position, u.created_at
  loop
    v_idx := v_idx + 1;
    v_release := (v_first + ((v_idx - 1) * v_interval))::timestamptz;
    with recursive branch as (
      select u.id from public.learning_units u where u.id = v_root.id
      union all
      select c.id from public.learning_units c join branch b on c.parent_id = b.id
      where c.cohort_id = p_cohort_id and c.archived_at is null
    )
    update public.learning_units u
    set available_from = v_release,
        due_at = case when u.due_at is not null and u.due_at <= v_release then v_release + interval '7 days' else u.due_at end
    from branch b
    where u.id = b.id and u.cohort_id = p_cohort_id;
    get diagnostics v_updated = row_count;
    v_count := v_count + coalesce(v_updated, 0);
  end loop;

  insert into public.cohort_settings (cohort_id, release_mode, release_interval_days)
  values (p_cohort_id, 'scheduled', v_interval)
  on conflict (cohort_id) do update set release_mode = 'scheduled', release_interval_days = v_interval;

  return jsonb_build_object(
    'cohort_id', p_cohort_id, 'weeks', v_idx, 'units_updated', v_count,
    'first_release', v_first, 'interval_days', v_interval
  );
end;
$$;

-- ---------------------------------------------------------------- assignment / rubric / group / peer review tables
alter table public.assignments add column if not exists category text not null default 'assignment';
alter table public.assignments add column if not exists assignment_type text not null default 'individual';
alter table public.assignments add column if not exists late_allowed boolean not null default true;
alter table public.assignments add column if not exists late_penalty_percent numeric not null default 0;
alter table public.assignments add column if not exists resubmission_allowed boolean not null default false;
alter table public.assignments add column if not exists max_resubmissions integer not null default 1;
alter table public.assignments add column if not exists peer_review_enabled boolean not null default false;
alter table public.assignments add column if not exists peer_reviews_required integer not null default 0;
alter table public.assignments add column if not exists peer_review_due_at date;

alter table public.assignments drop constraint if exists assignments_category_check;
alter table public.assignments add constraint assignments_category_check check (category in ('assignment', 'project', 'research', 'practical', 'exercise', 'written', 'presentation'));
alter table public.assignments drop constraint if exists assignments_type_check;
alter table public.assignments add constraint assignments_type_check check (assignment_type in ('individual', 'group'));
alter table public.assignments drop constraint if exists assignments_late_penalty_check;
alter table public.assignments add constraint assignments_late_penalty_check check (late_penalty_percent >= 0 and late_penalty_percent <= 100);
alter table public.assignments drop constraint if exists assignments_resubmission_check;
alter table public.assignments add constraint assignments_resubmission_check check (max_resubmissions >= 0 and max_resubmissions <= 10);
alter table public.assignments drop constraint if exists assignments_peer_reviews_check;
alter table public.assignments add constraint assignments_peer_reviews_check check (peer_reviews_required >= 0 and peer_reviews_required <= 10);

create table if not exists public.assignment_rubrics (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references public.assignments(id) on delete cascade,
  title text not null default 'Grading rubric',
  description text not null default '',
  criteria jsonb not null default '[]'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists assignment_rubrics_touch on public.assignment_rubrics;
create trigger assignment_rubrics_touch before update on public.assignment_rubrics
  for each row execute function public._touch_row_updated_at();

create table if not exists public.assignment_groups (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (assignment_id, name)
);

create table if not exists public.assignment_group_members (
  group_id uuid not null references public.assignment_groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, student_id)
);
create index if not exists assignment_group_members_student_idx on public.assignment_group_members (student_id);

alter table public.submissions add column if not exists group_id uuid references public.assignment_groups(id) on delete set null;
alter table public.submissions add column if not exists resubmission_count integer not null default 0;
alter table public.submissions add column if not exists resubmission_allowed boolean not null default false;
alter table public.submissions add column if not exists rubric_scores jsonb not null default '{}'::jsonb;
alter table public.submissions add column if not exists feedback_history jsonb not null default '[]'::jsonb;
alter table public.submissions add column if not exists peer_review_score numeric;
alter table public.submissions add column if not exists peer_review_feedback text;
create index if not exists submissions_group_idx on public.submissions (group_id);

create table if not exists public.peer_reviews (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'submitted')),
  score numeric,
  feedback text not null default '',
  rubric_scores jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (submission_id, reviewer_id)
);
create index if not exists peer_reviews_reviewer_idx on public.peer_reviews (reviewer_id);
create index if not exists peer_reviews_reviewee_idx on public.peer_reviews (reviewee_id);
drop trigger if exists peer_reviews_touch on public.peer_reviews;
create trigger peer_reviews_touch before update on public.peer_reviews
  for each row execute function public._touch_row_updated_at();

-- ---------------------------------------------------------------- interactive attempts
create table if not exists public.interactive_attempts (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.training_materials(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempt_no integer not null default 1,
  answers jsonb not null default '{}'::jsonb,
  score numeric,
  max_score numeric,
  completed boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (material_id, student_id, attempt_no)
);
create index if not exists interactive_attempts_student_idx on public.interactive_attempts (student_id);

-- ---------------------------------------------------------------- RLS for new tables
alter table public.assignment_rubrics enable row level security;
drop policy if exists assignment_rubrics_read on public.assignment_rubrics;
create policy assignment_rubrics_read on public.assignment_rubrics for select using (
  exists (
    select 1 from public.assignments a where a.id = assignment_rubrics.assignment_id
      and (public.is_cohort_member(a.cohort_id) or public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage'))
  )
);
drop policy if exists assignment_rubrics_write on public.assignment_rubrics;
create policy assignment_rubrics_write on public.assignment_rubrics for all using (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = assignment_rubrics.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
) with check (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = assignment_rubrics.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
);

alter table public.assignment_groups enable row level security;
drop policy if exists assignment_groups_read on public.assignment_groups;
create policy assignment_groups_read on public.assignment_groups for select using (
  exists (
    select 1 from public.assignments a where a.id = assignment_groups.assignment_id
      and (public.is_cohort_member(a.cohort_id) or public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage'))
  )
);
drop policy if exists assignment_groups_write on public.assignment_groups;
create policy assignment_groups_write on public.assignment_groups for all using (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = assignment_groups.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
) with check (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = assignment_groups.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
);

alter table public.assignment_group_members enable row level security;
drop policy if exists assignment_group_members_read on public.assignment_group_members;
create policy assignment_group_members_read on public.assignment_group_members for select using (
  student_id = auth.uid() or exists (
    select 1 from public.assignment_groups g join public.assignments a on a.id = g.assignment_id
    where g.id = assignment_group_members.group_id
      and (public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage') or public.is_cohort_member(a.cohort_id))
  )
);
create or replace function public.student_can_join_assignment_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.assignment_groups g
    join public.assignments a on a.id = g.assignment_id
    where g.id = p_group_id
      and a.assignment_type = 'group'
      and public.is_cohort_member(a.cohort_id)
      and not exists (
        select 1 from public.assignment_group_members m2
        join public.assignment_groups g2 on g2.id = m2.group_id
        where m2.student_id = auth.uid() and g2.assignment_id = a.id
      )
  );
$$;

drop policy if exists assignment_group_members_manage on public.assignment_group_members;
create policy assignment_group_members_manage on public.assignment_group_members for all using (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignment_groups g join public.assignments a on a.id = g.assignment_id
    where g.id = assignment_group_members.group_id and public.is_cohort_teacher(a.cohort_id)
  ))
  or student_id = auth.uid()
) with check (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignment_groups g join public.assignments a on a.id = g.assignment_id
    where g.id = assignment_group_members.group_id and public.is_cohort_teacher(a.cohort_id)
  ))
  or (student_id = auth.uid() and public.student_can_join_assignment_group(group_id))
);

alter table public.peer_reviews enable row level security;
drop policy if exists peer_reviews_read on public.peer_reviews;
create policy peer_reviews_read on public.peer_reviews for select using (
  reviewer_id = auth.uid() or reviewee_id = auth.uid() or exists (
    select 1 from public.assignments a where a.id = peer_reviews.assignment_id
      and (public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage'))
  )
);
drop policy if exists peer_reviews_staff_write on public.peer_reviews;
create policy peer_reviews_staff_write on public.peer_reviews for all using (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = peer_reviews.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
) with check (
  public.has_permission('assignments.manage')
  or (public.has_permission('assignments.own') and exists (
    select 1 from public.assignments a where a.id = peer_reviews.assignment_id and public.is_cohort_teacher(a.cohort_id)
  ))
);

alter table public.interactive_attempts enable row level security;
drop policy if exists interactive_attempts_read on public.interactive_attempts;
create policy interactive_attempts_read on public.interactive_attempts for select using (
  student_id = auth.uid()
  or exists (
    select 1 from public.training_materials m where m.id = interactive_attempts.material_id
      and ((m.cohort_id is not null and public.is_cohort_teacher(m.cohort_id)) or public.has_permission('materials.manage') or public.has_permission('materials.approve'))
  )
);

-- Group members can preview attachments attached by a teammate.
drop policy if exists classwork_submissions_select on storage.objects;
create policy classwork_submissions_select on storage.objects for select using (
  bucket_id = 'classwork-submissions' and (
    (storage.foldername(name))[2] = auth.uid()::text
    or exists (
      select 1 from public.assignments a where a.id::text = (storage.foldername(objects.name))[1]
        and (public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage'))
    )
    or exists (
      select 1 from public.assignment_groups g
      join public.assignment_group_members gm on gm.group_id = g.id
      join public.assignment_group_members me on me.group_id = g.id
      where g.assignment_id::text = (storage.foldername(objects.name))[1]
        and gm.student_id::text = (storage.foldername(objects.name))[2]
        and me.student_id = auth.uid()
    )
  )
);

-- ---------------------------------------------------------------- cohort clone
create or replace function public.clone_cohort(
  p_source_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null,
  p_teacher_id uuid default null,
  p_room text default null,
  p_capacity integer default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_src public.cohorts%rowtype;
  v_new uuid := gen_random_uuid();
  v_code text;
  v_settings public.cohort_settings%rowtype;
  v_unit record;
  v_assignment record;
  v_quiz record;
  v_map_unit jsonb := '{}'::jsonb;
  v_map_assign jsonb := '{}'::jsonb;
  v_map_quiz jsonb := '{}'::jsonb;
  v_new_unit uuid;
  v_new_assign uuid;
  v_new_quiz uuid;
  v_original_unit uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('cohorts.manage') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select * into v_src from public.cohorts where id = p_source_id;
  if v_src.id is null then raise exception 'cohort_not_found' using errcode = 'P0002'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'cohort_name_required' using errcode = 'P0001'; end if;

  v_code := 'COH-' || to_char(coalesce(p_start_date, current_date), 'YYYYMM') || '-'
    || upper(substr(replace(v_new::text, '-', ''), 1, 5));
  if exists (select 1 from public.cohorts where code = v_code) then
    v_code := v_code || '-' || upper(substr(md5(v_new::text), 1, 3));
  end if;

  insert into public.cohorts (id, program_id, name, code, teacher_id, start_date, end_date, capacity, enrollment_opens_at, enrollment_closes_at, enrollment_status, room)
  values (v_new, v_src.program_id, btrim(p_name), v_code, coalesce(p_teacher_id, v_src.teacher_id),
    coalesce(p_start_date, current_date), coalesce(p_end_date, current_date + 30),
    coalesce(p_capacity, v_src.capacity), v_src.enrollment_opens_at, v_src.enrollment_closes_at, 'draft', coalesce(p_room, v_src.room));

  select * into v_settings from public.cohort_settings where cohort_id = p_source_id;
  insert into public.cohort_settings (
    cohort_id, category, status, capacity, registration_deadline, weekly_requirement,
    assessment_requirements, completion_criteria, plans, progression_mode,
    required_completion_percent, release_mode, release_interval_days, cloned_from
  ) values (
    v_new, coalesce(v_settings.category, 'online'), 'draft', coalesce(p_capacity, v_src.capacity),
    v_settings.registration_deadline, coalesce(v_settings.weekly_requirement, ''),
    coalesce(v_settings.assessment_requirements, ''), coalesce(v_settings.completion_criteria, ''),
    coalesce(v_settings.plans, '[]'::jsonb), coalesce(v_settings.progression_mode, 'sequential_unit'),
    coalesce(v_settings.required_completion_percent, 100), coalesce(v_settings.release_mode, 'manual'),
    coalesce(v_settings.release_interval_days, 7), p_source_id
  )
  on conflict (cohort_id) do update set
    category = excluded.category, status = excluded.status, capacity = excluded.capacity,
    registration_deadline = excluded.registration_deadline, weekly_requirement = excluded.weekly_requirement,
    assessment_requirements = excluded.assessment_requirements, completion_criteria = excluded.completion_criteria,
    plans = excluded.plans, progression_mode = excluded.progression_mode,
    required_completion_percent = excluded.required_completion_percent,
    release_mode = excluded.release_mode, release_interval_days = excluded.release_interval_days,
    cloned_from = excluded.cloned_from;

  insert into public.cohort_facilitators (cohort_id, staff_id, created_by)
  select v_new, staff_id, auth.uid() from public.cohort_facilitators where cohort_id = p_source_id
  on conflict (cohort_id, staff_id) do nothing;

  -- Copy the learning structure, top-down, without assessment links yet.
  for v_unit in
    with recursive tree as (
      select u.*, 0 as depth from public.learning_units u
      where u.cohort_id = p_source_id and u.parent_id is null and u.archived_at is null
      union all
      select c.*, t.depth + 1 from public.learning_units c join tree t on c.parent_id = t.id
      where c.cohort_id = p_source_id and c.archived_at is null
    )
    select * from tree order by depth, position, created_at
  loop
    v_new_unit := gen_random_uuid();
    insert into public.learning_units (
      id, program_id, cohort_id, course_plan_id, title, summary, unit_type, position,
      available_from, due_at, status, created_by, learning_objectives, lesson_type,
      content_body, estimated_minutes, published_at, content_format
    ) values (
      v_new_unit, v_unit.program_id, v_new, null, v_unit.title, v_unit.summary, v_unit.unit_type,
      v_unit.position, v_unit.available_from, v_unit.due_at, v_unit.status, auth.uid(),
      v_unit.learning_objectives, v_unit.lesson_type, v_unit.content_body,
      v_unit.estimated_minutes, v_unit.published_at, coalesce(v_unit.content_format, 'markdown')
    );
    if v_unit.parent_id is not null then
      update public.learning_units
      set parent_id = (v_map_unit ->> (v_unit.parent_id::text))::uuid
      where id = v_new_unit;
    end if;
    v_map_unit := v_map_unit || jsonb_build_object(v_unit.id::text, v_new_unit::text);
  end loop;

  -- Copy learning materials (shared file references, no student data).
  for v_unit in
    select * from public.training_materials where cohort_id = p_source_id and archived_at is null
  loop
    v_original_unit := v_unit.learning_unit_id;
    insert into public.training_materials (
      program_id, cohort_id, learning_unit_id, title, description, material_type,
      file_path, external_url, mime_type, status, created_by, approved_at, file_name,
      file_size, sort_order, captions_url, archived_at, metadata
    ) values (
      v_unit.program_id, v_new,
      case when v_original_unit is not null then (v_map_unit ->> (v_original_unit::text))::uuid else null end,
      v_unit.title, v_unit.description, v_unit.material_type, v_unit.file_path, v_unit.external_url,
      v_unit.mime_type, v_unit.status, auth.uid(),
      case when v_unit.status = 'approved' then now() else null end,
      v_unit.file_name, v_unit.file_size, v_unit.sort_order, v_unit.captions_url, v_unit.archived_at, v_unit.metadata
    );
  end loop;

  -- Copy assignment templates + grading rubrics (never submissions).
  for v_assignment in select * from public.assignments where cohort_id = p_source_id loop
    v_new_assign := gen_random_uuid();
    insert into public.assignments (
      id, cohort_id, title, description, due_date, max_score, max_marks, status, created_by,
      time_limit_minutes, grade_weight, category, assignment_type, late_allowed,
      late_penalty_percent, resubmission_allowed, max_resubmissions, peer_review_enabled,
      peer_reviews_required, peer_review_due_at
    ) values (
      v_new_assign, v_new, v_assignment.title, v_assignment.description, v_assignment.due_date,
      v_assignment.max_score, v_assignment.max_marks, v_assignment.status, auth.uid(),
      v_assignment.time_limit_minutes, v_assignment.grade_weight, coalesce(v_assignment.category, 'assignment'),
      coalesce(v_assignment.assignment_type, 'individual'), coalesce(v_assignment.late_allowed, true),
      coalesce(v_assignment.late_penalty_percent, 0), coalesce(v_assignment.resubmission_allowed, false),
      coalesce(v_assignment.max_resubmissions, 1), coalesce(v_assignment.peer_review_enabled, false),
      coalesce(v_assignment.peer_reviews_required, 0), v_assignment.peer_review_due_at
    );
    v_map_assign := v_map_assign || jsonb_build_object(v_assignment.id::text, v_new_assign::text);
    insert into public.assignment_rubrics (assignment_id, title, description, criteria, created_by)
    select v_new_assign, r.title, r.description, r.criteria, auth.uid()
    from public.assignment_rubrics r where r.assignment_id = v_assignment.id;
  end loop;

  -- Copy assessment templates (quizzes + questions); never attempts.
  for v_quiz in select * from public.quizzes where cohort_id = p_source_id loop
    v_new_quiz := gen_random_uuid();
    insert into public.quizzes (
      id, title, description, program_id, cohort_id, created_by, status, time_limit_minutes,
      max_attempts, pass_mark, shuffle_questions, shuffle_options, show_answers, opens_at,
      closes_at, question_count, total_points, grade_weight, is_entrance
    ) values (
      v_new_quiz, v_quiz.title, v_quiz.description, v_quiz.program_id, v_new, auth.uid(),
      case when v_quiz.status = 'published' then 'published' else 'draft' end,
      v_quiz.time_limit_minutes, v_quiz.max_attempts, v_quiz.pass_mark, v_quiz.shuffle_questions,
      v_quiz.shuffle_options, v_quiz.show_answers, v_quiz.opens_at, v_quiz.closes_at,
      v_quiz.question_count, v_quiz.total_points, v_quiz.grade_weight, false
    );
    v_map_quiz := v_map_quiz || jsonb_build_object(v_quiz.id::text, v_new_quiz::text);
    insert into public.quiz_questions (quiz_id, position, type, prompt, options, correct, points, explanation)
    select v_new_quiz, q.position, q.type, q.prompt, q.options, q.correct, q.points, q.explanation
    from public.quiz_questions q where q.quiz_id = v_quiz.id;
  end loop;

  -- Restore assessment links on the copied lessons.
  for v_unit in select * from public.learning_units where cohort_id = p_source_id loop
    v_new_unit := (v_map_unit ->> (v_unit.id::text))::uuid;
    if v_new_unit is not null then
      update public.learning_units set
        classwork_assignment_id = case when v_unit.classwork_assignment_id is not null then (v_map_assign ->> (v_unit.classwork_assignment_id::text))::uuid else null end,
        quiz_id = case when v_unit.quiz_id is not null then (v_map_quiz ->> (v_unit.quiz_id::text))::uuid else null end
      where id = v_new_unit;
    end if;
  end loop;

  for v_assignment in select id, learning_unit_id from public.assignments where cohort_id = p_source_id and learning_unit_id is not null loop
    v_new_assign := (v_map_assign ->> (v_assignment.id::text))::uuid;
    v_new_unit := (v_map_unit ->> (v_assignment.learning_unit_id::text))::uuid;
    if v_new_assign is not null and v_new_unit is not null then
      update public.assignments set learning_unit_id = v_new_unit where id = v_new_assign;
    end if;
  end loop;

  for v_quiz in select id, learning_unit_id from public.quizzes where cohort_id = p_source_id and learning_unit_id is not null loop
    v_new_quiz := (v_map_quiz ->> (v_quiz.id::text))::uuid;
    v_new_unit := (v_map_unit ->> (v_quiz.learning_unit_id::text))::uuid;
    if v_new_quiz is not null and v_new_unit is not null then
      update public.quizzes set learning_unit_id = v_new_unit where id = v_new_quiz;
    end if;
  end loop;

  return v_new;
end;
$$;

-- ---------------------------------------------------------------- interactive attempt RPC
create or replace function public.submit_interactive_attempt(
  p_material_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_score numeric default 0,
  p_max_score numeric default 0,
  p_completed boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_mat public.training_materials%rowtype;
  v_next integer;
  v_score numeric;
  v_max numeric;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'Active') then
    raise exception 'profile_inactive' using errcode = 'P0001';
  end if;
  select * into v_mat from public.training_materials where id = p_material_id;
  if v_mat.id is null or v_mat.status <> 'approved' or v_mat.archived_at is not null then
    raise exception 'activity_not_available' using errcode = 'P0001';
  end if;
  if coalesce(v_mat.material_type, '') <> 'interactive' then
    raise exception 'not_interactive_activity' using errcode = 'P0001';
  end if;
  if v_mat.cohort_id is not null then
    if not public.is_cohort_member(v_mat.cohort_id) then raise exception 'forbidden' using errcode = 'P0001'; end if;
    if v_mat.learning_unit_id is not null and not public.student_can_access_cohort_unit(v_mat.learning_unit_id) then
      raise exception 'unit_not_available' using errcode = 'P0001';
    end if;
  else
    if v_mat.program_id is null or not public.is_program_student(v_mat.program_id) then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
  end if;

  v_max := greatest(0, coalesce(p_max_score, 0));
  v_score := least(greatest(0, coalesce(p_score, 0)), v_max);
  select coalesce(max(attempt_no), 0) + 1 into v_next
  from public.interactive_attempts where material_id = p_material_id and student_id = auth.uid();
  insert into public.interactive_attempts (material_id, student_id, attempt_no, answers, score, max_score, completed, completed_at)
  values (p_material_id, auth.uid(), v_next, coalesce(p_answers, '{}'::jsonb),
    case when v_max > 0 then v_score else null end,
    case when v_max > 0 then v_max else null end,
    coalesce(p_completed, false),
    case when coalesce(p_completed, false) then now() else null end)
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id, 'attempt_no', v_next,
    'score', case when v_max > 0 then v_score else null end,
    'max_score', case when v_max > 0 then v_max else null end,
    'completed', coalesce(p_completed, false)
  );
end;
$$;

-- ---------------------------------------------------------------- assignment submission RPC
create or replace function public.submit_assignment_work(
  p_assignment_id uuid,
  p_response_text text default '',
  p_attachment_path text default null,
  p_group_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_a public.assignments%rowtype;
  v_sub public.submissions%rowtype;
  v_group uuid;
  v_group_name text;
  v_response text;
  v_attach text;
  v_is_late boolean;
  v_member record;
  v_existing public.submissions%rowtype;
  v_allowed boolean;
  v_rows integer := 0;
  v_teacher uuid;
  v_actor_name text;
  v_first_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'Active') then
    raise exception 'profile_inactive' using errcode = 'P0001';
  end if;
  select * into v_a from public.assignments where id = p_assignment_id;
  if v_a.id is null then raise exception 'assignment_not_found' using errcode = 'P0002'; end if;
  if not public.is_cohort_member(v_a.cohort_id) then raise exception 'forbidden' using errcode = 'P0001'; end if;
  if v_a.learning_unit_id is not null and not public.cohort_unit_released(v_a.learning_unit_id) then
    raise exception 'unit_not_available' using errcode = 'P0001';
  end if;
  if v_a.time_limit_minutes is not null then
    raise exception 'use_timed_classwork' using errcode = 'P0001';
  end if;

  v_response := coalesce(p_response_text, '');
  v_attach := nullif(btrim(coalesce(p_attachment_path, '')), '');
  if v_attach is not null then
    if v_attach like 'b2:classwork-submissions/%' then
      if substr(v_attach, length('b2:classwork-submissions/') + 1)
         not like (p_assignment_id::text || '/' || auth.uid()::text || '/%') then
        raise exception 'invalid_attachment_path' using errcode = 'P0001';
      end if;
    else
      if v_attach not like (p_assignment_id::text || '/' || auth.uid()::text || '/%') then
        raise exception 'invalid_attachment_path' using errcode = 'P0001';
      end if;
      if not exists (select 1 from storage.objects where bucket_id = 'classwork-submissions' and name = v_attach) then
        raise exception 'attachment_not_found' using errcode = 'P0001';
      end if;
    end if;
  end if;
  if length(btrim(v_response)) = 0 and v_attach is null then
    raise exception 'assignment_empty' using errcode = 'P0001';
  end if;

  if v_a.assignment_type = 'group' then
    v_group := p_group_id;
    if v_group is null then raise exception 'group_required' using errcode = 'P0001'; end if;
    select g.name into v_group_name
    from public.assignment_groups g
    join public.assignment_group_members m on m.group_id = g.id
    where g.id = v_group and g.assignment_id = p_assignment_id and m.student_id = auth.uid();
    if v_group_name is null then raise exception 'group_membership_required' using errcode = 'P0001'; end if;
  else
    v_group := null;
  end if;

  v_is_late := v_a.due_date is not null and current_date > v_a.due_date;
  if v_is_late and not coalesce(v_a.late_allowed, true) then
    raise exception 'late_submissions_not_allowed' using errcode = 'P0001';
  end if;

  select * into v_existing from public.submissions
  where assignment_id = p_assignment_id and student_id = auth.uid() for update;
  if v_existing.id is not null and v_existing.status in ('Submitted', 'Graded') then
    v_allowed := coalesce(v_existing.resubmission_allowed, false)
      or (coalesce(v_a.resubmission_allowed, false) and coalesce(v_existing.resubmission_count, 0) < coalesce(v_a.max_resubmissions, 1));
    if not v_allowed then raise exception 'resubmission_not_allowed' using errcode = 'P0001'; end if;
  end if;

  if v_group is not null then
    for v_member in
      select student_id from public.assignment_group_members where group_id = v_group
    loop
      select * into v_existing from public.submissions
      where assignment_id = p_assignment_id and student_id = v_member.student_id for update;
      if v_existing.id is not null and v_existing.status in ('Submitted', 'Graded') then
        v_allowed := coalesce(v_existing.resubmission_allowed, false)
          or (coalesce(v_a.resubmission_allowed, false) and coalesce(v_existing.resubmission_count, 0) < coalesce(v_a.max_resubmissions, 1));
        if not v_allowed then
          raise exception 'resubmission_not_allowed' using errcode = 'P0001';
        end if;
      end if;
    end loop;
  end if;

  if v_group is not null then
    for v_member in
      select student_id from public.assignment_group_members where group_id = v_group order by student_id
    loop
      select * into v_existing from public.submissions
      where assignment_id = p_assignment_id and student_id = v_member.student_id for update;
      if v_existing.id is null then
        insert into public.submissions (assignment_id, student_id, status, response_text, attachment_path, started_at, submitted_at, is_late, group_id)
        values (p_assignment_id, v_member.student_id, 'Submitted', v_response, v_attach, now(), now(), v_is_late, v_group)
        returning id into v_existing.id;
        if v_first_id is null then v_first_id := v_existing.id; end if;
      else
        update public.submissions set
          status = 'Submitted',
          response_text = v_response,
          attachment_path = v_attach,
          submitted_at = now(),
          started_at = coalesce(started_at, now()),
          is_late = v_is_late,
          group_id = v_group,
          resubmission_count = case when v_existing.status in ('Submitted', 'Graded') then coalesce(v_existing.resubmission_count, 0) + 1 else coalesce(v_existing.resubmission_count, 0) end,
          resubmission_allowed = false,
          marks = null,
          feedback = '',
          graded_at = null,
          rubric_scores = '{}'::jsonb,
          feedback_history = case when v_existing.status = 'Graded' then
            coalesce(v_existing.feedback_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('marks', v_existing.marks, 'feedback', v_existing.feedback, 'graded_at', v_existing.graded_at))
            else coalesce(v_existing.feedback_history, '[]'::jsonb) end
        where id = v_existing.id;
      end if;
      v_rows := v_rows + 1;
    end loop;
  else
    select * into v_existing from public.submissions
    where assignment_id = p_assignment_id and student_id = auth.uid() for update;
    if v_existing.id is null then
      insert into public.submissions (assignment_id, student_id, status, response_text, attachment_path, started_at, submitted_at, is_late)
      values (p_assignment_id, auth.uid(), 'Submitted', v_response, v_attach, now(), now(), v_is_late)
      returning id into v_first_id;
    else
      update public.submissions set
        status = 'Submitted',
        response_text = v_response,
        attachment_path = v_attach,
        submitted_at = now(),
        started_at = coalesce(started_at, now()),
        is_late = v_is_late,
        group_id = null,
        resubmission_count = case when v_existing.status in ('Submitted', 'Graded') then coalesce(v_existing.resubmission_count, 0) + 1 else coalesce(v_existing.resubmission_count, 0) end,
        resubmission_allowed = false,
        marks = null,
        feedback = '',
        graded_at = null,
        rubric_scores = '{}'::jsonb,
        feedback_history = case when v_existing.status = 'Graded' then
          coalesce(v_existing.feedback_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('marks', v_existing.marks, 'feedback', v_existing.feedback, 'graded_at', v_existing.graded_at))
          else coalesce(v_existing.feedback_history, '[]'::jsonb) end
      where id = v_existing.id;
      v_first_id := v_existing.id;
    end if;
    v_rows := 1;
  end if;
  if v_first_id is null then
    select id into v_first_id from public.submissions
    where assignment_id = p_assignment_id and student_id = auth.uid();
  end if;

  select teacher_id into v_teacher from public.cohorts where id = v_a.cohort_id;
  select full_name into v_actor_name from public.profiles where id = auth.uid();
  if v_teacher is not null and v_teacher <> auth.uid() then
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (v_teacher, 'assignment_submitted', 'Assignment submitted',
      coalesce(v_actor_name, 'A student') || ' submitted "' || v_a.title || '"'
        || case when v_group_name is not null then ' for group ' || v_group_name else '' end
        || case when v_is_late then ' (late).' else '.' end,
      'submission', v_first_id);
  end if;

  return jsonb_build_object(
    'submission_id', v_first_id, 'status', 'Submitted', 'is_late', v_is_late,
    'group_id', v_group, 'rows', v_rows
  );
end;
$$;

-- ---------------------------------------------------------------- rubric grading RPC
create or replace function public.review_assignment_submission(
  p_submission_id uuid,
  p_marks numeric,
  p_feedback text default '',
  p_rubric_scores jsonb default null,
  p_allow_resubmission boolean default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub public.submissions%rowtype;
  v_a public.assignments%rowtype;
  v_row public.submissions%rowtype;
  v_limit numeric;
  v_group uuid;
  v_rows integer := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_sub from public.submissions where id = p_submission_id for update;
  if v_sub.id is null then raise exception 'submission_not_found' using errcode = 'P0002'; end if;
  select * into v_a from public.assignments where id = v_sub.assignment_id;
  if not (public.has_permission('assignments.manage') or (public.has_permission('assignments.own') and public.is_cohort_teacher(v_a.cohort_id))) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_limit := coalesce(nullif(v_a.max_marks, 0), nullif(v_a.max_score, 0), 100);
  if p_marks is null or p_marks < 0 or p_marks > v_limit then
    raise exception 'invalid_marks' using errcode = 'P0001';
  end if;
  v_group := v_sub.group_id;

  for v_row in
    select * from public.submissions
    where assignment_id = v_sub.assignment_id
      and (id = p_submission_id or (v_group is not null and group_id = v_group))
    for update
  loop
    update public.submissions set
      marks = p_marks,
      feedback = coalesce(p_feedback, ''),
      status = 'Graded',
      graded_at = now(),
      rubric_scores = coalesce(p_rubric_scores, v_row.rubric_scores, '{}'::jsonb),
      resubmission_allowed = coalesce(p_allow_resubmission, v_row.resubmission_allowed),
      feedback_history = case when v_row.status = 'Graded' then
        coalesce(v_row.feedback_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('marks', v_row.marks, 'feedback', v_row.feedback, 'graded_at', v_row.graded_at))
        else coalesce(v_row.feedback_history, '[]'::jsonb) end
    where id = v_row.id;
    v_rows := v_rows + 1;
  end loop;

  return jsonb_build_object('updated', v_rows, 'group_id', v_group, 'marks', p_marks);
end;
$$;

-- ---------------------------------------------------------------- peer review RPCs
create or replace function public.assign_peer_reviews(
  p_assignment_id uuid,
  p_reviews_per_student integer default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_a public.assignments%rowtype;
  v_count integer;
  v_targets text[];
  v_n integer;
  v_reviewer record;
  v_idx integer := 0;
  v_k integer;
  v_try integer;
  v_key text;
  v_sub record;
  v_added integer;
  v_review_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_a from public.assignments where id = p_assignment_id;
  if v_a.id is null then raise exception 'assignment_not_found' using errcode = 'P0002'; end if;
  if not (public.has_permission('assignments.manage') or (public.has_permission('assignments.own') and public.is_cohort_teacher(v_a.cohort_id))) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if not coalesce(v_a.peer_review_enabled, false) then
    raise exception 'peer_review_not_enabled' using errcode = 'P0001';
  end if;

  delete from public.peer_reviews where assignment_id = p_assignment_id and status = 'pending';
  v_count := greatest(1, least(coalesce(p_reviews_per_student, nullif(v_a.peer_reviews_required, 0), 1), 10));
  v_targets := array(
    select distinct coalesce(s.group_id::text, s.student_id::text)
    from public.submissions s
    where s.assignment_id = p_assignment_id and s.status in ('Submitted', 'Graded')
  );
  v_n := coalesce(array_length(v_targets, 1), 0);
  if v_n = 0 then return jsonb_build_object('assignment_id', p_assignment_id, 'assigned', 0); end if;

  for v_reviewer in
    select cs.student_id from public.cohort_students cs
    where cs.cohort_id = v_a.cohort_id and cs.active
    order by cs.student_id
  loop
    v_idx := v_idx + 1;
    v_added := 0;
    for v_k in 1..v_count loop
      v_try := 0;
      while v_try < v_n and v_added < v_count loop
        v_key := v_targets[((v_idx + v_k + v_try - 2) % v_n) + 1];
        select s.id, s.student_id, s.group_id into v_sub
        from public.submissions s
        where s.assignment_id = p_assignment_id and s.status in ('Submitted', 'Graded')
          and coalesce(s.group_id::text, s.student_id::text) = v_key
        order by s.submitted_at nulls last, s.id
        limit 1;
        if v_sub.id is not null and v_sub.student_id <> v_reviewer.student_id
           and not exists (
             select 1 from public.peer_reviews pr
             where pr.assignment_id = p_assignment_id and pr.reviewer_id = v_reviewer.student_id and pr.submission_id = v_sub.id
           )
           and not exists (
             select 1 from public.assignment_group_members m1
             join public.assignment_group_members m2 on m1.group_id = m2.group_id
             where m1.student_id = v_reviewer.student_id and m2.student_id = v_sub.student_id
           ) then
          v_review_id := null;
          insert into public.peer_reviews (assignment_id, submission_id, reviewer_id, reviewee_id)
          values (p_assignment_id, v_sub.id, v_reviewer.student_id, v_sub.student_id)
          on conflict (submission_id, reviewer_id) do nothing
          returning id into v_review_id;
          if v_review_id is not null then
            v_added := v_added + 1;
            insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
            values (v_reviewer.student_id, 'peer_review_assigned', 'Peer review assigned',
              'Review a classmate''s work for "' || v_a.title || '".', 'assignment', p_assignment_id);
          end if;
          exit;
        end if;
        v_try := v_try + 1;
      end loop;
      exit when v_added >= v_count;
    end loop;
  end loop;

  return jsonb_build_object('assignment_id', p_assignment_id, 'assigned', (select count(*) from public.peer_reviews where assignment_id = p_assignment_id));
end;
$$;

create or replace function public.submit_peer_review(
  p_review_id uuid,
  p_score numeric default null,
  p_feedback text default '',
  p_rubric_scores jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_pr public.peer_reviews%rowtype;
  v_a public.assignments%rowtype;
  v_avg numeric;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_pr from public.peer_reviews where id = p_review_id for update;
  if v_pr.id is null then raise exception 'peer_review_not_found' using errcode = 'P0002'; end if;
  if v_pr.reviewer_id <> auth.uid() then raise exception 'forbidden' using errcode = 'P0001'; end if;
  if v_pr.status = 'submitted' then raise exception 'peer_review_already_submitted' using errcode = 'P0001'; end if;
  update public.peer_reviews set
    status = 'submitted',
    score = case when p_score is null then null else greatest(0, least(p_score, 100)) end,
    feedback = coalesce(p_feedback, ''),
    rubric_scores = coalesce(p_rubric_scores, '{}'::jsonb),
    submitted_at = now()
  where id = p_review_id;
  select avg(score) into v_avg from public.peer_reviews where submission_id = v_pr.submission_id and status = 'submitted' and score is not null;
  update public.submissions set peer_review_score = v_avg where id = v_pr.submission_id;
  select * into v_a from public.assignments where id = v_pr.assignment_id;
  if v_a.cohort_id is not null and (select teacher_id from public.cohorts where id = v_a.cohort_id) is not null then
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values ((select teacher_id from public.cohorts where id = v_a.cohort_id), 'peer_review_submitted', 'Peer review submitted',
      'A student submitted a peer review for "' || v_a.title || '".', 'assignment', v_pr.assignment_id);
  end if;
  return jsonb_build_object('id', v_pr.id, 'status', 'submitted', 'peer_review_score', v_avg);
end;
$$;

-- ---------------------------------------------------------------- notification triggers
create or replace function public._notify_lms_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
  select cs.student_id, 'assignment_assigned', 'New assignment: ' || new.title,
    coalesce(nullif(new.description, ''), 'Open Assessments & Results for the brief.')
      || case when new.due_date is not null then ' Due ' || new.due_date || '.' else '' end,
    'assignment', new.id
  from public.cohort_students cs
  where cs.cohort_id = new.cohort_id and cs.active;
  return new;
end;
$$;
drop trigger if exists assignments_notify_students on public.assignments;
create trigger assignments_notify_students after insert on public.assignments
  for each row execute function public._notify_lms_assignment();

create or replace function public._notify_lms_unit_published()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') and new.cohort_id is not null then
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    select cs.student_id, 'lesson_published', 'New lesson: ' || new.title,
      case when new.available_from is not null and new.available_from > now()
        then 'Scheduled to open ' || to_char(new.available_from, 'YYYY-MM-DD HH24:MI') || '.'
        else 'Open your course to start this lesson.' end,
      'learning_unit', new.id
    from public.cohort_students cs
    where cs.cohort_id = new.cohort_id and cs.active;
  end if;
  return new;
end;
$$;
drop trigger if exists learning_units_notify_students on public.learning_units;
create trigger learning_units_notify_students after insert or update of status on public.learning_units
  for each row execute function public._notify_lms_unit_published();

create or replace function public.program_student_ids(p_program uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct p.id
  from public.profiles p
  where p.status = 'Active' and p.role = 'Student'
    and (
      p_program = any(coalesce(p.program_ids, array[]::uuid[]))
      or exists (
        select 1 from public.self_paced_participations sp
        where sp.user_id = p.id and sp.program_id = p_program and sp.status in ('active', 'pending_approval')
      )
      or exists (
        select 1 from public.self_paced_plans spp
        where spp.user_id = p.id and spp.program_id = p_program
      )
      or exists (
        select 1 from public.cohort_students cs
        join public.cohorts c on c.id = cs.cohort_id
        where cs.student_id = p.id and coalesce(cs.active, true) and c.program_id = p_program
      )
    );
$$;

create or replace function public._notify_lms_material_published()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    if new.cohort_id is not null then
      insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
      select cs.student_id, 'material_published', 'New learning resource: ' || new.title,
        coalesce(nullif(new.description, ''), 'Open your course to view it.'), 'training_material', new.id
      from public.cohort_students cs
      where cs.cohort_id = new.cohort_id and cs.active;
    elsif new.program_id is not null then
      insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
      select sid, 'material_published', 'New learning resource: ' || new.title,
        coalesce(nullif(new.description, ''), 'Open your course to view it.'), 'training_material', new.id
      from public.program_student_ids(new.program_id) sid;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists training_materials_notify_students on public.training_materials;
create trigger training_materials_notify_students after insert or update of status on public.training_materials
  for each row execute function public._notify_lms_material_published();

create or replace function public._notify_lms_quiz_published()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if new.cohort_id is not null then
      insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
      select cs.student_id, 'assessment_published', 'New assessment: ' || new.title,
        'Open Assessments & Results to view the details.', 'quiz', new.id
      from public.cohort_students cs
      where cs.cohort_id = new.cohort_id and cs.active;
    elsif new.program_id is not null then
      insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
      select sid, 'assessment_published', 'New assessment: ' || new.title,
        'Open Assessments & Results to view the details.', 'quiz', new.id
      from public.program_student_ids(new.program_id) sid;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists quizzes_notify_students on public.quizzes;
create trigger quizzes_notify_students after insert or update of status on public.quizzes
  for each row execute function public._notify_lms_quiz_published();

create or replace function public._notify_lms_submission_graded()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_max numeric;
begin
  if new.status = 'Graded' and (old.status is distinct from 'Graded' or old.marks is distinct from new.marks or old.feedback is distinct from new.feedback) then
    select title, coalesce(nullif(max_marks, 0), nullif(max_score, 0), 100) into v_title, v_max
    from public.assignments where id = new.assignment_id;
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (new.student_id, 'assignment_graded', 'Assignment graded: ' || coalesce(v_title, 'Assignment'),
      'Score: ' || coalesce(new.marks::text, '0') || '/' || coalesce(v_max::text, '100') || '. Open Assessments & Results for feedback.',
      'submission', new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists submissions_notify_graded on public.submissions;
create trigger submissions_notify_graded after update of status, marks, feedback on public.submissions
  for each row execute function public._notify_lms_submission_graded();

create or replace function public._notify_lms_thread()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
  select cs.student_id, 'discussion_new', 'New discussion: ' || new.title,
    coalesce(new.author_name, 'A classmate') || ' started a discussion in your cohort.', 'discussion', null
  from public.cohort_students cs
  where cs.cohort_id = new.cohort_id and cs.active and cs.student_id <> coalesce(new.author_id, '00000000-0000-0000-0000-000000000000'::uuid);
  return new;
end;
$$;
drop trigger if exists discussion_threads_notify on public.discussion_threads;
create trigger discussion_threads_notify after insert on public.discussion_threads
  for each row execute function public._notify_lms_thread();

create or replace function public._notify_lms_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_thread public.discussion_threads%rowtype;
begin
  select * into v_thread from public.discussion_threads where id = new.thread_id;
  if v_thread.id is null then return new; end if;
  if v_thread.author_id is not null and v_thread.author_id <> coalesce(new.author_id, '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (v_thread.author_id, 'discussion_reply', 'New reply: ' || v_thread.title,
      coalesce(new.author_name, 'A classmate') || ' replied to your discussion.', 'discussion', null);
  end if;
  return new;
end;
$$;
drop trigger if exists discussion_replies_notify on public.discussion_replies;
create trigger discussion_replies_notify after insert on public.discussion_replies
  for each row execute function public._notify_lms_reply();

-- ---------------------------------------------------------------- peer review reader
-- Reviewers read the assigned classmate's work through this scoped RPC so the
-- submissions table itself stays private to each student and staff.
create or replace function public.my_peer_reviews()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pr.id,
    'assignment_id', pr.assignment_id,
    'assignment_title', a.title,
    'due_date', a.due_date,
    'peer_review_due_at', a.peer_review_due_at,
    'submission_id', pr.submission_id,
    'reviewee_id', pr.reviewee_id,
    'reviewee_name', p.full_name,
    'response_text', s.response_text,
    'attachment_path', s.attachment_path,
    'status', pr.status,
    'score', pr.score,
    'feedback', pr.feedback,
    'rubric_scores', pr.rubric_scores,
    'submitted_at', pr.submitted_at,
    'created_at', pr.created_at,
    'max_marks', coalesce(nullif(a.max_marks, 0), nullif(a.max_score, 0), 100),
    'rubric', (select to_jsonb(r) from public.assignment_rubrics r where r.assignment_id = a.id)
  ) order by pr.created_at), '[]'::jsonb)
  from public.peer_reviews pr
  join public.assignments a on a.id = pr.assignment_id
  join public.submissions s on s.id = pr.submission_id
  join public.profiles p on p.id = pr.reviewee_id
  where pr.reviewer_id = auth.uid();
$$;

-- Peer reviewers can preview the attachment of the work they were assigned.
drop policy if exists classwork_submissions_select on storage.objects;
create policy classwork_submissions_select on storage.objects for select using (
  bucket_id = 'classwork-submissions' and (
    (storage.foldername(name))[2] = auth.uid()::text
    or exists (
      select 1 from public.assignments a where a.id::text = (storage.foldername(objects.name))[1]
        and (public.is_cohort_teacher(a.cohort_id) or public.has_permission('assignments.manage'))
    )
    or exists (
      select 1 from public.assignment_groups g
      join public.assignment_group_members gm on gm.group_id = g.id
      join public.assignment_group_members me on me.group_id = g.id
      where g.assignment_id::text = (storage.foldername(objects.name))[1]
        and gm.student_id::text = (storage.foldername(objects.name))[2]
        and me.student_id = auth.uid()
    )
    or exists (
      select 1 from public.peer_reviews pr
      join public.submissions s on s.id = pr.submission_id
      where pr.reviewer_id = auth.uid()
        and s.assignment_id::text = (storage.foldername(objects.name))[1]
        and s.student_id::text = (storage.foldername(objects.name))[2]
    )
  )
);


-- ---------------------------------------------------------------- discussion guard fix
-- Replies failed with 'record "new" has no field "unit_id"' because the
-- thread-only lesson check was evaluated for discussion_replies too. The
-- thread check now runs only for discussion_threads.
create or replace function public.discussion_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare c uuid;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.author_id <> auth.uid() then raise exception 'Invalid discussion author'; end if;
    select name, role into new.author_name, new.author_role from public.profiles
      where id = auth.uid() and status = 'Active';
    if not found then raise exception 'Active account required'; end if;
    new.created_at := now();
    if tg_table_name = 'discussion_replies' then
      new.is_answer := false;
    elsif tg_table_name = 'discussion_threads' then
      if new.unit_id is not null then
        if not exists (select 1 from public.learning_units u where u.id = new.unit_id
          and (u.cohort_id = new.cohort_id or (u.cohort_id is null and u.program_id = (select program_id from public.cohorts where id = new.cohort_id)))) then
          raise exception 'Lesson does not belong to this cohort';
        end if;
      end if;
    end if;
  elsif tg_table_name = 'discussion_threads' then
    if new.id <> old.id
       or new.author_id <> old.author_id
       or new.cohort_id <> old.cohort_id
       or new.unit_id is distinct from old.unit_id
       or new.created_at <> old.created_at
       or new.author_name <> old.author_name
       or new.author_role <> old.author_role then
      raise exception 'Only the question title and details can be updated';
    end if;
  else
    if new.id <> old.id
       or new.author_id <> old.author_id
       or new.thread_id <> old.thread_id
       or new.created_at <> old.created_at
       or new.author_name <> old.author_name
       or new.author_role <> old.author_role then
      raise exception 'Only the reply text or answer flag can be updated';
    end if;
    if (to_jsonb(new) - 'is_answer') is distinct from (to_jsonb(old) - 'is_answer') then
      -- The author corrects their own text; a cohort instructor or academic
      -- administrator may also moderate it (the same people the UI lets edit).
      select cohort_id into c from public.discussion_threads where id = new.thread_id;
      if auth.uid() is null or (old.author_id <> auth.uid() and not (public.is_cohort_teacher(c) or public.has_permission('academic_plans.approve'))) then
        raise exception 'Only the author or a cohort instructor can edit this reply';
      end if;
    end if;
    if new.is_answer is distinct from old.is_answer then
      select cohort_id into c from public.discussion_threads where id = new.thread_id;
      if not public.can_read_discussion(c) or not (public.is_cohort_teacher(c) or public.has_permission('academic_plans.approve')) then
        raise exception 'Only the cohort teacher or an academic administrator can mark answers';
      end if;
    end if;
  end if;
  return new;
end; $fn$;


-- ---------------------------------------------------------------- storage: allow EPUB uploads
update storage.buckets
   set allowed_mime_types = array(
     select distinct m from unnest(coalesce(allowed_mime_types, array[]::text[]) || array['application/epub+zip']) m order by 1
   )
 where id in ('training-materials', 'classwork-submissions')
   and not ('application/epub+zip' = any(coalesce(allowed_mime_types, array[]::text[])));

commit;
