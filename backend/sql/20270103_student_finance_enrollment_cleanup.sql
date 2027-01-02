-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- 1. Student fees and financial areas read one database summary:
--    real document counts plus programme fees for courses the student is enrolled in.
-- 2. Cancelled or rejected training plans and course enrollments are removed together
--    with all their history (approval events, notifications and queued notification emails).

begin;

-- ---------------------------------------------------------------------------
-- Enrolled programme list (active course access for a student)
-- ---------------------------------------------------------------------------
create or replace function public._student_active_program_ids(p_student uuid)
returns uuid[]
language sql stable security definer set search_path to 'public'
as $$
  select coalesce(array_agg(distinct pid order by pid), '{}'::uuid[])
  from (
    select unnest(coalesce(p.program_ids, '{}'::uuid[])) as pid
      from public.profiles p where p.id = p_student
    union all
    select tp.program_id from public.training_plans tp
      where tp.student_id = p_student and tp.status = 'approved'
    union all
    select c.program_id from public.cohort_students cs
      join public.cohorts c on c.id = cs.cohort_id
      where cs.student_id = p_student and coalesce(cs.active, true)
    union all
    select sp.program_id from public.self_paced_participations sp
      where sp.user_id = p_student and sp.status in ('active', 'completed')
    union all
    select c.program_id from public.course_enrollments ce
      join public.cohorts c on c.id = ce.cohort_id
      where ce.student_id = p_student and ce.status in ('approved', 'active', 'completed')
  ) x
  where pid is not null;
$$;

revoke all on function public._student_active_program_ids(uuid) from public, anon, authenticated;
grant execute on function public._student_active_program_ids(uuid) to service_role;

-- Drop a course from the saved student programme list when no active access remains.
create or replace function public._student_release_program(
  p_student uuid,
  p_program uuid,
  p_cohort uuid default null
) returns void
language plpgsql security definer set search_path to 'public'
as $$
begin
  if p_program is not null and not exists (
    select 1 from public.training_plans tp
    where tp.student_id = p_student and tp.program_id = p_program
      and tp.status in ('approved', 'submitted')
  ) and not exists (
    select 1 from public.self_paced_participations sp
    where sp.user_id = p_student and sp.program_id = p_program
      and sp.status in ('active', 'completed', 'pending_approval')
  ) and not exists (
    select 1 from public.cohort_students cs
    join public.cohorts c on c.id = cs.cohort_id
    where cs.student_id = p_student and coalesce(cs.active, true)
      and c.program_id = p_program
  ) and not exists (
    select 1 from public.course_enrollments ce
    join public.cohorts c on c.id = ce.cohort_id
    where ce.student_id = p_student and c.program_id = p_program
      and ce.status in ('approved', 'active', 'completed')
  ) then
    update public.profiles
    set program_ids = array_remove(coalesce(program_ids, '{}'::uuid[]), p_program)
    where id = p_student;
  end if;

  if p_cohort is not null then
    update public.profiles
    set cohort_ids = array_remove(coalesce(cohort_ids, '{}'::uuid[]), p_cohort)
    where id = p_student
      and not exists (
        select 1 from public.cohort_students cs
        where cs.student_id = p_student and cs.cohort_id = p_cohort
          and coalesce(cs.active, true)
      );
  end if;
end;
$$;

revoke all on function public._student_release_program(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._student_release_program(uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Student finance summary (real database counts + enrolled course fees)
-- ---------------------------------------------------------------------------
create or replace function public.get_my_finance_summary()
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_prog jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_paid numeric := 0;
  v_invoices integer := 0;
  v_open integer := 0;
  v_receipts integer := 0;
  v_tx integer := 0;
  v_ids uuid[];
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  v_ids := public._student_active_program_ids(v_uid);

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', pr.id,
      'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
      'fee', round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2)
    ) order by pr.title, pr.name), '[]'::jsonb),
    coalesce(sum(round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2)), 0)
  into v_prog, v_total
  from public.programs pr
  where pr.id = any(v_ids);

  select coalesce(sum(amount), 0), count(*)::int
  into v_paid, v_tx
  from public.fee_transactions
  where student_id = v_uid;

  select count(*)::int into v_receipts
  from public.finance_receipts
  where student_id = v_uid;

  select count(*)::int into v_invoices
  from public.finance_invoices
  where student_id = v_uid;

  select count(*)::int into v_open
  from public.finance_invoices i
  cross join lateral public._finance_invoice_allocations(i.student_id, i.currency) a
  where i.student_id = v_uid
    and i.cancelled_at is null
    and a.invoice_id = i.id
    and a.status <> 'PAID';

  return jsonb_build_object(
    'studentId', v_uid,
    'programmeCount', jsonb_array_length(v_prog),
    'programmes', v_prog,
    'totalFees', round(v_total, 2),
    'totalPaid', round(v_paid, 2),
    'balance', round(greatest(v_total - v_paid, 0), 2),
    'invoicesCount', v_invoices,
    'openInvoices', v_open,
    'receiptsCount', v_receipts,
    'transactionsCount', v_tx,
    'status', case
      when v_total <= 0 then 'NO FEES'
      when v_paid >= v_total then 'PAID IN FULL'
      when v_paid > 0 then 'PART PAYMENT'
      else 'UNPAID'
    end
  );
end;
$$;

revoke all on function public.get_my_finance_summary() from public, anon;
grant execute on function public.get_my_finance_summary() to authenticated, service_role;

-- Bill only the courses the student is enrolled in.
create or replace function public._finance_student_snapshot(p_student_id uuid)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_p public.profiles%rowtype;
  v_ids uuid[];
  v_prog jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_names text := '';
  v_email text;
begin
  select * into v_p from public.profiles where id = p_student_id;
  if not found then return '{}'::jsonb; end if;

  v_ids := public._student_active_program_ids(p_student_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pr.id,
        'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
        'fee', round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2)
      ) order by pr.title, pr.name
    ),
    '[]'::jsonb
  ) into v_prog
  from public.programs pr
  where pr.id = any(v_ids);

  select coalesce(sum((x ->> 'fee')::numeric), 0) into v_total
  from jsonb_array_elements(v_prog) x;
  select coalesce(string_agg(x ->> 'title', ', '), '') into v_names
  from jsonb_array_elements(v_prog) x;
  select u.email into v_email from auth.users u where u.id = p_student_id;

  return jsonb_build_object(
    'name', coalesce(nullif(btrim(coalesce(v_p.full_name, v_p.name, '')), ''), 'Student'),
    'student_id', coalesce(v_p.account_number::text, left(v_p.id::text, 8)),
    'email', coalesce(v_email, ''),
    'programme', v_names,
    'programmes', v_prog,
    'total_fees', round(v_total, 2)
  );
end;
$$;

revoke all on function public._finance_student_snapshot(uuid) from public, anon, authenticated;
grant execute on function public._finance_student_snapshot(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Purge cancelled / rejected training plans and their whole history
-- ---------------------------------------------------------------------------
create or replace function public._purge_dead_training_plan()
returns trigger
language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.status not in ('cancelled', 'rejected') then return null; end if;

  delete from public.email_outbox e
  where e.dedupe_key in (
    select 'notification:' || n.id::text
    from public.notifications n
    where n.entity_type = 'training_plan' and n.entity_id = new.id
  );
  delete from public.approval_events
  where entity_type = 'training_plan' and entity_id = new.id;
  delete from public.notifications
  where entity_type = 'training_plan' and entity_id = new.id;

  update public.cohort_students cs
  set active = false
  from public.cohorts c
  where c.id = cs.cohort_id
    and cs.student_id = new.student_id
    and c.program_id = new.program_id
    and c.learning_mode = new.learning_mode
    and (new.cohort_id is null or c.id = new.cohort_id)
    and not exists (
      select 1 from public.training_plans tp
      where tp.student_id = new.student_id and tp.program_id = new.program_id
        and tp.status = 'approved' and tp.id <> new.id
    );

  if new.learning_mode = 'self_paced' and not exists (
    select 1 from public.training_plans tp
    where tp.student_id = new.student_id and tp.program_id = new.program_id
      and tp.status = 'approved' and tp.id <> new.id
  ) then
    update public.self_paced_participations
    set status = 'withdrawn'
    where user_id = new.student_id and program_id = new.program_id
      and status in ('active', 'pending_approval');
  end if;

  delete from public.training_plans where id = new.id;
  perform public._student_release_program(new.student_id, new.program_id, new.cohort_id);
  return null;
end;
$$;

drop trigger if exists training_plans_zzz_purge_dead on public.training_plans;
create trigger training_plans_zzz_purge_dead
after update of status on public.training_plans
for each row execute function public._purge_dead_training_plan();

-- ---------------------------------------------------------------------------
-- Purge cancelled / rejected course enrollments and their whole history
-- ---------------------------------------------------------------------------
create or replace function public._purge_dead_course_enrollment()
returns trigger
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_program uuid;
begin
  if new.status not in ('cancelled', 'rejected') then return null; end if;

  delete from public.email_outbox e
  where e.dedupe_key in (
    select 'notification:' || n.id::text
    from public.notifications n
    where n.entity_type = 'enrollment' and n.entity_id = new.id
  );
  delete from public.approval_events
  where entity_type = 'enrollment' and entity_id = new.id;
  delete from public.notifications
  where entity_type = 'enrollment' and entity_id = new.id;

  select c.program_id into v_program from public.cohorts c where c.id = new.cohort_id;

  update public.cohort_students cs
  set active = false
  where cs.cohort_id = new.cohort_id
    and cs.student_id = new.student_id
    and not exists (
      select 1 from public.course_enrollments ce
      where ce.cohort_id = new.cohort_id and ce.student_id = new.student_id
        and ce.id <> new.id and ce.status in ('approved', 'active', 'completed')
    )
    and not exists (
      select 1 from public.training_plans tp
      where tp.student_id = new.student_id and tp.cohort_id = new.cohort_id
        and tp.status = 'approved'
    );

  delete from public.course_enrollments where id = new.id;
  if v_program is not null then
    perform public._student_release_program(new.student_id, v_program, new.cohort_id);
  end if;
  return null;
end;
$$;

drop trigger if exists course_enrollments_zzz_purge_dead on public.course_enrollments;
create trigger course_enrollments_zzz_purge_dead
after update of status on public.course_enrollments
for each row execute function public._purge_dead_course_enrollment();

-- Do not create new history notifications for a plan or enrollment that was just removed.
create or replace function public._skip_orphan_academic_notification()
returns trigger
language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.entity_type = 'training_plan' and new.entity_id is not null
     and not exists (select 1 from public.training_plans where id = new.entity_id) then
    return null;
  end if;
  if new.entity_type = 'enrollment' and new.entity_id is not null
     and not exists (select 1 from public.course_enrollments where id = new.entity_id) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists notifications_skip_orphan_academic on public.notifications;
create trigger notifications_skip_orphan_academic
before insert on public.notifications
for each row execute function public._skip_orphan_academic_notification();

-- ---------------------------------------------------------------------------
-- Backfill: remove existing cancelled / rejected history
-- ---------------------------------------------------------------------------
update public.training_plans
set status = status
where status in ('cancelled', 'rejected');

update public.course_enrollments
set status = status
where status in ('cancelled', 'rejected');

-- Remove orphan history of plans and enrollments that were already deleted.
delete from public.email_outbox e
where (e.payload ->> 'entity_type' = 'training_plan'
       and not exists (select 1 from public.training_plans tp where tp.id::text = e.payload ->> 'entity_id'))
   or (e.payload ->> 'entity_type' = 'enrollment'
       and not exists (select 1 from public.course_enrollments ce where ce.id::text = e.payload ->> 'entity_id'));

delete from public.approval_events e
where (e.entity_type = 'training_plan'
       and not exists (select 1 from public.training_plans tp where tp.id = e.entity_id))
   or (e.entity_type = 'enrollment'
       and not exists (select 1 from public.course_enrollments ce where ce.id = e.entity_id));

delete from public.notifications n
where (n.entity_type = 'training_plan'
       and not exists (select 1 from public.training_plans tp where tp.id = n.entity_id))
   or (n.entity_type = 'enrollment'
       and not exists (select 1 from public.course_enrollments ce where ce.id = n.entity_id));

commit;
