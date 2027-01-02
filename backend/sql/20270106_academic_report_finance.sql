-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Live finance figures for the Academic Report.
-- Expected fees use the same active-programme resolver as the student and
-- staff finance summaries. Collected payments are the live fee_transactions
-- rows used by the Finance Ledger. Programme rows split each student's paid
-- amount across their active programmes in proportion to the programme fee,
-- so the rows add up to the collected total.

create or replace function public.get_academic_report_finance()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_total_expected numeric := 0;
  v_total_collected numeric := 0;
  v_tx integer := 0;
  v_cycle numeric := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not (
    public.has_permission('fees.view')
    or public.has_permission('fees.manage')
    or public.has_permission('reports.manage')
    or public.has_permission('academic_plans.manage')
    or public.has_permission('programs.manage')
    or public.has_permission('cohorts.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = v_uid
        and p.status = 'Active'
        and p.role in ('Super Admin', 'School Admin', 'Director of Education', 'Registrar', 'Finance Officer', 'Research Officer')
    )
  ) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(round(ft.amount, 2)), 0),
    count(*)::int,
    coalesce(sum(round(ft.amount, 2)) filter (
      where ft.transaction_date >= date_trunc('year', current_date)::date
    ), 0)
  into v_total_collected, v_tx, v_cycle
  from public.fee_transactions ft;

  select coalesce(sum(round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2)), 0)
  into v_total_expected
  from public.profiles p
  cross join lateral unnest(public._student_active_program_ids(p.id)) pid
  join public.programs pr on pr.id = pid
  where p.role = 'Student';

  with active_student_programs as (
    select distinct
      p.id as student_id,
      pr.id as program_id,
      round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2) as fee
    from public.profiles p
    cross join lateral unnest(public._student_active_program_ids(p.id)) pid
    join public.programs pr on pr.id = pid
    where p.role = 'Student'
  ), student_fees as (
    select student_id, sum(fee) as due
    from active_student_programs
    group by student_id
  ), student_paid as (
    select
      sf.student_id,
      sf.due,
      coalesce((
        select sum(ft.amount)
        from public.fee_transactions ft
        where ft.student_id = sf.student_id
      ), 0) as paid
    from student_fees sf
  ), program_rows as (
    select
      asp.program_id,
      count(distinct asp.student_id)::int as students,
      sum(asp.fee) as expected,
      sum(
        case
          when sp.due > 0 then least(sp.paid, sp.due) * asp.fee / sp.due
          else 0
        end
      ) as collected
    from active_student_programs asp
    join student_paid sp on sp.student_id = asp.student_id
    group by asp.program_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'programId', pr.id,
        'title', pr.title,
        'registrationFee', round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2),
        'students', r.students,
        'expected', round(r.expected, 2),
        'collected', round(r.collected, 2),
        'outstanding', round(greatest(r.expected - r.collected, 0), 2)
      )
      order by pr.title
    ),
    '[]'::jsonb
  )
  into v_rows
  from program_rows r
  join public.programs pr on pr.id = r.program_id
  where r.expected > 0 or r.collected > 0;

  return jsonb_build_object(
    'totalExpected', round(v_total_expected, 2),
    'totalCollected', round(v_total_collected, 2),
    'totalOutstanding', round(greatest(v_total_expected - v_total_collected, 0), 2),
    'transactionsCount', v_tx,
    'thisCycle', round(v_cycle, 2),
    'programmes', v_rows
  );
end;
$$;

revoke all on function public.get_academic_report_finance() from public, anon;
grant execute on function public.get_academic_report_finance() to authenticated, service_role;
