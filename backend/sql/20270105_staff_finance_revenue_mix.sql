-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Add the Revenue mix series to the staff finance summary.
-- The series comes from the live fee_transactions table, so the Dashboard
-- Revenue mix chart and the Finance Ledger read the same database rows.

create or replace function public.get_staff_finance_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_collected numeric := 0;
  v_tx integer := 0;
  v_cycle numeric := 0;
  v_invoices integer := 0;
  v_receipts integer := 0;
  v_failed integer := 0;
  v_expected numeric := 0;
  v_fully integer := 0;
  v_partial integer := 0;
  v_unpaid integer := 0;
  v_revenue jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not (public.has_permission('fees.view') or public.has_permission('fees.manage')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(round(amount, 2)), 0),
    count(*)::int,
    coalesce(sum(round(amount, 2)) filter (
      where transaction_date >= date_trunc('year', current_date)::date
    ), 0)
  into v_collected, v_tx, v_cycle
  from public.fee_transactions;

  select count(*)::int into v_invoices from public.finance_invoices;
  select count(*)::int into v_receipts from public.finance_receipts;

  select count(*)::int into v_failed
  from public.email_outbox
  where template in ('finance_invoice', 'finance_receipt')
    and status in ('failed', 'skipped');

  with student_due as (
    select
      p.id,
      coalesce((
        select sum(round(coalesce(pr.registration_fee, pr.tuition, 0)::numeric, 2))
        from public.programs pr
        where pr.id = any(public._student_active_program_ids(p.id))
      ), 0) as due
    from public.profiles p
    where p.role = 'Student'
  ), student_paid as (
    select
      sd.id,
      sd.due,
      coalesce((
        select sum(ft.amount)
        from public.fee_transactions ft
        where ft.student_id = sd.id
      ), 0) as paid
    from student_due sd
  )
  select
    coalesce(sum(due), 0),
    count(*) filter (where paid >= due)::int,
    count(*) filter (where paid > 0 and paid < due)::int,
    count(*) filter (where paid <= 0)::int
  into v_expected, v_fully, v_partial, v_unpaid
  from student_paid
  where due > 0;

  with categories as (
    select
      ft.category as name,
      round(sum(round(ft.amount, 2)), 2) as value,
      case ft.category
        when 'Registration' then 1
        when 'Tuition' then 2
        when 'Exam' then 3
        when 'Certificate' then 4
        else 9
      end as rank
    from public.fee_transactions ft
    group by ft.category
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('name', name, 'value', value) order by rank, name),
    '[]'::jsonb
  )
  into v_revenue
  from categories
  where value > 0;

  return jsonb_build_object(
    'totalCollected', round(v_collected, 2),
    'totalExpected', round(v_expected, 2),
    'totalOutstanding', round(greatest(v_expected - v_collected, 0), 2),
    'transactionsCount', v_tx,
    'thisCycle', round(v_cycle, 2),
    'invoicesCount', v_invoices,
    'receiptsCount', v_receipts,
    'failedEmails', v_failed,
    'fullyPaid', v_fully,
    'partiallyPaid', v_partial,
    'unpaid', v_unpaid,
    'revenueMix', v_revenue
  );
end;
$$;

revoke all on function public.get_staff_finance_summary() from public, anon;
grant execute on function public.get_staff_finance_summary() to authenticated, service_role;
