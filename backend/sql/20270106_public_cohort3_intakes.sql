-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Public intake list for the programme page and application flow.
-- Signed-out visitors cannot read the cohorts table. This function exposes
-- only the public cohort details of open intakes for published programmes.

create or replace function public.get_public_intakes()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'program_id', c.program_id,
        'teacher_id', null,
        'start_date', c.start_date,
        'end_date', c.end_date,
        'room', '',
        'learning_mode', c.learning_mode,
        'intake_name', c.intake_name,
        'intake_number', c.intake_number,
        'session_schedule', c.session_schedule,
        'registration_deadline', c.registration_deadline,
        'enrollment_status', c.enrollment_status
      )
      order by c.start_date, c.name
    ),
    '[]'::jsonb
  )
  from public.cohorts c
  join public.programs p on p.id = c.program_id
  where c.enrollment_status = 'open'
    and coalesce(p.published, true) = true;
$$;

revoke all on function public.get_public_intakes() from public;
grant execute on function public.get_public_intakes() to anon, authenticated, service_role;
