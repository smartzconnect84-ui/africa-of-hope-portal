-- Link approved Self-Paced plans to a Self-Paced cohort so self-paced students
-- appear in a cohort student list and the Self-Paced Learning badge comes from real data.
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
