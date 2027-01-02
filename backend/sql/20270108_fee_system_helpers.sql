-- AFRICA OF HOPE — Student Fees system: helpers, calculations, invoices, receipts.
-- Apply after 20270107_fee_system_schema.sql.

begin;

drop function if exists public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, uuid);
drop function if exists public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, numeric, uuid);

-- ── School identity includes the official motto ────────────────────────────
create or replace function public._finance_school_info()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'institutionName', 'AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES',
        'parentName', 'AFRICA OF HOPE, INC.',
        'motto', 'We are here to Heal, Educate and Empower.',
        'address', coalesce(nullif(btrim(s.address), ''), 'Boystown Junction, Lower Margibi County, Liberia'),
        'email', coalesce(nullif(btrim(s.contact_email), ''), 'info@africaofhopelr.org'),
        'phone', coalesce(nullif(btrim(s.contact_phone), ''), '+231 77 667 9963'),
        'website', 'www.africaofhopelr.org'
      )
      from public.system_settings s
      order by s.updated_at desc
      limit 1
    ),
    jsonb_build_object(
      'institutionName', 'AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES',
      'parentName', 'AFRICA OF HOPE, INC.',
      'motto', 'We are here to Heal, Educate and Empower.',
      'address', 'Boystown Junction, Lower Margibi County, Liberia',
      'email', 'info@africaofhopelr.org',
      'phone', '+231 77 667 9963',
      'website', 'www.africaofhopelr.org'
    )
  );
$$;

-- ── Obligation number ───────────────────────────────────────────────────────
create or replace function public._fee_next_obligation_number()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_seq bigint;
begin
  v_seq := nextval('public.fee_obligation_seq');
  return 'AOH-FEE-' || to_char(now(), 'YYYY') || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

-- ── One obligation's live balance (category-independent) ───────────────────
create or replace function public._fee_obligation_state(p_obligation_id uuid)
returns table(
  expected_base numeric,
  adjustments numeric,
  total_expected numeric,
  first_target numeric,
  second_target numeric,
  first_paid numeric,
  second_paid numeric,
  total_paid numeric,
  balance numeric,
  status text
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with o as (
    select * from public.fee_obligations where id = p_obligation_id
  ),
  adj as (
    select coalesce(sum(amount_delta), 0)::numeric as adjusted
    from public.fee_adjustments where obligation_id = p_obligation_id
  ),
  pays as (
    select
      coalesce(sum(credit_amount) filter (where payment_stage = '1st Payment'), 0)::numeric as first_paid,
      coalesce(sum(credit_amount) filter (where payment_stage = '2nd Payment'), 0)::numeric as second_paid,
      coalesce(sum(credit_amount), 0)::numeric as total_paid
    from public.fee_transactions where obligation_id = p_obligation_id
  ),
  calc as (
    select
      o.*,
      adj.adjusted,
      round(greatest(o.expected_amount + adj.adjusted, 0), 2) as total_expected,
      pays.first_paid,
      pays.second_paid,
      pays.total_paid
    from o cross join adj cross join pays
  )
  select
    round(c.expected_amount, 2),
    round(c.adjusted, 2),
    c.total_expected,
    round(c.total_expected * c.first_percent / 100, 2),
    c.total_expected - round(c.total_expected * c.first_percent / 100, 2),
    round(c.first_paid, 2),
    round(c.second_paid, 2),
    round(c.total_paid, 2),
    round(greatest(c.total_expected - c.total_paid, 0), 2),
    case
      when c.status = 'cancelled' then 'Cancelled'
      when c.total_expected <= 0 or c.total_paid >= c.total_expected - 0.005 then 'Fully Paid'
      when c.total_paid > 0 then 'Partially Paid'
      else 'Unpaid'
    end
  from calc c;
$$;

-- ── JSON view of one obligation ─────────────────────────────────────────────
create or replace function public._fee_obligation_json(p_obligation_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', o.id,
    'obligationNumber', o.obligation_number,
    'studentId', o.student_id,
    'categoryId', o.category_id,
    'categoryCode', c.code,
    'categoryName', o.category_name,
    'isOptional', o.is_optional,
    'programIds', to_jsonb(o.program_ids),
    'programmeNames', o.programme_names,
    'programmeDetails', o.programme_details,
    'cohortId', o.cohort_id,
    'cohortName', coalesce((select ch.name from public.cohorts ch where ch.id = o.cohort_id), ''),
    'activity', o.activity,
    'expectedAmount', round(o.expected_amount, 2),
    'adjustmentsTotal', s.adjustments,
    'totalExpected', s.total_expected,
    'currency', o.currency,
    'exchangeRate', o.exchange_rate,
    'stages', o.stages,
    'firstPercent', o.first_percent,
    'secondPercent', o.second_percent,
    'firstAmount', s.first_target,
    'secondAmount', s.second_target,
    'firstPaid', s.first_paid,
    'secondPaid', s.second_paid,
    'totalPaid', s.total_paid,
    'balance', s.balance,
    'status', s.status,
    'firstDueDate', o.first_due_date,
    'secondAvailableOn', o.second_available_on,
    'deadline', o.deadline,
    'allowFullPayment', o.allow_full_payment,
    'allowedChannelIds', to_jsonb(o.allowed_channel_ids),
    'notes', o.notes,
    'createdAt', o.created_at,
    'updatedAt', o.updated_at,
    'invoiceId', inv.id,
    'invoiceNumber', inv.invoice_number,
    'adjustments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'amountDelta', a.amount_delta,
        'reason', a.reason,
        'adjustedByName', a.adjusted_by_name,
        'createdAt', a.created_at
      ) order by a.created_at desc)
      from public.fee_adjustments a where a.obligation_id = o.id
    ), '[]'::jsonb)
  )
  from public.fee_obligations o
  join public.fee_categories c on c.id = o.category_id
  cross join lateral public._fee_obligation_state(o.id) s
  left join lateral (
    select i.id, i.invoice_number
    from public.finance_invoices i
    where i.cancelled_at is null and i.obligation_ids @> array[o.id]
    order by i.created_at desc
    limit 1
  ) inv on true
  where o.id = p_obligation_id;
$$;

-- ── Student summary (USD equivalent of obligations + verified USD ledger) ───
create or replace function public._fee_student_summary_json(p_student uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_ids uuid[] := public._student_active_program_ids(p_student);
  v_prog jsonb := '[]'::jsonb;
  v_prog_count integer := 0;
  v_expected numeric := 0;
  v_balance numeric := 0;
  v_ob_count integer := 0;
  v_paid numeric := 0;
  v_first numeric := 0;
  v_second numeric := 0;
  v_tx integer := 0;
  v_invoices integer := 0;
  v_open integer := 0;
  v_receipts integer := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', pr.id,
      'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
      'fee', round(coalesce(pr.registration_fee, 0)::numeric, 2)
    ) order by pr.title, pr.name), '[]'::jsonb), count(*)::int
  into v_prog, v_prog_count
  from public.programs pr
  where pr.id = any(v_ids);

  select
    coalesce(sum(s.total_expected / o.exchange_rate), 0),
    coalesce(sum(s.balance / o.exchange_rate), 0),
    count(*)::int
  into v_expected, v_balance, v_ob_count
  from public.fee_obligations o
  cross join lateral public._fee_obligation_state(o.id) s
  where o.student_id = p_student and o.status = 'active';

  select
    coalesce(sum(amount), 0),
    coalesce(sum(amount) filter (where payment_stage = '1st Payment'), 0),
    coalesce(sum(amount) filter (where payment_stage = '2nd Payment'), 0),
    count(*)::int
  into v_paid, v_first, v_second, v_tx
  from public.fee_transactions
  where student_id = p_student;

  select count(*)::int into v_receipts from public.finance_receipts where student_id = p_student;
  select count(*)::int into v_invoices from public.finance_invoices where student_id = p_student;
  select count(*)::int into v_open
  from public.finance_invoices i
  cross join lateral public._finance_invoice_allocations(i.student_id, i.currency) a
  where i.student_id = p_student and i.cancelled_at is null and a.invoice_id = i.id and a.status <> 'PAID';

  return jsonb_build_object(
    'studentId', p_student,
    'programmeCount', v_prog_count,
    'programmes', v_prog,
    'totalFees', round(v_expected, 2),
    'totalPaid', round(v_paid, 2),
    'firstPayment', round(v_first, 2),
    'secondPayment', round(v_second, 2),
    'balance', round(v_balance, 2),
    'obligationsCount', v_ob_count,
    'invoicesCount', v_invoices,
    'openInvoices', v_open,
    'receiptsCount', v_receipts,
    'transactionsCount', v_tx,
    'status', case
      when v_expected <= 0 then 'NO FEES'
      when v_balance <= 0.005 then 'PAID IN FULL'
      when v_paid > 0 then 'PART PAYMENT'
      else 'UNPAID'
    end
  );
end;
$$;

-- ── Invoice allocation from linked fee obligations ──────────────────────────
create or replace function public._finance_invoice_allocations(p_student_id uuid, p_currency text)
returns table(invoice_id uuid, paid numeric, balance numeric, status text)
language sql
stable
security definer
set search_path to 'public'
as $$
  with inv as (
    select i.*
    from public.finance_invoices i
    where i.student_id = p_student_id
      and i.currency = upper(coalesce(p_currency, 'USD'))
  ),
  calc as (
    select
      i.id,
      i.total,
      i.due_date,
      i.cancelled_at,
      case
        when i.cancelled_at is not null then 0::numeric(12,2)
        else round(least(i.total, coalesce((
          select sum(
            case
              when ob.currency = i.currency then ft.credit_amount
              when ob.currency = 'LRD' and i.currency = 'USD' then ft.credit_amount / ob.exchange_rate
              when ob.currency = 'USD' and i.currency = 'LRD' then ft.amount * coalesce((i.student_snapshot ->> 'exchange_rate')::numeric, 1)
              else 0
            end
          )
          from unnest(i.obligation_ids) oid
          join public.fee_obligations ob on ob.id = oid
          join public.fee_transactions ft on ft.obligation_id = ob.id
        ), 0)), 2)
      end as allocated
    from inv i
  )
  select
    c.id as invoice_id,
    round(c.allocated, 2) as paid,
    case when c.cancelled_at is not null then 0::numeric(12,2)
         else round(greatest(c.total - c.allocated, 0), 2) end as balance,
    case
      when c.cancelled_at is not null then 'CANCELLED'
      when c.allocated >= c.total - 0.005 then 'PAID'
      when c.allocated > 0 then 'PARTIALLY PAID'
      when c.due_date < current_date then 'OVERDUE'
      else 'UNPAID'
    end as status
  from calc c;
$$;

-- ── Invoice / receipt context used by PDFs and emails ───────────────────────
create or replace function public._finance_document_context(p_type text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare v_result jsonb;
begin
  if lower(coalesce(p_type, '')) = 'invoice' then
    select jsonb_build_object(
      'type', 'invoice',
      'id', i.id,
      'number', i.invoice_number,
      'currency', i.currency,
      'issueDate', i.issue_date,
      'dueDate', i.due_date,
      'sessionLabel', i.session_label,
      'studentId', i.student_id,
      'studentName', coalesce(i.student_snapshot ->> 'name', ''),
      'studentNumber', coalesce(i.student_snapshot ->> 'student_id', ''),
      'studentEmail', coalesce(
        (select u.email from auth.users u where u.id = i.student_id),
        i.student_snapshot ->> 'email',
        ''
      ),
      'programmeNames', i.programme_names,
      'items', i.items,
      'subtotal', i.subtotal,
      'discount', i.discount,
      'total', i.total,
      'paid', calc.paid,
      'balance', calc.balance,
      'status', calc.status,
      'notes', i.notes,
      'cancelledAt', i.cancelled_at,
      'cancelReason', i.cancel_reason,
      'school', public._finance_school_info()
    ) into v_result
    from public.finance_invoices i
    cross join lateral (
      select a.paid, a.balance, a.status
      from public._finance_invoice_allocations(i.student_id, i.currency) a
      where a.invoice_id = i.id
    ) calc
    where i.id = p_id;
    return v_result;
  end if;

  if lower(coalesce(p_type, '')) = 'receipt' then
    select jsonb_build_object(
      'type', 'receipt',
      'id', r.id,
      'number', r.receipt_number,
      'currency', r.currency,
      'issueDate', r.created_at::date,
      'paidOn', r.paid_on,
      'studentId', r.student_id,
      'studentName', coalesce(r.student_snapshot ->> 'name', ''),
      'studentNumber', coalesce(r.student_snapshot ->> 'student_id', ''),
      'studentEmail', coalesce(
        (select u.email from auth.users u where u.id = r.student_id),
        r.student_snapshot ->> 'email',
        ''
      ),
      'programmeNames', r.programme_names,
      'category', r.category,
      'paymentStage', r.payment_stage,
      'obligationNumber', r.obligation_number,
      'activity', r.activity,
      'method', r.method,
      'reference', r.reference,
      'amount', r.amount,
      'amountUsd', r.amount_usd,
      'totalFees', r.total_fees,
      'previousPayments', r.previous_payments,
      'paidToDate', r.paid_to_date,
      'balance', r.balance_after,
      'status', r.payment_status,
      'school', public._finance_school_info()
    ) into v_result
    from public.finance_receipts r
    where r.id = p_id;
    return v_result;
  end if;

  return null;
end;
$$;

-- ── Invoice creation from selected fee obligations ──────────────────────────
create or replace function public._create_finance_invoice_record(
  p_student_id uuid,
  p_obligation_ids uuid[],
  p_due_date date,
  p_currency text,
  p_discount numeric,
  p_session_label text,
  p_notes text,
  p_exchange_rate numeric,
  p_allowed_channel_ids uuid[],
  p_created_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_student public.profiles%rowtype;
  v_snap jsonb;
  v_currency text;
  v_items jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_oid uuid;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_line numeric;
  v_desc text;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric := 0;
  v_due date;
  v_number text;
  v_id uuid;
  v_email text;
  v_name text;
  v_queued boolean := false;
  v_rate numeric := null;
  v_allowed uuid[] := '{}'::uuid[];
  v_prog_arr text[] := '{}'::text[];
  v_prog_names text := '';
  v_ob_count integer := 0;
begin
  select * into v_student from public.profiles where id = p_student_id and role = 'Student';
  if not found then
    raise exception 'student_not_found' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[])
  into v_ids
  from unnest(coalesce(p_obligation_ids, '{}'::uuid[])) x
  where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'obligation_required' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.finance_invoices i
    where i.cancelled_at is null and i.obligation_ids && v_ids
  ) then
    raise exception 'obligation_already_invoiced' using errcode = 'P0001';
  end if;

  v_currency := upper(coalesce(nullif(btrim(p_currency), ''), 'USD'));
  if v_currency not in ('USD', 'LRD') then
    raise exception 'invalid_currency' using errcode = 'P0001';
  end if;
  if p_exchange_rate is not null and p_exchange_rate > 0 and p_exchange_rate <= 1000000 then
    v_rate := round(p_exchange_rate, 6);
  end if;

  v_due := coalesce(p_due_date, current_date + 14);
  v_snap := public._finance_student_snapshot(p_student_id);

  foreach v_oid in array v_ids loop
    select o.* into v_ob
    from public.fee_obligations o
    where o.id = v_oid and o.student_id = p_student_id and o.status = 'active';
    if v_ob.id is null then
      raise exception 'obligation_not_found' using errcode = 'P0001';
    end if;
    select * into v_state from public._fee_obligation_state(v_ob.id);

    if v_state.balance <= 0.005 then
      raise exception 'obligation_already_paid' using errcode = 'P0001';
    end if;

    if v_ob.currency = v_currency then
      v_line := v_state.total_expected;
    elsif v_ob.currency = 'USD' and v_currency = 'LRD' then
      if v_rate is null then
        raise exception 'exchange_rate_required' using errcode = 'P0001';
      end if;
      v_line := round(v_state.total_expected * v_rate, 2);
    elsif v_ob.currency = 'LRD' and v_currency = 'USD' then
      v_line := round(v_state.total_expected / v_ob.exchange_rate, 2);
    else
      raise exception 'invalid_currency' using errcode = 'P0001';
    end if;

    if v_line <= 0 then
      continue;
    end if;

    v_desc := concat_ws(' · ', nullif(v_ob.category_name, ''), nullif(v_ob.programme_names, ''), nullif(v_ob.activity, ''))
      || ' (' || v_ob.obligation_number || ')';
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'obligation_id', v_ob.id,
      'category', v_ob.category_name,
      'description', left(v_desc, 200),
      'quantity', 1,
      'unit_amount', v_line,
      'amount', v_line
    ));
    v_subtotal := v_subtotal + v_line;
    v_ob_count := v_ob_count + 1;
    if v_ob.programme_names <> '' and not (v_ob.programme_names = any(v_prog_arr)) then
      v_prog_arr := array_append(v_prog_arr, v_ob.programme_names);
    end if;
  end loop;

  if v_ob_count = 0 or jsonb_array_length(v_items) = 0 then
    raise exception 'invoice_has_no_items' using errcode = 'P0001';
  end if;

  select coalesce(string_agg(x, ', '), '') into v_prog_names from unnest(v_prog_arr) x;
  v_subtotal := round(v_subtotal, 2);
  v_discount := round(greatest(least(coalesce(p_discount, 0), v_subtotal), 0), 2);
  v_total := round(greatest(v_subtotal - v_discount, 0), 2);
  if v_total <= 0 then
    raise exception 'invoice_has_no_items' using errcode = 'P0001';
  end if;

  if p_allowed_channel_ids is null or cardinality(p_allowed_channel_ids) = 0 then
    select coalesce(array_agg(c.id order by c.sort, c.id), '{}'::uuid[])
    into v_allowed
    from public.payment_channels c where c.active;
  else
    select coalesce(array_agg(c.id order by c.sort, c.id), '{}'::uuid[])
    into v_allowed
    from public.payment_channels c
    where c.active and c.id = any(p_allowed_channel_ids);
  end if;

  v_number := public._finance_next_invoice_number();
  insert into public.finance_invoices (
    invoice_number, student_id, currency, issue_date, due_date, session_label,
    student_snapshot, programme_names, items, subtotal, discount, total, notes, created_by,
    obligation_ids, allowed_channel_ids
  ) values (
    v_number, p_student_id, v_currency, current_date, v_due, left(btrim(coalesce(p_session_label, '')), 120),
    jsonb_build_object(
      'name', v_snap ->> 'name',
      'student_id', v_snap ->> 'student_id',
      'email', v_snap ->> 'email',
      'programme', v_snap ->> 'programme',
      'exchange_rate', case when v_currency = 'LRD' then v_rate else null end
    ),
    coalesce(nullif(v_prog_names, ''), v_snap ->> 'programme', ''),
    v_items, v_subtotal, v_discount, v_total, left(coalesce(p_notes, ''), 2000), p_created_by,
    v_ids, v_allowed
  ) returning id into v_id;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_email, v_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_student_id;

  if v_email is not null and btrim(v_email) ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    insert into public.email_outbox (
      to_email, to_name, template, subject, payload, related_user_id,
      dedupe_key, document_type, document_id
    ) values (
      btrim(v_email), coalesce(v_name, ''), 'finance_invoice',
      'Your Official AFRICA OF HOPE Invoice',
      jsonb_build_object('invoice_id', v_id, 'invoice_number', v_number),
      p_student_id, 'finance_invoice:' || v_id::text, 'invoice', v_id
    ) on conflict (dedupe_key) do nothing;
    v_queued := true;
  else
    insert into public.email_outbox (
      to_email, to_name, template, subject, payload, status, last_error,
      related_user_id, document_type, document_id
    ) values (
      '', coalesce(v_name, ''), 'finance_invoice',
      'Your Official AFRICA OF HOPE Invoice',
      jsonb_build_object('invoice_id', v_id, 'invoice_number', v_number),
      'failed', 'missing_student_email', p_student_id, 'invoice', v_id
    );
    perform public._notify_finance_staff(
      'Invoice email not sent',
      'Student ' || coalesce(v_snap ->> 'name', '') || ' has no registered email address. Invoice ' || v_number || ' was created but could not be emailed.',
      'finance_invoice', v_id
    );
  end if;

  return jsonb_build_object(
    'id', v_id,
    'invoice_number', v_number,
    'total', v_total,
    'currency', v_currency,
    'email_queued', v_queued,
    'obligation_ids', to_jsonb(v_ids)
  );
end;
$$;

-- ── Keep one Registration Fee obligation per active student ─────────────────
create or replace function public._fee_sync_registration_obligation(
  p_student_id uuid,
  p_auto_invoice boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_profile public.profiles%rowtype;
  v_cat public.fee_categories%rowtype;
  v_ids uuid[];
  v_details jsonb;
  v_names text;
  v_total numeric := 0;
  v_allowed uuid[] := '{}'::uuid[];
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_ob_id uuid;
  v_changed boolean := false;
  v_inv public.finance_invoices%rowtype;
  v_existing boolean := false;
begin
  select * into v_profile from public.profiles
    where id = p_student_id and role = 'Student' and status = 'Active';
  if not found then return null; end if;

  select * into v_cat from public.fee_categories where code = 'registration_fee';
  if not found then return null; end if;

  v_ids := public._student_active_program_ids(p_student_id);
  if coalesce(array_length(v_ids, 1), 0) = 0 then return null; end if;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', pr.id,
      'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
      'fee', round(coalesce(pr.registration_fee, 0)::numeric, 2)
    ) order by pr.title, pr.name), '[]'::jsonb),
    coalesce(sum(round(coalesce(pr.registration_fee, 0)::numeric, 2)), 0),
    coalesce(string_agg(coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'), ', ' order by pr.title, pr.name), '')
  into v_details, v_total, v_names
  from public.programs pr
  where pr.id = any(v_ids);
  v_total := round(v_total, 2);

  select coalesce(array_agg(c.id order by c.sort, c.id), '{}'::uuid[])
  into v_allowed
  from public.payment_channels c where c.active;

  select * into v_ob
  from public.fee_obligations
  where student_id = p_student_id and status = 'active' and category_name = 'Registration Fee'
  order by created_at
  limit 1;

  if v_ob.id is not null then
    v_ob_id := v_ob.id;
    select * into v_state from public._fee_obligation_state(v_ob_id);

    if v_state.total_paid > 0 then
      -- Payments exist. Never overwrite the financial snapshot.
      return v_ob_id;
    end if;

    v_changed := (v_ob.programme_details::text is distinct from v_details::text)
      or (round(v_ob.expected_amount, 2) is distinct from v_total)
      or (v_ob.programme_names is distinct from v_names);

    if v_total <= 0 then
      update public.fee_obligations
      set program_ids = v_ids, programme_names = v_names, programme_details = v_details,
          expected_amount = 0, first_amount = 0, second_amount = 0,
          status = 'cancelled', updated_at = now()
      where id = v_ob_id;
      select * into v_inv from public.finance_invoices
        where student_id = p_student_id and cancelled_at is null and obligation_ids @> array[v_ob_id]
        order by created_at desc limit 1;
      if v_inv.id is not null then
        update public.finance_invoices
        set cancelled_at = now(), cancelled_by = null,
            cancel_reason = 'Registration fee is zero after programme change', updated_at = now()
        where id = v_inv.id;
      end if;
      return null;
    end if;

    if v_changed then
      update public.fee_obligations
      set program_ids = v_ids,
          programme_names = v_names,
          programme_details = v_details,
          expected_amount = v_total,
          first_amount = round(v_total * first_percent / 100, 2),
          second_amount = v_total - round(v_total * first_percent / 100, 2),
          allowed_channel_ids = case
            when coalesce(array_length(allowed_channel_ids, 1), 0) = 0 then v_allowed
            else allowed_channel_ids
          end,
          updated_at = now()
      where id = v_ob_id;

      if p_auto_invoice then
        select * into v_inv from public.finance_invoices
          where student_id = p_student_id and cancelled_at is null and obligation_ids @> array[v_ob_id]
          order by created_at desc limit 1;
        if v_inv.id is not null then
          update public.finance_invoices
          set cancelled_at = now(), cancelled_by = null,
              cancel_reason = 'Registration invoice refreshed after programme change', updated_at = now()
          where id = v_inv.id;
        end if;
      end if;
    end if;
    v_existing := true;
  else
    if v_total <= 0 then return null; end if;
    insert into public.fee_obligations (
      obligation_number, student_id, category_id, category_name,
      program_ids, programme_names, programme_details,
      activity, expected_amount, currency, exchange_rate,
      stages, first_percent, second_percent, first_amount, second_amount,
      first_due_date, second_available_on, deadline, allow_full_payment,
      is_optional, notes, allowed_channel_ids, status, created_by
    ) values (
      public._fee_next_obligation_number(), p_student_id, v_cat.id, v_cat.name,
      v_ids, v_names, v_details,
      '', v_total, v_cat.currency, case when v_cat.currency = 'USD' then 1 else 1 end,
      v_cat.stages, v_cat.first_percent, v_cat.second_percent,
      round(v_total * v_cat.first_percent / 100, 2),
      v_total - round(v_total * v_cat.first_percent / 100, 2),
      current_date,
      (current_date + make_interval(months => v_cat.months_between_stages))::date,
      current_date + v_cat.default_deadline_days,
      v_cat.allow_full_payment, v_cat.is_mandatory = false, '', v_allowed, 'active', null
    ) returning id into v_ob_id;

    insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_name, summary, details)
    values ('obligation_auto_created', 'fee_obligation', v_ob_id, p_student_id, 'System',
      'Registration Fee obligation created for ' || v_names,
      jsonb_build_object('amount', v_total, 'currency', v_cat.currency, 'programmes', v_details));
    v_existing := true;
  end if;

  if p_auto_invoice and v_total > 0 then
    if not exists (
      select 1 from public.finance_invoices
      where student_id = p_student_id and cancelled_at is null and obligation_ids @> array[v_ob_id]
    ) then
      begin
        perform public._create_finance_invoice_record(
          p_student_id, array[v_ob_id],
          coalesce((select o.deadline from public.fee_obligations o where o.id = v_ob_id), current_date + 14),
          'USD', 0, 'Registration', '', null,
          case when coalesce(array_length(v_allowed, 1), 0) > 0 then v_allowed
               else (select o.allowed_channel_ids from public.fee_obligations o where o.id = v_ob_id) end,
          null
        );
      exception when others then
        insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_name, summary, details)
        values ('auto_invoice_failed', 'fee_obligation', v_ob_id, p_student_id, 'System',
          'Automatic registration invoice failed', jsonb_build_object('error', sqlerrm));
      end;
    end if;
  end if;

  return v_ob_id;
end;
$$;

-- ── Receipt for every verified ledger payment (obligation-scoped) ───────────
create or replace function public._finance_receipt_for_fee()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sub public.payment_submissions%rowtype;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_snap jsonb;
  v_currency text;
  v_ob_currency text;
  v_amount numeric;
  v_credit numeric;
  v_amount_usd numeric;
  v_rate numeric := 1;
  v_total numeric := 0;
  v_prev numeric := 0;
  v_paid numeric := 0;
  v_balance numeric := 0;
  v_status text;
  v_number text;
  v_id uuid;
  v_email text;
  v_name text;
  v_hint text;
  v_prog text;
begin
  if exists (select 1 from public.finance_receipts where fee_transaction_id = new.id) then
    return new;
  end if;

  select * into v_sub from public.payment_submissions
    where fee_transaction_id = new.id and status = 'confirmed' limit 1;

  if v_sub.id is null then
    v_hint := nullif(current_setting('aoh.receipt_submission_id', true), '');
    if v_hint is not null then
      begin
        select * into v_sub from public.payment_submissions
          where id = v_hint::uuid and student_id = new.student_id;
      exception when others then
        v_sub := null;
      end;
    end if;
  end if;

  select * into v_ob from public.fee_obligations where id = new.obligation_id;
  if v_ob.id is null then
    raise exception 'obligation_not_found' using errcode = 'P0001';
  end if;
  select * into v_state from public._fee_obligation_state(v_ob.id);

  v_ob_currency := v_ob.currency;
  v_credit := round(new.credit_amount, 2);
  v_amount_usd := round(new.amount, 2);

  if v_sub.id is not null then
    v_currency := v_sub.currency;
    v_amount := round(v_sub.amount, 2);
  else
    v_currency := new.tendered_currency;
    v_amount := round(coalesce(new.tendered_amount, new.credit_amount), 2);
  end if;

  if upper(v_currency) <> upper(v_ob_currency) then
    if v_credit > 0 then
      v_rate := v_amount / v_credit;
    end if;
    v_total := round(v_state.total_expected * v_rate, 2);
    v_prev := round(greatest(v_state.total_paid - v_credit, 0) * v_rate, 2);
    v_paid := round(v_state.total_paid * v_rate, 2);
    v_balance := round(v_state.balance * v_rate, 2);
  else
    v_total := round(v_state.total_expected, 2);
    v_prev := round(greatest(v_state.total_paid - v_credit, 0), 2);
    v_paid := round(v_state.total_paid, 2);
    v_balance := round(v_state.balance, 2);
  end if;

  if v_state.balance <= 0.005 then
    v_status := 'FULL PAYMENT COMPLETED';
  elsif v_state.total_paid > 0 then
    v_status := 'PARTIAL PAYMENT RECEIVED';
  else
    v_status := 'PAYMENT RECEIVED';
  end if;

  v_snap := public._finance_student_snapshot(new.student_id);
  v_prog := coalesce(nullif(new.programme_names, ''), nullif(v_ob.programme_names, ''), v_snap ->> 'programme', '');
  v_number := public._finance_next_receipt_number();

  insert into public.finance_receipts (
    receipt_number, student_id, fee_transaction_id, payment_submission_id,
    currency, amount, amount_usd, category, method, reference, paid_on,
    programme_names, student_snapshot, total_fees, previous_payments,
    paid_to_date, balance_after, payment_status, created_by,
    obligation_id, obligation_number, category_id, payment_stage, activity
  ) values (
    v_number, new.student_id, new.id, v_sub.id,
    v_currency, v_amount, v_amount_usd,
    coalesce(new.category, ''), coalesce(new.method, ''), coalesce(new.reference, ''),
    coalesce(new.transaction_date, current_date),
    v_prog,
    jsonb_build_object(
      'name', v_snap ->> 'name',
      'student_id', v_snap ->> 'student_id',
      'email', v_snap ->> 'email',
      'programme', v_prog
    ),
    v_total, greatest(v_prev, 0), v_paid, greatest(v_balance, 0), v_status, new.verified_by,
    v_ob.id, v_ob.obligation_number, v_ob.category_id, new.payment_stage, v_ob.activity
  ) returning id into v_id;

  if v_sub.id is not null then
    update public.payment_submissions set receipt_number = v_number where id = v_sub.id;
  end if;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_email, v_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = new.student_id;

  begin
    if v_email is not null and btrim(v_email) ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      insert into public.email_outbox (
        to_email, to_name, template, subject, payload, related_user_id,
        dedupe_key, document_type, document_id
      ) values (
        btrim(v_email), coalesce(v_name, ''), 'finance_receipt',
        'Your AFRICA OF HOPE Payment Receipt',
        jsonb_build_object('receipt_id', v_id, 'receipt_number', v_number),
        new.student_id, 'finance_receipt:' || new.id::text, 'receipt', v_id
      ) on conflict (dedupe_key) do nothing;
    else
      insert into public.email_outbox (
        to_email, to_name, template, subject, payload, status, last_error,
        related_user_id, document_type, document_id
      ) values (
        '', coalesce(v_name, ''), 'finance_receipt',
        'Your AFRICA OF HOPE Payment Receipt',
        jsonb_build_object('receipt_id', v_id, 'receipt_number', v_number),
        'failed', 'missing_student_email', new.student_id, 'receipt', v_id
      );
      perform public._notify_finance_staff(
        'Receipt email not sent',
        'Student ' || coalesce(v_snap ->> 'name', '') || ' has no registered email address. Receipt ' || v_number || ' was created but could not be emailed.',
        'finance_receipt', v_id
      );
    end if;
  exception when others then
    begin
      insert into public.email_outbox (
        to_email, to_name, template, subject, payload, status, last_error,
        related_user_id, document_type, document_id
      ) values (
        coalesce(v_email, ''), coalesce(v_name, ''), 'finance_receipt',
        'Your AFRICA OF HOPE Payment Receipt',
        jsonb_build_object('receipt_id', v_id, 'receipt_number', v_number),
        'failed', left(sqlerrm, 500), new.student_id, 'receipt', v_id
      );
    exception when others then
      null;
    end;
  end;

  return new;
end;
$$;

-- ── Immutability and guards ─────────────────────────────────────────────────
create or replace function public._finance_invoice_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'financial_records_are_permanent' using errcode = 'P0001';
  end if;
  if new.invoice_number is distinct from old.invoice_number
     or new.student_id is distinct from old.student_id
     or new.currency is distinct from old.currency
     or new.issue_date is distinct from old.issue_date
     or new.due_date is distinct from old.due_date
     or new.session_label is distinct from old.session_label
     or new.student_snapshot is distinct from old.student_snapshot
     or new.programme_names is distinct from old.programme_names
     or new.items is distinct from old.items
     or new.subtotal is distinct from old.subtotal
     or new.discount is distinct from old.discount
     or new.total is distinct from old.total
     or new.notes is distinct from old.notes
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.obligation_ids is distinct from old.obligation_ids
     or new.allowed_channel_ids is distinct from old.allowed_channel_ids then
    raise exception 'financial_record_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public._finance_receipt_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'financial_records_are_permanent' using errcode = 'P0001';
  end if;
  if new.receipt_number is distinct from old.receipt_number
     or new.student_id is distinct from old.student_id
     or new.fee_transaction_id is distinct from old.fee_transaction_id
     or new.payment_submission_id is distinct from old.payment_submission_id
     or new.currency is distinct from old.currency
     or new.amount is distinct from old.amount
     or new.amount_usd is distinct from old.amount_usd
     or new.category is distinct from old.category
     or new.method is distinct from old.method
     or new.reference is distinct from old.reference
     or new.paid_on is distinct from old.paid_on
     or new.programme_names is distinct from old.programme_names
     or new.student_snapshot is distinct from old.student_snapshot
     or new.total_fees is distinct from old.total_fees
     or new.previous_payments is distinct from old.previous_payments
     or new.paid_to_date is distinct from old.paid_to_date
     or new.balance_after is distinct from old.balance_after
     or new.payment_status is distinct from old.payment_status
     or new.created_at is distinct from old.created_at
     or new.obligation_id is distinct from old.obligation_id
     or new.obligation_number is distinct from old.obligation_number
     or new.category_id is distinct from old.category_id
     or new.payment_stage is distinct from old.payment_stage
     or new.activity is distinct from old.activity then
    raise exception 'financial_record_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public._fee_transaction_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  raise exception 'financial_record_immutable' using errcode = 'P0001';
end;
$$;

-- ── Auto invoice / obligation sync trigger function ─────────────────────────
create or replace function public._finance_auto_invoice_on_activation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.role = 'Student' and new.status = 'Active'
     and coalesce(array_length(new.program_ids, 1), 0) > 0
     and (
       tg_op = 'INSERT'
       or old.status is distinct from 'Active'
       or old.role is distinct from 'Student'
       or old.program_ids is distinct from new.program_ids
     ) then
    perform public._fee_sync_registration_obligation(new.id, true);
  end if;
  return new;
end;
$$;

-- Internal helper grants.
revoke all on function public._fee_next_obligation_number() from public, anon, authenticated;
grant execute on function public._fee_next_obligation_number() to service_role;
revoke all on function public._fee_obligation_state(uuid) from public, anon, authenticated;
grant execute on function public._fee_obligation_state(uuid) to service_role;
revoke all on function public._fee_obligation_json(uuid) from public, anon, authenticated;
grant execute on function public._fee_obligation_json(uuid) to service_role;
revoke all on function public._fee_student_summary_json(uuid) from public, anon, authenticated;
grant execute on function public._fee_student_summary_json(uuid) to service_role;
revoke all on function public._create_finance_invoice_record(uuid, uuid[], date, text, numeric, text, text, numeric, uuid[], uuid) from public, anon, authenticated;
grant execute on function public._create_finance_invoice_record(uuid, uuid[], date, text, numeric, text, text, numeric, uuid[], uuid) to service_role;
revoke all on function public._fee_sync_registration_obligation(uuid, boolean) from public, anon, authenticated;
grant execute on function public._fee_sync_registration_obligation(uuid, boolean) to service_role;

commit;
