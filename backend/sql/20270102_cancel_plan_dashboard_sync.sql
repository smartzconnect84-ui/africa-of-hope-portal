-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Cancelled training plans must disappear from the student dashboard at once.
-- Remove the course from profiles.program_ids when the student has no other
-- active plan, self-paced participation, cohort or course enrollment for it.
-- Also clear the cancelled cohort from the saved profile cohort list.

begin;

create or replace function public.cancel_training_plan(
  p_plan_id uuid,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_plan public.training_plans%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_program_title text;
  v_cancelled_revisions integer := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('academic_plans.approve') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select * into v_plan from public.training_plans where id = p_plan_id for update;
  if v_plan.id is null then raise exception 'training_plan_not_found' using errcode = 'P0002'; end if;
  if v_plan.status <> 'approved' then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('plan_not_approved'));
  end if;

  select coalesce(title, 'your course') into v_program_title from public.programs where id = v_plan.program_id;

  -- Cancel any pending schedule-change request for this approved plan too.
  update public.training_plans
  set status = 'cancelled',
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      revision_note = coalesce(nullif(v_note, ''), 'Approved plan cancelled by administrator.')
  where supersedes_plan_id = v_plan.id
    and status = 'submitted';
  get diagnostics v_cancelled_revisions = row_count;

  update public.training_plans
  set status = 'cancelled',
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      revision_note = coalesce(nullif(v_note, ''), 'Cancelled by administrator.')
  where id = v_plan.id
  returning * into v_plan;

  -- Remove the student from the active cohort / mode student list.
  update public.cohort_students cs
  set active = false
  from public.cohorts c
  where c.id = cs.cohort_id
    and cs.student_id = v_plan.student_id
    and c.program_id = v_plan.program_id
    and c.learning_mode = v_plan.learning_mode
    and (v_plan.cohort_id is null or c.id = v_plan.cohort_id);

  -- Self-paced access ends with the cancelled approved plan.
  if v_plan.learning_mode = 'self_paced' then
    update public.self_paced_participations
    set status = 'withdrawn'
    where user_id = v_plan.student_id
      and program_id = v_plan.program_id;
  end if;

  -- Drop the course from the student's active programme list when no other
  -- active access remains. This removes it from the student dashboard.
  if not exists (
    select 1 from public.training_plans tp
    where tp.student_id = v_plan.student_id
      and tp.program_id = v_plan.program_id
      and tp.status in ('approved', 'submitted')
  )
  and not exists (
    select 1 from public.self_paced_participations sp
    where sp.user_id = v_plan.student_id
      and sp.program_id = v_plan.program_id
      and sp.status in ('active', 'completed', 'pending_approval')
  )
  and not exists (
    select 1 from public.cohort_students cs
    join public.cohorts c on c.id = cs.cohort_id
    where cs.student_id = v_plan.student_id
      and cs.active = true
      and c.program_id = v_plan.program_id
  )
  and not exists (
    select 1 from public.course_enrollments ce
    join public.cohorts c on c.id = ce.cohort_id
    where ce.student_id = v_plan.student_id
      and c.program_id = v_plan.program_id
      and ce.status in ('approved', 'active', 'completed')
  ) then
    update public.profiles
    set program_ids = array_remove(coalesce(program_ids, '{}'::uuid[]), v_plan.program_id)
    where id = v_plan.student_id;
  end if;

  if v_plan.cohort_id is not null then
    update public.profiles
    set cohort_ids = array_remove(coalesce(cohort_ids, '{}'::uuid[]), v_plan.cohort_id)
    where id = v_plan.student_id;
  end if;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
  values (
    v_plan.student_id,
    'training_plan_cancelled',
    'Training plan cancelled',
    format('Your approved %s plan for %s was cancelled by an administrator.%s You can now submit a new training plan for this course.',
      public._tp_mode_label(v_plan.learning_mode),
      v_program_title,
      case when v_plan.revision_note = '' then '' else ' Reason: ' || v_plan.revision_note end),
    'training_plan',
    v_plan.id,
    '/'
  );

  return jsonb_build_object(
    'ok', true,
    'plan', to_jsonb(v_plan),
    'cancelled_revisions', v_cancelled_revisions
  );
end;
$$;

grant execute on function public.cancel_training_plan(uuid, text) to authenticated;

-- One-time cleanup and backfill for plans cancelled before this fix.
with cancelled_program as (
  select distinct student_id, program_id
  from public.training_plans
  where status = 'cancelled'
)
update public.profiles p
set program_ids = array_remove(coalesce(p.program_ids, '{}'::uuid[]), x.program_id)
from cancelled_program x
where p.id = x.student_id
  and x.program_id = any(coalesce(p.program_ids, '{}'::uuid[]))
  and not exists (
    select 1 from public.training_plans tp
    where tp.student_id = p.id and tp.program_id = x.program_id
      and tp.status in ('approved', 'submitted')
  )
  and not exists (
    select 1 from public.self_paced_participations sp
    where sp.user_id = p.id and sp.program_id = x.program_id
      and sp.status in ('active', 'completed', 'pending_approval')
  )
  and not exists (
    select 1 from public.cohort_students cs
    join public.cohorts c on c.id = cs.cohort_id
    where cs.student_id = p.id and cs.active = true and c.program_id = x.program_id
  )
  and not exists (
    select 1 from public.course_enrollments ce
    join public.cohorts c on c.id = ce.cohort_id
    where ce.student_id = p.id and c.program_id = x.program_id
      and ce.status in ('approved', 'active', 'completed')
  );

with cancelled_cohort as (
  select distinct student_id, cohort_id
  from public.training_plans
  where status = 'cancelled' and cohort_id is not null
)
update public.profiles p
set cohort_ids = array_remove(coalesce(p.cohort_ids, '{}'::uuid[]), x.cohort_id)
from cancelled_cohort x
where p.id = x.student_id
  and x.cohort_id = any(coalesce(p.cohort_ids, '{}'::uuid[]))
  and not exists (
    select 1 from public.cohort_students cs
    where cs.student_id = p.id and cs.cohort_id = x.cohort_id and cs.active = true
  );

commit;
