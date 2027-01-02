-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Cohort-3 for every cohort-based programme.
--
-- 1. One Cohort-3 cohort per programme that has online, blended or on-site
--    delivery. The cohort opens on the published school opening date and stays
--    open for applications. Instructor and facilitator assignment stays manual.
-- 2. Approval of a cohort-based training plan enrolls the student in the
--    open Cohort-3 of the programme, instead of an auto-created mode cohort.
--    Self-paced plans keep their self-paced student list.

-- 1. Create or update Cohort-3 for every cohort-based programme --------------
do $$
declare
  v_start date;
  v_end date;
  v_days integer;
  v_cohort uuid;
  v_code text;
  r record;
begin
  select start_date::date into v_start
  from public.academic_calendar_events
  where kind = 'opening'
  order by start_date
  limit 1;
  v_start := coalesce(v_start, date '2027-01-15');

  for r in
    select p.id, p.title, p.duration_weeks, p.duration_days,
           array(
             select m from unnest(coalesce(p.delivery_modes, '{}'::text[])) m
             where m in ('online', 'blended', 'onsite')
           ) as cohort_modes
    from public.programs p
    order by p.title
  loop
    continue when coalesce(array_length(r.cohort_modes, 1), 0) = 0;

    v_days := case
      when r.duration_days is not null and r.duration_days > 0 then r.duration_days
      when r.duration_weeks is not null and r.duration_weeks > 0 then r.duration_weeks * 7
      else 7
    end;
    v_end := v_start + (v_days - 1);

    -- Prefer an existing Cohort-3 cohort for this programme.
    select id into v_cohort
    from public.cohorts
    where program_id = r.id
      and (coalesce(intake_name, '') ilike 'Cohort-3%' or name ilike '%Cohort-3%')
    order by created_at
    limit 1;

    -- Otherwise reuse an existing cohort-based cohort for this programme.
    if v_cohort is null then
      select id into v_cohort
      from public.cohorts
      where program_id = r.id
        and learning_mode in ('online', 'blended', 'onsite')
      order by created_at
      limit 1;
    end if;

    if v_cohort is null then
      v_code := 'COH3-' || upper(substr(replace(r.id::text, '-', ''), 1, 8));
      if exists (select 1 from public.cohorts where code = v_code) then
        v_code := v_code || '-' || floor(random() * 9000 + 1000)::text;
      end if;
      insert into public.cohorts (
        program_id, name, code, start_date, end_date, enrollment_status,
        room, learning_mode, intake_name, intake_number
      )
      values (
        r.id, r.title || ' — Cohort-3', v_code, v_start, v_end, 'open',
        'Cohort-3 Student List', null, 'Cohort-3', '2027-01'
      )
      returning id into v_cohort;
    else
      update public.cohorts
      set name = r.title || ' — Cohort-3',
          start_date = v_start,
          end_date = v_end,
          enrollment_status = 'open',
          learning_mode = null,
          intake_name = 'Cohort-3',
          intake_number = coalesce(nullif(intake_number, ''), '2027-01'),
          room = coalesce(nullif(room, ''), 'Cohort-3 Student List'),
          updated_at = now()
      where id = v_cohort;
    end if;
  end loop;
end;
$$;

-- 2. Target cohort for an approved training plan -----------------------------
-- Cohort-based modes use the programme's open general cohort (Cohort-3).
-- Self-paced learning keeps its own self-paced student list.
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
  if p_mode <> 'self_paced' then
    select id into v_id
    from public.cohorts
    where program_id = p_program_id
      and learning_mode is null
      and enrollment_status = 'open'
      and end_date >= current_date
    order by start_date, created_at
    limit 1;
    if v_id is not null then return v_id; end if;
  end if;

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

  -- target cohort first, so a mode revision can release the old cohort safely
  if v_plan.learning_mode = 'self_paced' then
    v_cohort := public._ensure_mode_cohort(v_plan.program_id, 'self_paced', v_plan.proposed_start_date);
  else
    v_cohort := public._ensure_mode_cohort(v_plan.program_id, v_plan.learning_mode, v_plan.proposed_start_date);
  end if;

  if p_previous_plan_id is not null then
    select * into v_prev from public.training_plans where id = p_previous_plan_id;
    if v_prev.id is not null then
      if v_prev.learning_mode = 'self_paced' and v_plan.learning_mode <> 'self_paced' then
        update public.self_paced_participations
          set status = 'withdrawn'
        where user_id = v_plan.student_id and program_id = v_plan.program_id;
      end if;
      if v_prev.cohort_id is not null and v_prev.cohort_id is distinct from v_cohort then
        update public.cohort_students
          set active = false
        where cohort_id = v_prev.cohort_id and student_id = v_plan.student_id;
      end if;
    end if;
  end if;

  if v_plan.learning_mode = 'self_paced' then
    insert into public.self_paced_participations (user_id, program_id, cohort_id, status, requires_approval, approved_by, approved_at, selected_at)
    values (v_plan.student_id, v_plan.program_id, v_cohort, 'active', false, auth.uid(), now(), now())
    on conflict (user_id, program_id) do update
      set status = 'active', requires_approval = false, approved_by = excluded.approved_by,
          approved_at = excluded.approved_at, cohort_id = excluded.cohort_id;
    insert into public.cohort_students (cohort_id, student_id, enrolled_at, enrollment_source, active)
    values (v_cohort, v_plan.student_id, now(), 'training_plan', true)
    on conflict (cohort_id, student_id) do update
      set active = true, enrolled_at = excluded.enrolled_at, enrollment_source = 'training_plan', completed_at = null;
  else
    insert into public.cohort_students (cohort_id, student_id, enrolled_at, enrollment_source, active)
    values (v_cohort, v_plan.student_id, now(), 'training_plan', true)
    on conflict (cohort_id, student_id) do update
      set active = true, enrolled_at = excluded.enrolled_at, enrollment_source = 'training_plan', completed_at = null;
  end if;

  update public.training_plans set cohort_id = v_cohort, enrolled_at = now() where id = v_plan.id;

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
