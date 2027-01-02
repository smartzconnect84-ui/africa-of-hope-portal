-- AFRICA OF HOPE — Student Fees system: public RPCs, triggers and backfill.
-- Apply after 20270108_fee_system_helpers.sql.

begin;

drop function if exists public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text);
drop function if exists public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text, numeric);
drop function if exists public.submit_payment(uuid, numeric, text, text, text, text, date, text);

-- ── Fee categories ──────────────────────────────────────────────────────────
create or replace function public.get_fee_categories()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'code', c.code,
    'name', c.name,
    'description', c.description,
    'defaultAmount', round(c.default_amount, 2),
    'currency', c.currency,
    'active', c.active,
    'isMandatory', c.is_mandatory,
    'stages', c.stages,
    'firstPercent', c.first_percent,
    'secondPercent', c.second_percent,
    'monthsBetweenStages', c.months_between_stages,
    'allowFullPayment', c.allow_full_payment,
    'defaultDeadlineDays', c.default_deadline_days,
    'sortOrder', c.sort_order,
    'createdAt', c.created_at,
    'updatedAt', c.updated_at
  ) order by c.sort_order, c.name), '[]'::jsonb)
  from public.fee_categories c;
$$;

create or replace function public.save_fee_category(
  p_category_id uuid,
  p_default_amount numeric default null,
  p_currency text default null,
  p_active boolean default null,
  p_is_mandatory boolean default null,
  p_stages smallint default null,
  p_first_percent numeric default null,
  p_second_percent numeric default null,
  p_months_between_stages smallint default null,
  p_allow_full_payment boolean default null,
  p_default_deadline_days integer default null,
  p_description text default null,
  p_sort_order integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_cat public.fee_categories%rowtype;
  v_currency text;
  v_amount numeric;
  v_mandatory boolean;
  v_stages smallint;
  v_first numeric;
  v_second numeric;
  v_months smallint;
  v_deadline integer;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then raise exception 'forbidden' using errcode = 'P0001'; end if;

  select * into v_cat from public.fee_categories where id = p_category_id for update;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;

  v_currency := upper(coalesce(nullif(btrim(p_currency), ''), v_cat.currency));
  if v_currency not in ('USD', 'LRD') then raise exception 'invalid_currency' using errcode = 'P0001'; end if;
  if v_cat.code = 'registration_fee' and v_currency <> 'USD' then
    raise exception 'registration_currency_fixed' using errcode = 'P0001';
  end if;

  if v_cat.code = 'registration_fee' then
    if coalesce(p_default_amount, 0) > 0 then
      raise exception 'registration_amount_from_programmes' using errcode = 'P0001';
    end if;
    v_amount := 0;
    v_mandatory := true;
  else
    v_amount := round(coalesce(p_default_amount, v_cat.default_amount), 2);
    if v_amount < 0 or v_amount > 100000000 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
    v_mandatory := coalesce(p_is_mandatory, v_cat.is_mandatory);
  end if;

  v_stages := coalesce(p_stages, v_cat.stages);
  if v_stages not in (1, 2) then raise exception 'invalid_stages' using errcode = 'P0001'; end if;
  if v_stages = 1 then
    v_first := 100;
    v_second := 0;
  else
    v_first := coalesce(p_first_percent, v_cat.first_percent);
    v_second := coalesce(p_second_percent, v_cat.second_percent);
    if v_first <= 0 or v_second <= 0 or abs((v_first + v_second) - 100) > 0.001 then
      raise exception 'invalid_stage_split' using errcode = 'P0001';
    end if;
  end if;

  v_months := coalesce(p_months_between_stages, v_cat.months_between_stages);
  if v_months < 0 or v_months > 36 then raise exception 'invalid_stage_months' using errcode = 'P0001'; end if;
  v_deadline := coalesce(p_default_deadline_days, v_cat.default_deadline_days);
  if v_deadline < 1 or v_deadline > 365 then raise exception 'invalid_deadline' using errcode = 'P0001'; end if;

  update public.fee_categories
  set default_amount = v_amount,
      currency = v_currency,
      active = coalesce(p_active, active),
      is_mandatory = v_mandatory,
      stages = v_stages,
      first_percent = v_first,
      second_percent = v_second,
      months_between_stages = v_months,
      allow_full_payment = coalesce(p_allow_full_payment, allow_full_payment),
      default_deadline_days = v_deadline,
      description = left(coalesce(p_description, description), 500),
      sort_order = coalesce(p_sort_order, sort_order),
      updated_at = now()
  where id = p_category_id;

  insert into public.finance_audit_log (action, entity_type, entity_id, actor_id, actor_name, summary, details)
  values ('category_updated', 'fee_category', p_category_id, v_uid, v_actor,
    'Fee category updated: ' || v_cat.name,
    jsonb_build_object('amount', v_amount, 'currency', v_currency, 'active', coalesce(p_active, v_cat.active),
      'stages', v_stages, 'firstPercent', v_first, 'secondPercent', v_second, 'months', v_months));

  select elem into v_result
  from jsonb_array_elements(public.get_fee_categories()) elem
  where elem ->> 'id' = p_category_id::text
  limit 1;
  return coalesce(v_result, '{}'::jsonb);
end;
$$;

-- ── Assign an optional fee to students / programme / cohort / activity ──────
create or replace function public.assign_fee_obligation(
  p_student_ids uuid[],
  p_category_id uuid,
  p_amount numeric,
  p_currency text default 'USD',
  p_exchange_rate numeric default null,
  p_program_ids uuid[] default '{}'::uuid[],
  p_cohort_id uuid default null,
  p_activity text default '',
  p_deadline date default null,
  p_stage2_months integer default null,
  p_allowed_channel_ids uuid[] default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_cat public.fee_categories%rowtype;
  v_amount numeric;
  v_currency text;
  v_rate numeric;
  v_ids uuid[];
  v_students_count integer;
  v_months integer;
  v_deadline date;
  v_program_ids uuid[] := '{}'::uuid[];
  v_programme_names text := '';
  v_programme_details jsonb := '[]'::jsonb;
  v_allowed uuid[] := '{}'::uuid[];
  v_activity text;
  v_notes text;
  v_sid uuid;
  v_ob_id uuid;
  v_first numeric;
  v_second numeric;
  v_created jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then raise exception 'forbidden' using errcode = 'P0001'; end if;
  if p_category_id is null then raise exception 'category_not_found' using errcode = 'P0001'; end if;

  select * into v_cat from public.fee_categories where id = p_category_id;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if v_cat.code = 'registration_fee' then
    raise exception 'registration_automatic' using errcode = 'P0001';
  end if;
  if not v_cat.active then raise exception 'category_inactive' using errcode = 'P0001'; end if;

  v_amount := round(coalesce(p_amount, 0), 2);
  if v_amount <= 0 or v_amount > 100000000 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;

  v_currency := upper(coalesce(nullif(btrim(p_currency), ''), v_cat.currency));
  if v_currency not in ('USD', 'LRD') then raise exception 'invalid_currency' using errcode = 'P0001'; end if;
  if v_currency = 'LRD' then
    if p_exchange_rate is null or p_exchange_rate <= 0 or p_exchange_rate > 1000000 then
      raise exception 'exchange_rate_required' using errcode = 'P0001';
    end if;
    v_rate := round(p_exchange_rate, 6);
  else
    v_rate := 1;
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[])
  into v_ids from unnest(coalesce(p_student_ids, '{}'::uuid[])) x where x is not null;
  if cardinality(v_ids) = 0 then raise exception 'student_not_found' using errcode = 'P0001'; end if;

  select count(*)::int into v_students_count
  from public.profiles p
  where p.id = any(v_ids) and p.role = 'Student' and p.status = 'Active';
  if v_students_count <> cardinality(v_ids) then
    raise exception 'student_not_found' using errcode = 'P0001';
  end if;

  v_months := coalesce(p_stage2_months, v_cat.months_between_stages);
  if v_months < 0 or v_months > 36 then raise exception 'invalid_stage_months' using errcode = 'P0001'; end if;
  v_deadline := coalesce(p_deadline, current_date + v_cat.default_deadline_days);
  if v_deadline < current_date then raise exception 'invalid_deadline' using errcode = 'P0001'; end if;

  if p_cohort_id is not null and not exists (select 1 from public.cohorts where id = p_cohort_id) then
    raise exception 'cohort_not_found' using errcode = 'P0001';
  end if;

  if p_program_ids is not null and cardinality(p_program_ids) > 0 then
    select coalesce(array_agg(pr.id order by pr.title, pr.name), '{}'::uuid[]),
      coalesce(string_agg(coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'), ', ' order by pr.title, pr.name), ''),
      coalesce(jsonb_agg(jsonb_build_object(
        'id', pr.id,
        'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
        'fee', round(coalesce(pr.registration_fee, 0)::numeric, 2)
      ) order by pr.title, pr.name), '[]'::jsonb)
    into v_program_ids, v_programme_names, v_programme_details
    from public.programs pr
    where pr.id = any(p_program_ids);
  end if;

  v_activity := left(btrim(coalesce(p_activity, '')), 200);
  v_notes := left(btrim(coalesce(p_notes, '')), 500);

  if p_allowed_channel_ids is null or cardinality(p_allowed_channel_ids) = 0 then
    select coalesce(array_agg(c.id order by c.sort, c.id), '{}'::uuid[])
    into v_allowed from public.payment_channels c where c.active;
  else
    select coalesce(array_agg(c.id order by c.sort, c.id), '{}'::uuid[])
    into v_allowed from public.payment_channels c
    where c.active and c.id = any(p_allowed_channel_ids);
  end if;
  if cardinality(v_allowed) = 0 then
    raise exception 'channel_required' using errcode = 'P0001';
  end if;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;

  v_first := round(v_amount * v_cat.first_percent / 100, 2);
  v_second := v_amount - v_first;

  foreach v_sid in array v_ids loop
    insert into public.fee_obligations (
      obligation_number, student_id, category_id, category_name,
      program_ids, programme_names, programme_details, cohort_id, activity,
      expected_amount, currency, exchange_rate,
      stages, first_percent, second_percent, first_amount, second_amount,
      first_due_date, second_available_on, deadline, allow_full_payment,
      is_optional, notes, allowed_channel_ids, status, created_by
    ) values (
      public._fee_next_obligation_number(), v_sid, v_cat.id, v_cat.name,
      v_program_ids, v_programme_names, v_programme_details, p_cohort_id, v_activity,
      v_amount, v_currency, v_rate,
      v_cat.stages, v_cat.first_percent, v_cat.second_percent, v_first, v_second,
      current_date, (current_date + make_interval(months => v_months))::date,
      v_deadline, v_cat.allow_full_payment,
      v_cat.is_mandatory = false, v_notes, v_allowed, 'active', v_uid
    ) returning id into v_ob_id;

    insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
    values ('obligation_assigned', 'fee_obligation', v_ob_id, v_sid, v_uid, v_actor,
      'Assigned ' || v_cat.name || ' (' || v_currency || ' ' || v_amount::text || ')',
      jsonb_build_object('category', v_cat.name, 'amount', v_amount, 'currency', v_currency,
        'programmes', v_programme_names, 'activity', v_activity, 'deadline', v_deadline,
        'channels', v_allowed, 'stage2Months', v_months));

    v_created := v_created || jsonb_build_array(public._fee_obligation_json(v_ob_id));
  end loop;

  return jsonb_build_object('count', jsonb_array_length(v_created), 'obligations', v_created);
end;
$$;

-- ── Authorized offline payment (staff, date and reason required) ────────────
create or replace function public.record_offline_payment(
  p_obligation_id uuid,
  p_amount numeric,
  p_currency text,
  p_method text,
  p_reference text,
  p_paid_on date,
  p_stage text,
  p_reason text,
  p_ledger_amount_usd numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_reason text;
  v_method text;
  v_reference text;
  v_tendered numeric;
  v_currency text;
  v_credit numeric;
  v_ledger numeric;
  v_paid_on date;
  v_fee_id uuid;
  v_receipt_id uuid;
  v_receipt text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('fees.manage') or public.has_permission('payments.confirm')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select * into v_ob from public.fee_obligations
    where id = p_obligation_id and status = 'active' for update;
  if not found then raise exception 'obligation_not_found' using errcode = 'P0002'; end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  v_method := left(btrim(coalesce(p_method, '')), 60);
  if v_method = '' then raise exception 'method_required' using errcode = 'P0001'; end if;

  if coalesce(p_stage, '') not in ('1st Payment', '2nd Payment') then
    raise exception 'stage_required' using errcode = 'P0001';
  end if;
  v_paid_on := coalesce(p_paid_on, current_date);
  if v_paid_on > current_date then raise exception 'invalid_paid_on' using errcode = 'P0001'; end if;

  v_tendered := round(coalesce(p_amount, 0), 2);
  if v_tendered <= 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
  v_currency := upper(coalesce(nullif(btrim(p_currency), ''), v_ob.currency));
  if v_currency not in ('USD', 'LRD') then raise exception 'invalid_currency' using errcode = 'P0001'; end if;

  v_reference := upper(btrim(coalesce(p_reference, '')));
  if v_reference = '' then
    v_reference := 'AOH-OFF-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  end if;
  if length(v_reference) < 3 or length(v_reference) > 64 then
    raise exception 'invalid_transaction_reference' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fee_transactions where upper(reference) = v_reference)
     or exists (select 1 from public.payment_submissions where transaction_reference = v_reference and status <> 'rejected') then
    raise exception 'payment_reference_used' using errcode = 'P0001';
  end if;

  select * into v_state from public._fee_obligation_state(v_ob.id);
  if v_state.balance <= 0.005 then raise exception 'obligation_already_paid' using errcode = 'P0001'; end if;
  if v_ob.currency = 'LRD' then
    if v_currency <> 'LRD' then raise exception 'currency_mismatch' using errcode = 'P0001'; end if;
    v_credit := v_tendered;
    v_ledger := round(coalesce(p_ledger_amount_usd, v_tendered / v_ob.exchange_rate), 2);
    if v_ledger <= 0 then raise exception 'ledger_amount_required' using errcode = 'P0001'; end if;
  else
    if v_currency = 'USD' then
      v_credit := v_tendered;
      v_ledger := v_tendered;
    else
      if p_ledger_amount_usd is null or p_ledger_amount_usd <= 0 then
        raise exception 'ledger_amount_required' using errcode = 'P0001';
      end if;
      v_credit := round(p_ledger_amount_usd, 2);
      v_ledger := v_credit;
    end if;
  end if;
  if v_credit <= 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
  if v_credit > v_state.balance + 0.005 then raise exception 'amount_exceeds_balance' using errcode = 'P0001'; end if;

  if p_stage = '2nd Payment' then
    if v_state.first_paid < v_state.first_target - 0.005 then
      raise exception 'first_payment_required' using errcode = 'P0001';
    end if;
    if current_date < v_ob.second_available_on then
      raise exception 'stage_not_available' using errcode = 'P0001';
    end if;
  else
    if v_state.total_paid > 0 then
      if v_state.first_paid >= v_state.first_target - 0.005 then
        raise exception 'stage_complete' using errcode = 'P0001';
      end if;
      if v_credit > (v_state.first_target - v_state.first_paid) + 0.005 then
        raise exception 'invalid_stage_amount' using errcode = 'P0001';
      end if;
    else
      if v_credit > v_state.first_target + 0.005 and v_credit < v_state.total_expected - 0.005 then
        raise exception 'invalid_stage_amount' using errcode = 'P0001';
      end if;
    end if;
  end if;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;

  begin
    insert into public.fee_transactions (
      student_id, obligation_id, category_id, category, amount, credit_amount, currency,
      payment_stage, transaction_date, method, reference, notes, created_by,
      programme_names, activity, provider, provider_reference, source,
      verified_by, verified_by_name, verified_at, offline_reason,
      tendered_amount, tendered_currency
    ) values (
      v_ob.student_id, v_ob.id, v_ob.category_id, v_ob.category_name, v_ledger, v_credit, v_ob.currency,
      p_stage, v_paid_on, v_method, v_reference, 'Authorized offline payment: ' || v_reason, v_uid,
      v_ob.programme_names, v_ob.activity, 'offline', v_reference, 'manual_offline',
      v_uid, v_actor, now(), v_reason,
      v_tendered, v_currency
    ) returning id into v_fee_id;
  exception when unique_violation then
    raise exception 'payment_reference_used' using errcode = 'P0001';
  end;

  select r.id, r.receipt_number into v_receipt_id, v_receipt
  from public.finance_receipts r where r.fee_transaction_id = v_fee_id limit 1;
  if v_receipt is null then raise exception 'receipt_not_created' using errcode = 'P0001'; end if;

  insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
  values ('offline_payment_recorded', 'fee_transaction', v_fee_id, v_ob.student_id, v_uid, v_actor,
    'Authorized offline payment: ' || v_ob.category_name || ' · ' || p_stage,
    jsonb_build_object('amountUsd', v_ledger, 'creditAmount', v_credit, 'currency', v_ob.currency,
      'tenderedAmount', v_tendered, 'tenderedCurrency', v_currency, 'stage', p_stage,
      'method', v_method, 'reference', v_reference, 'reason', v_reason, 'receipt', v_receipt));

  return jsonb_build_object(
    'feeTransactionId', v_fee_id,
    'receiptId', v_receipt_id,
    'receiptNumber', v_receipt,
    'reference', v_reference,
    'amountUsd', v_ledger,
    'creditAmount', v_credit,
    'currency', v_ob.currency,
    'stage', p_stage,
    'studentId', v_ob.student_id,
    'obligationId', v_ob.id
  );
end;
$$;

-- ── Adjustments (staff, date and reason required) ───────────────────────────
create or replace function public.add_fee_adjustment(
  p_obligation_id uuid,
  p_amount_delta numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_delta numeric;
  v_reason text;
  v_new_expected numeric;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then raise exception 'forbidden' using errcode = 'P0001'; end if;

  select * into v_ob from public.fee_obligations where id = p_obligation_id for update;
  if not found then raise exception 'obligation_not_found' using errcode = 'P0002'; end if;
  if v_ob.status <> 'active' then raise exception 'obligation_not_active' using errcode = 'P0001'; end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  v_delta := round(coalesce(p_amount_delta, 0), 2);
  if v_delta = 0 then raise exception 'invalid_adjustment' using errcode = 'P0001'; end if;

  select * into v_state from public._fee_obligation_state(v_ob.id);
  v_new_expected := round(v_state.total_expected + v_delta, 2);
  if v_new_expected < 0 or v_new_expected < v_state.total_paid - 0.005 then
    raise exception 'adjustment_below_paid' using errcode = 'P0001';
  end if;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;

  insert into public.fee_adjustments (obligation_id, student_id, amount_delta, reason, adjusted_by, adjusted_by_name)
  values (v_ob.id, v_ob.student_id, v_delta, v_reason, v_uid, v_actor);

  insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
  values ('adjustment_recorded', 'fee_obligation', v_ob.id, v_ob.student_id, v_uid, v_actor,
    'Adjustment ' || (case when v_delta > 0 then '+' else '' end) || v_delta::text || ' ' || v_ob.currency,
    jsonb_build_object('delta', v_delta, 'previousExpected', v_state.total_expected,
      'newExpected', v_new_expected, 'reason', v_reason));

  return public._fee_obligation_json(v_ob.id);
end;
$$;

-- ── Summaries ───────────────────────────────────────────────────────────────
create or replace function public.get_my_finance_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return public._fee_student_summary_json(v_uid);
end;
$$;

create or replace function public.get_student_finance_profile(p_student_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_is_staff boolean := false;
  v_profile public.profiles%rowtype;
  v_email text;
  v_name text;
  v_profile_json jsonb;
  v_obligations jsonb := '[]'::jsonb;
  v_payments jsonb := '[]'::jsonb;
  v_submissions jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  v_target := coalesce(p_student_id, v_uid);
  v_is_staff := public.has_permission('fees.view') or public.has_permission('fees.manage') or public.has_permission('payments.confirm');
  if v_target <> v_uid and not v_is_staff then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select * into v_profile from public.profiles where id = v_target;
  if not found then raise exception 'student_not_found' using errcode = 'P0002'; end if;
  select u.email into v_email from auth.users u where u.id = v_target;
  v_name := coalesce(nullif(btrim(coalesce(v_profile.full_name, v_profile.name, '')), ''), 'Student');

  v_profile_json := jsonb_build_object(
    'id', v_profile.id,
    'studentNumber', coalesce(v_profile.account_number::text, ''),
    'name', v_name,
    'email', coalesce(v_email, v_profile.email, ''),
    'phone', coalesce(v_profile.phone, ''),
    'role', v_profile.role,
    'status', v_profile.status,
    'programmeIds', to_jsonb(public._student_active_program_ids(v_target)),
    'programmes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pr.id,
        'title', coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'),
        'fee', round(coalesce(pr.registration_fee, 0)::numeric, 2)
      ) order by pr.title, pr.name)
      from public.programs pr where pr.id = any(public._student_active_program_ids(v_target))
    ), '[]'::jsonb),
    'cohortIds', to_jsonb(coalesce(v_profile.cohort_ids, '{}'::uuid[]))
  );

  select coalesce(jsonb_agg(public._fee_obligation_json(o.id) order by c.sort_order, o.created_at), '[]'::jsonb)
  into v_obligations
  from public.fee_obligations o
  join public.fee_categories c on c.id = o.category_id
  where o.student_id = v_target and o.status = 'active';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ft.id,
    'obligationId', ft.obligation_id,
    'obligationNumber', o.obligation_number,
    'categoryName', ft.category,
    'paymentStage', ft.payment_stage,
    'amount', ft.amount,
    'creditAmount', ft.credit_amount,
    'currency', ft.currency,
    'tenderedAmount', ft.tendered_amount,
    'tenderedCurrency', ft.tendered_currency,
    'programmeNames', ft.programme_names,
    'activity', ft.activity,
    'method', ft.method,
    'reference', ft.reference,
    'provider', ft.provider,
    'providerReference', ft.provider_reference,
    'source', ft.source,
    'verified', true,
    'verifiedByName', ft.verified_by_name,
    'verifiedAt', ft.verified_at,
    'transactionDate', ft.transaction_date,
    'offlineReason', ft.offline_reason,
    'createdAt', ft.created_at,
    'receiptId', r.id,
    'receiptNumber', r.receipt_number,
    'receiptEmailStatus', (
      select e.status from public.email_outbox e
      where e.document_type = 'receipt' and e.document_id = r.id
      order by e.created_at desc limit 1
    )
  ) order by ft.transaction_date desc, ft.created_at desc), '[]'::jsonb)
  into v_payments
  from public.fee_transactions ft
  join public.fee_obligations o on o.id = ft.obligation_id
  left join public.finance_receipts r on r.fee_transaction_id = ft.id
  where ft.student_id = v_target;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id,
    'obligationId', ps.obligation_id,
    'category', ps.category,
    'paymentStage', ps.payment_stage,
    'amount', ps.amount,
    'currency', ps.currency,
    'provider', ps.provider,
    'transactionReference', ps.transaction_reference,
    'providerStatus', ps.provider_status,
    'providerVerified', ps.provider_verified,
    'providerError', ps.provider_error,
    'initiatedOnline', ps.initiated_online,
    'paidOn', ps.paid_on,
    'status', ps.status,
    'reviewNote', ps.review_note,
    'receiptNumber', ps.receipt_number,
    'createdAt', ps.created_at
  ) order by ps.created_at desc), '[]'::jsonb)
  into v_submissions
  from public.payment_submissions ps
  where ps.student_id = v_target;

  return jsonb_build_object(
    'student', v_profile_json,
    'summary', public._fee_student_summary_json(v_target),
    'obligations', v_obligations,
    'payments', v_payments,
    'submissions', v_submissions
  );
end;
$$;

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
  v_outstanding numeric := 0;
  v_fully integer := 0;
  v_partial integer := 0;
  v_unpaid integer := 0;
  v_revenue jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('fees.view') or public.has_permission('fees.manage')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(round(amount, 2)), 0),
    count(*)::int,
    coalesce(sum(round(amount, 2)) filter (where transaction_date >= date_trunc('year', current_date)::date), 0)
  into v_collected, v_tx, v_cycle
  from public.fee_transactions;

  select count(*)::int into v_invoices from public.finance_invoices;
  select count(*)::int into v_receipts from public.finance_receipts;

  select count(*)::int into v_failed
  from public.email_outbox
  where template in ('finance_invoice', 'finance_receipt') and status in ('failed', 'skipped');

  with obs as (
    select o.id, o.student_id,
      (s.total_expected / o.exchange_rate)::numeric as expected_usd,
      (s.balance / o.exchange_rate)::numeric as balance_usd
    from public.fee_obligations o
    cross join lateral public._fee_obligation_state(o.id) s
    where o.status = 'active'
  ),
  per_student as (
    select student_id, sum(expected_usd) expected_usd, sum(balance_usd) balance_usd
    from obs group by student_id
  ),
  paid_per_student as (
    select student_id, coalesce(sum(amount), 0) paid
    from public.fee_transactions group by student_id
  ),
  st as (
    select ps.student_id, ps.expected_usd, ps.balance_usd, coalesce(pp.paid, 0) paid
    from per_student ps
    left join paid_per_student pp on pp.student_id = ps.student_id
  )
  select
    coalesce(sum(expected_usd), 0),
    coalesce(sum(balance_usd), 0),
    count(*) filter (where expected_usd > 0 and paid >= expected_usd - 0.005)::int,
    count(*) filter (where expected_usd > 0 and paid > 0 and paid < expected_usd - 0.005)::int,
    count(*) filter (where expected_usd > 0 and paid <= 0)::int
  into v_expected, v_outstanding, v_fully, v_partial, v_unpaid
  from st;

  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'value', value) order by rank, name), '[]'::jsonb)
  into v_revenue
  from (
    select
      ft.category as name,
      round(sum(round(ft.amount, 2)), 2) as value,
      coalesce(min(c.sort_order), 99) as rank
    from public.fee_transactions ft
    left join public.fee_categories c on c.id = ft.category_id
    group by ft.category
  ) x
  where value > 0;

  return jsonb_build_object(
    'totalCollected', round(v_collected, 2),
    'totalExpected', round(v_expected, 2),
    'totalOutstanding', round(v_outstanding, 2),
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
  v_total_outstanding numeric := 0;
  v_tx integer := 0;
  v_cycle numeric := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (
    public.has_permission('fees.view')
    or public.has_permission('fees.manage')
    or public.has_permission('reports.manage')
    or public.has_permission('academic_plans.manage')
    or public.has_permission('programs.manage')
    or public.has_permission('cohorts.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.status = 'Active'
        and p.role in ('Super Admin', 'School Admin', 'Director of Education', 'Registrar', 'Finance Officer', 'Research Officer')
    )
  ) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(round(ft.amount, 2)), 0),
    count(*)::int,
    coalesce(sum(round(ft.amount, 2)) filter (where ft.transaction_date >= date_trunc('year', current_date)::date), 0)
  into v_total_collected, v_tx, v_cycle
  from public.fee_transactions ft;

  with reg as (
    select
      o.id, o.student_id, o.programme_details, o.exchange_rate,
      (s.total_expected / o.exchange_rate)::numeric as expected_usd,
      coalesce((select sum(ft.amount) from public.fee_transactions ft where ft.obligation_id = o.id), 0) as paid_usd,
      (s.balance / o.exchange_rate)::numeric as balance_usd
    from public.fee_obligations o
    join public.fee_categories c on c.id = o.category_id
    cross join lateral public._fee_obligation_state(o.id) s
    where c.code = 'registration_fee' and o.status = 'active'
  ),
  reg_totals as (
    select coalesce(sum(expected_usd), 0) expected, coalesce(sum(balance_usd), 0) balance from reg
  ),
  progs as (
    select
      r.id as obligation_id, r.student_id,
      (p ->> 'id')::uuid as program_id,
      coalesce((p ->> 'fee')::numeric, 0) as fee,
      r.expected_usd, r.paid_usd
    from reg r
    cross join lateral jsonb_array_elements(coalesce(r.programme_details, '[]'::jsonb)) p
    where p ? 'id'
  ),
  with_tot as (
    select *, sum(fee) over (partition by obligation_id) as total_fee from progs
  ),
  prog_rows as (
    select
      program_id,
      count(distinct student_id)::int as students,
      sum(case when total_fee > 0 then expected_usd * fee / total_fee else 0 end) as expected,
      sum(case when total_fee > 0 then least(paid_usd, expected_usd) * fee / total_fee else 0 end) as collected
    from with_tot
    group by program_id
  )
  select
    (select expected from reg_totals),
    (select balance from reg_totals),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'programId', pr.id,
        'title', pr.title,
        'registrationFee', round(coalesce(pr.registration_fee, 0)::numeric, 2),
        'students', r.students,
        'expected', round(r.expected, 2),
        'collected', round(r.collected, 2),
        'outstanding', round(greatest(r.expected - r.collected, 0), 2)
      ) order by pr.title)
      from prog_rows r
      join public.programs pr on pr.id = r.program_id
      where r.expected > 0 or r.collected > 0
    ), '[]'::jsonb)
  into v_total_expected, v_total_outstanding, v_rows;

  return jsonb_build_object(
    'totalExpected', round(v_total_expected, 2),
    'totalCollected', round(v_total_collected, 2),
    'totalOutstanding', round(v_total_outstanding, 2),
    'transactionsCount', v_tx,
    'thisCycle', round(v_cycle, 2),
    'programmes', v_rows
  );
end;
$$;

-- ── Payment submission (student reports a transfer or requests online pay) ──
create or replace function public.submit_payment(
  p_channel_id uuid,
  p_amount numeric,
  p_currency text,
  p_category text,
  p_payer_phone text,
  p_transaction_reference text,
  p_paid_on date,
  p_note text,
  p_obligation_id uuid default null,
  p_payment_stage text default null,
  p_invoice_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reference text;
  v_provider text;
  v_submission_id uuid;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_phone text;
  v_phone_digits text;
  v_note text;
  v_currency text;
  v_amount numeric;
  v_stage text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('payments.submit') then raise exception 'forbidden' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'Active') then
    raise exception 'active_account_required' using errcode = 'P0001';
  end if;

  if p_obligation_id is null then raise exception 'obligation_required' using errcode = 'P0001'; end if;
  select * into v_ob from public.fee_obligations
    where id = p_obligation_id and student_id = auth.uid() and status = 'active' for update;
  if not found then raise exception 'obligation_not_found' using errcode = 'P0002'; end if;

  if btrim(coalesce(p_category, '')) <> '' and btrim(p_category) <> v_ob.category_name then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;

  v_stage := coalesce(p_payment_stage, '');
  if v_stage not in ('1st Payment', '2nd Payment') then
    raise exception 'stage_required' using errcode = 'P0001';
  end if;

  if p_channel_id is null then raise exception 'channel_required' using errcode = 'P0001'; end if;
  select provider into v_provider from public.payment_channels
    where id = p_channel_id and active;
  if v_provider is null then raise exception 'channel_not_found' using errcode = 'P0002'; end if;
  if not (p_channel_id = any(coalesce(v_ob.allowed_channel_ids, '{}'::uuid[]))) then
    raise exception 'channel_not_allowed' using errcode = 'P0001';
  end if;

  if coalesce(p_currency, '') not in ('USD', 'LRD') then raise exception 'invalid_currency' using errcode = 'P0001'; end if;
  v_currency := upper(p_currency);
  if v_ob.currency = 'LRD' and v_currency <> 'LRD' then
    raise exception 'currency_mismatch' using errcode = 'P0001';
  end if;
  v_amount := round(coalesce(p_amount, 0), 2);
  if v_amount <= 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
  if p_paid_on is null then raise exception 'paid_on_required' using errcode = 'P0001'; end if;
  if p_paid_on > current_date then raise exception 'invalid_paid_on' using errcode = 'P0001'; end if;

  v_phone := btrim(coalesce(p_payer_phone, ''));
  v_phone_digits := regexp_replace(v_phone, '[[:space:]-]', '', 'g');
  if v_phone_digits !~ '^\+?[0-9]{7,15}$' then
    raise exception 'invalid_payer_phone' using errcode = 'P0001';
  end if;

  v_note := coalesce(p_note, '');
  if length(v_note) > 500 then raise exception 'note_too_long' using errcode = 'P0001'; end if;

  v_reference := upper(btrim(coalesce(p_transaction_reference, '')));
  if length(v_reference) < 4 or length(v_reference) > 64 then
    raise exception 'invalid_transaction_reference' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.payment_submissions where transaction_reference = v_reference and status <> 'rejected')
     or exists (select 1 from public.fee_transactions where upper(reference) = v_reference) then
    raise exception 'payment_reference_used' using errcode = 'P0001';
  end if;

  select * into v_state from public._fee_obligation_state(v_ob.id);
  if v_state.balance <= 0.005 then
    raise exception 'obligation_already_paid' using errcode = 'P0001';
  end if;

  if v_stage = '2nd Payment' then
    if v_state.first_paid < v_state.first_target - 0.005 then
      raise exception 'first_payment_required' using errcode = 'P0001';
    end if;
    if current_date < v_ob.second_available_on then
      raise exception 'stage_not_available' using errcode = 'P0001';
    end if;
    if v_currency = v_ob.currency and v_amount > v_state.balance + 0.005 then
      raise exception 'amount_exceeds_balance' using errcode = 'P0001';
    end if;
  else
    if v_state.total_paid > 0 then
      if v_state.first_paid >= v_state.first_target - 0.005 then
        raise exception 'stage_complete' using errcode = 'P0001';
      end if;
      if v_currency = v_ob.currency and v_amount > (v_state.first_target - v_state.first_paid) + 0.005 then
        raise exception 'invalid_stage_amount' using errcode = 'P0001';
      end if;
    else
      if v_currency = v_ob.currency then
        if v_amount > v_state.balance + 0.005 then
          raise exception 'amount_exceeds_balance' using errcode = 'P0001';
        end if;
        if v_amount > v_state.first_target + 0.005 and v_amount < v_state.total_expected - 0.005 then
          raise exception 'invalid_stage_amount' using errcode = 'P0001';
        end if;
      end if;
    end if;
  end if;

  if p_invoice_id is not null and not exists (
    select 1 from public.finance_invoices i
    where i.id = p_invoice_id and i.student_id = auth.uid() and i.cancelled_at is null
      and i.obligation_ids @> array[v_ob.id]
  ) then
    raise exception 'invoice_not_found' using errcode = 'P0001';
  end if;

  insert into public.payment_submissions (
    student_id, channel_id, provider, amount, currency, category,
    payer_phone, transaction_reference, paid_on, note,
    obligation_id, category_id, payment_stage, invoice_id, programme_names, activity
  ) values (
    auth.uid(), p_channel_id, v_provider, v_amount, v_currency, v_ob.category_name,
    v_phone, v_reference, p_paid_on, v_note,
    v_ob.id, v_ob.category_id, v_stage, p_invoice_id, v_ob.programme_names, v_ob.activity
  ) returning id into v_submission_id;

  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
  select p.id, 'payment_submitted', 'New mobile money payment reported',
    'A ' || v_provider || ' payment of ' || v_currency || ' ' || v_amount::text
      || ' for ' || v_ob.category_name || ' was reported for review.',
    'payment_submission', v_submission_id
  from public.profiles p
  where p.status = 'Active'
    and (p.role = 'Super Admin' or exists (
      select 1 from public.role_permissions rp where rp.role = p.role and rp.permission = 'payments.confirm'
    ));

  return v_submission_id;
exception when unique_violation then
  raise exception 'payment_reference_used' using errcode = 'P0001';
end;
$$;

-- ── Review a payment submission (server verification rules) ─────────────────
create or replace function public.review_payment(
  p_submission_id uuid,
  p_decision text,
  p_note text,
  p_ledger_amount_usd numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_sub public.payment_submissions%rowtype;
  v_ob public.fee_obligations%rowtype;
  v_state record;
  v_method text;
  v_fee_id uuid;
  v_receipt_id uuid;
  v_receipt text;
  v_ledger numeric(12,2);
  v_credit numeric(12,2);
  v_reference text;
  v_ref_used boolean := false;
  v_student_email text;
  v_student_name text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('payments.confirm') then raise exception 'forbidden' using errcode = 'P0001'; end if;
  if coalesce(p_decision, '') not in ('confirm', 'reject') then raise exception 'invalid_decision' using errcode = 'P0001'; end if;
  if p_decision = 'reject' and length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'rejection_note_required' using errcode = 'P0001';
  end if;

  select * into v_sub from public.payment_submissions where id = p_submission_id for update;
  if v_sub.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if v_sub.status <> 'pending' then raise exception 'payment_not_pending' using errcode = 'P0001'; end if;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_student_email, v_student_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = v_sub.student_id;

  if p_decision = 'confirm' then
    if v_sub.obligation_id is null then raise exception 'obligation_required' using errcode = 'P0001'; end if;
    if v_sub.payment_stage is null then raise exception 'stage_required' using errcode = 'P0001'; end if;
    if v_sub.initiated_online and not v_sub.provider_verified then
      raise exception 'provider_verification_required' using errcode = 'P0001';
    end if;
    if upper(coalesce(v_sub.provider_status, '')) in ('FAILED', 'EXPIRED', 'CANCELED', 'CANCELLED') then
      raise exception 'payment_failed' using errcode = 'P0001';
    end if;

    select * into v_ob from public.fee_obligations where id = v_sub.obligation_id for update;
    if not found then raise exception 'obligation_not_found' using errcode = 'P0002'; end if;
    if v_ob.student_id <> v_sub.student_id then raise exception 'obligation_mismatch' using errcode = 'P0001'; end if;
    if v_ob.currency = 'LRD' and v_sub.currency <> 'LRD' then raise exception 'currency_mismatch' using errcode = 'P0001'; end if;

    if v_sub.currency = 'USD' then
      v_ledger := round(v_sub.amount, 2);
    else
      if p_ledger_amount_usd is null or p_ledger_amount_usd <= 0 then
        raise exception 'ledger_amount_required' using errcode = 'P0001';
      end if;
      v_ledger := round(p_ledger_amount_usd, 2);
    end if;
    if v_ledger <= 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
    v_credit := case when v_ob.currency = 'LRD' then round(v_sub.amount, 2) else v_ledger end;

    select * into v_state from public._fee_obligation_state(v_ob.id);
    if v_state.balance <= 0.005 then raise exception 'obligation_already_paid' using errcode = 'P0001'; end if;
    if v_credit > v_state.balance + 0.005 then raise exception 'amount_exceeds_balance' using errcode = 'P0001'; end if;

    if v_sub.payment_stage = '2nd Payment' then
      if v_state.first_paid < v_state.first_target - 0.005 then
        raise exception 'first_payment_required' using errcode = 'P0001';
      end if;
      if current_date < v_ob.second_available_on then
        raise exception 'stage_not_available' using errcode = 'P0001';
      end if;
    else
      if v_state.total_paid > 0 then
        if v_state.first_paid >= v_state.first_target - 0.005 then
          raise exception 'stage_complete' using errcode = 'P0001';
        end if;
        if v_credit > (v_state.first_target - v_state.first_paid) + 0.005 then
          raise exception 'invalid_stage_amount' using errcode = 'P0001';
        end if;
      else
        if v_credit > v_state.first_target + 0.005 and v_credit < v_state.total_expected - 0.005 then
          raise exception 'invalid_stage_amount' using errcode = 'P0001';
        end if;
      end if;
    end if;

    v_method := case v_sub.provider
      when 'mtn_momo' then 'MTN MoMo'
      when 'orange_money' then 'Orange Money'
      when 'stripe' then 'Card (Stripe)'
      else v_sub.provider
    end;
    v_reference := v_sub.transaction_reference;
    if v_sub.currency = 'LRD' then
      v_reference := v_sub.transaction_reference || ' (LRD ' || v_sub.amount::text || ')';
    end if;

    select exists(select 1 from public.fee_transactions where upper(reference) = upper(v_reference))
    into v_ref_used;
    if v_ref_used then raise exception 'payment_reference_used' using errcode = 'P0001'; end if;

    perform set_config('aoh.receipt_submission_id', v_sub.id::text, true);
    begin
      insert into public.fee_transactions (
        student_id, obligation_id, category_id, category, amount, credit_amount, currency,
        payment_stage, transaction_date, method, reference, notes, created_by,
        programme_names, activity, provider, provider_reference, source,
        verified_by, verified_by_name, verified_at, offline_reason,
        tendered_amount, tendered_currency
      ) values (
        v_sub.student_id, v_ob.id, v_ob.category_id, v_ob.category_name, v_ledger, v_credit, v_ob.currency,
        v_sub.payment_stage, v_sub.paid_on, v_method, v_reference, coalesce(p_note, ''), v_uid,
        v_ob.programme_names, v_ob.activity, v_sub.provider, v_sub.transaction_reference,
        case when v_sub.initiated_online then 'online' else 'manual_offline' end,
        v_uid, v_actor, now(), '',
        v_sub.amount, v_sub.currency
      ) returning id into v_fee_id;
    exception when unique_violation then
      perform set_config('aoh.receipt_submission_id', '', true);
      raise exception 'payment_reference_used' using errcode = 'P0001';
    end;
    perform set_config('aoh.receipt_submission_id', '', true);

    select r.id, r.receipt_number into v_receipt_id, v_receipt
    from public.finance_receipts r where r.fee_transaction_id = v_fee_id limit 1;
    if v_receipt is null then raise exception 'receipt_not_created' using errcode = 'P0001'; end if;

    update public.payment_submissions
      set status = 'confirmed', reviewed_by = v_uid, reviewed_at = now(),
          review_note = coalesce(p_note, ''), fee_transaction_id = v_fee_id,
          receipt_number = v_receipt, ledger_amount_usd = v_ledger,
          category = v_ob.category_name, category_id = v_ob.category_id,
          programme_names = v_ob.programme_names, activity = v_ob.activity
      where id = p_submission_id;

    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (
      v_sub.student_id, 'payment_confirmed', 'Payment confirmed',
      'Your ' || v_method || ' payment of ' || v_sub.currency || ' ' || v_sub.amount::text
        || ' for ' || v_ob.category_name || ' was confirmed. Receipt ' || v_receipt || '.',
      'payment_submission', p_submission_id
    );

    insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
    values ('payment_verified', 'fee_transaction', v_fee_id, v_sub.student_id, v_uid, v_actor,
      'Verified ' || v_ob.category_name || ' ' || v_sub.payment_stage || ' payment',
      jsonb_build_object('submissionId', p_submission_id, 'amountUsd', v_ledger, 'creditAmount', v_credit,
        'currency', v_ob.currency, 'stage', v_sub.payment_stage, 'method', v_method,
        'reference', v_sub.transaction_reference, 'receipt', v_receipt, 'providerVerified', v_sub.provider_verified));

    return jsonb_build_object(
      'id', p_submission_id, 'status', 'confirmed', 'receipt_number', v_receipt,
      'receipt_id', v_receipt_id, 'fee_transaction_id', v_fee_id,
      'obligation_id', v_ob.id, 'payment_stage', v_sub.payment_stage,
      'amount_usd', v_ledger, 'credit_amount', v_credit, 'currency', v_ob.currency
    );
  else
    update public.payment_submissions
      set status = 'rejected', reviewed_by = v_uid, reviewed_at = now(), review_note = p_note
      where id = p_submission_id;

    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (
      v_sub.student_id, 'payment_rejected', 'Payment report was rejected',
      coalesce(nullif(p_note, ''), 'Your reported payment could not be confirmed.'),
      'payment_submission', p_submission_id
    );

    perform public.enqueue_email(
      v_student_email, v_student_name, 'payment_rejected',
      'Your Africa of Hope payment report needs attention',
      jsonb_build_object(
        'amount', v_sub.amount, 'currency', v_sub.currency, 'category', v_sub.category,
        'transaction_reference', v_sub.transaction_reference, 'review_note', p_note
      ),
      v_sub.student_id, 'payment_rejected:' || p_submission_id::text
    );

    insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
    values ('payment_rejected', 'payment_submission', p_submission_id, v_sub.student_id, v_uid, v_actor,
      'Payment report rejected', jsonb_build_object('reason', p_note, 'reference', v_sub.transaction_reference));

    return jsonb_build_object('id', p_submission_id, 'status', 'rejected', 'receipt_number', null);
  end if;
end;
$$;

-- ── Invoices from obligations ───────────────────────────────────────────────
create or replace function public.create_finance_invoice(
  p_student_id uuid,
  p_obligation_ids uuid[],
  p_due_date date default null,
  p_currency text default 'USD',
  p_discount numeric default 0,
  p_session_label text default '',
  p_notes text default '',
  p_exchange_rate numeric default null,
  p_allowed_channel_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then raise exception 'forbidden' using errcode = 'P0001'; end if;
  return public._create_finance_invoice_record(
    p_student_id, p_obligation_ids, p_due_date, p_currency, p_discount,
    p_session_label, p_notes, p_exchange_rate, p_allowed_channel_ids, v_uid
  );
end;
$$;

create or replace function public.cancel_finance_invoice(p_invoice_id uuid, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_invoice public.finance_invoices%rowtype;
  v_paid numeric := 0;
  v_actor text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then raise exception 'forbidden' using errcode = 'P0001'; end if;
  select * into v_invoice from public.finance_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found' using errcode = 'P0002'; end if;
  if v_invoice.cancelled_at is not null then
    return jsonb_build_object('id', v_invoice.id, 'status', 'CANCELLED');
  end if;

  select coalesce(a.paid, 0) into v_paid
  from public._finance_invoice_allocations(v_invoice.student_id, v_invoice.currency) a
  where a.invoice_id = v_invoice.id;
  if v_paid > 0 then raise exception 'invoice_has_payments' using errcode = 'P0001'; end if;

  update public.finance_invoices
  set cancelled_at = now(), cancelled_by = v_uid,
      cancel_reason = left(coalesce(p_reason, ''), 500), updated_at = now()
  where id = p_invoice_id;

  select coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Staff') into v_actor
  from public.profiles p where p.id = v_uid;
  insert into public.finance_audit_log (action, entity_type, entity_id, student_id, actor_id, actor_name, summary, details)
  values ('invoice_cancelled', 'finance_invoice', v_invoice.id, v_invoice.student_id, v_uid, v_actor,
    'Invoice ' || v_invoice.invoice_number || ' cancelled', jsonb_build_object('reason', p_reason));

  return jsonb_build_object('id', p_invoice_id, 'status', 'CANCELLED');
end;
$$;

create or replace function public.list_finance_invoices()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_can boolean := false;
  v_is_student boolean := false;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  v_can := public.has_permission('fees.view') or public.has_permission('fees.manage');
  select exists(select 1 from public.profiles where id = v_uid and role = 'Student') into v_is_student;
  if not v_can and not v_is_student then raise exception 'forbidden' using errcode = 'P0001'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t."createdAt" desc)
    from (
      select
        i.id,
        i.invoice_number as "invoiceNumber",
        i.student_id as "studentId",
        i.currency,
        i.issue_date as "issueDate",
        i.due_date as "dueDate",
        i.session_label as "sessionLabel",
        coalesce(i.student_snapshot ->> 'name', '') as "studentName",
        coalesce(i.student_snapshot ->> 'student_id', '') as "studentNumber",
        coalesce(i.student_snapshot ->> 'email', '') as "studentEmail",
        i.programme_names as "programmeNames",
        i.items,
        i.subtotal,
        i.discount,
        i.total,
        calc.paid,
        calc.balance,
        calc.status,
        i.notes,
        i.cancelled_at as "cancelledAt",
        i.cancel_reason as "cancelReason",
        i.created_at as "createdAt",
        to_jsonb(i.obligation_ids) as "obligationIds",
        to_jsonb(i.allowed_channel_ids) as "allowedChannelIds",
        (select e.status from public.email_outbox e
          where e.document_type = 'invoice' and e.document_id = i.id
          order by e.created_at desc limit 1) as "emailStatus",
        (select e.last_error from public.email_outbox e
          where e.document_type = 'invoice' and e.document_id = i.id
          order by e.created_at desc limit 1) as "emailError",
        (select e.id from public.email_outbox e
          where e.document_type = 'invoice' and e.document_id = i.id
          order by e.created_at desc limit 1) as "emailId"
      from public.finance_invoices i
      cross join lateral (
        select a.paid, a.balance, a.status
        from public._finance_invoice_allocations(i.student_id, i.currency) a
        where a.invoice_id = i.id
      ) calc
      where v_can or i.student_id = v_uid
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.list_finance_receipts()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_can boolean := false;
  v_is_student boolean := false;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  v_can := public.has_permission('fees.view') or public.has_permission('fees.manage');
  select exists(select 1 from public.profiles where id = v_uid and role = 'Student') into v_is_student;
  if not v_can and not v_is_student then raise exception 'forbidden' using errcode = 'P0001'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t."createdAt" desc)
    from (
      select
        r.id,
        r.receipt_number as "receiptNumber",
        r.student_id as "studentId",
        r.currency,
        r.paid_on as "paidOn",
        r.created_at::date as "issueDate",
        r.category,
        r.payment_stage as "paymentStage",
        r.obligation_number as "obligationNumber",
        r.activity,
        r.method,
        r.reference,
        r.amount,
        r.amount_usd as "amountUsd",
        coalesce(r.student_snapshot ->> 'name', '') as "studentName",
        coalesce(r.student_snapshot ->> 'student_id', '') as "studentNumber",
        coalesce(r.student_snapshot ->> 'email', '') as "studentEmail",
        r.programme_names as "programmeNames",
        r.total_fees as "totalFees",
        r.previous_payments as "previousPayments",
        r.paid_to_date as "paidToDate",
        r.balance_after as "balanceAfter",
        r.payment_status as "paymentStatus",
        r.created_at as "createdAt",
        (select e.status from public.email_outbox e
          where e.document_type = 'receipt' and e.document_id = r.id
          order by e.created_at desc limit 1) as "emailStatus",
        (select e.last_error from public.email_outbox e
          where e.document_type = 'receipt' and e.document_id = r.id
          order by e.created_at desc limit 1) as "emailError",
        (select e.id from public.email_outbox e
          where e.document_type = 'receipt' and e.document_id = r.id
          order by e.created_at desc limit 1) as "emailId"
      from public.finance_receipts r
      where v_can or r.student_id = v_uid
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ── Admin financial register (one consolidated row per student) ─────────────
create or replace function public.get_finance_register()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_students jsonb := '[]'::jsonb;
  v_payments jsonb := '[]'::jsonb;
  v_pending jsonb := '[]'::jsonb;
  v_failed jsonb := '[]'::jsonb;
  v_categories jsonb := '[]'::jsonb;
  v_summary jsonb := '{}'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('fees.view') or public.has_permission('fees.manage') or public.has_permission('payments.confirm')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  v_categories := public.get_fee_categories();

  select coalesce(jsonb_agg(row_json order by name), '[]'::jsonb)
  into v_students
  from (
    select
      jsonb_build_object(
        'studentId', p.id,
        'studentNumber', coalesce(p.account_number::text, ''),
        'name', coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Student'),
        'email', coalesce(u.email, p.email, ''),
        'phone', coalesce(p.phone, ''),
        'studentStatus', p.status,
        'programmes', coalesce((
          select coalesce(string_agg(coalesce(nullif(btrim(pr.title), ''), nullif(btrim(pr.name), ''), 'Programme'), ', ' order by pr.title, pr.name), '')
          from public.programs pr where pr.id = any(public._student_active_program_ids(p.id))
        ), ''),
        'feesType', coalesce(ob.fees_type, ''),
        'totalFees', round(coalesce(ob.expected_usd, 0), 2),
        'firstPayment', round(coalesce(pay.first_paid, 0), 2),
        'secondPayment', round(coalesce(pay.second_paid, 0), 2),
        'totalPaid', round(coalesce(pay.total_paid, 0), 2),
        'balance', round(coalesce(ob.balance_usd, 0), 2),
        'currency', 'USD',
        'status', case
          when coalesce(ob.expected_usd, 0) <= 0 then 'No Fees'
          when coalesce(ob.balance_usd, 0) <= 0.005 then 'Fully Paid'
          when coalesce(pay.total_paid, 0) > 0 then 'Partially Paid'
          else 'Unpaid'
        end,
        'obligations', coalesce((
          select jsonb_agg(public._fee_obligation_json(o.id) order by c.sort_order, o.created_at)
          from public.fee_obligations o
          join public.fee_categories c on c.id = o.category_id
          where o.student_id = p.id and o.status = 'active'
        ), '[]'::jsonb),
        'paymentsCount', coalesce(pay.txn_count, 0)
      ) as row_json,
      coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Student') as name
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join lateral (
      select
        count(*)::int as obligations_count,
        coalesce(sum(s.total_expected / o.exchange_rate), 0) as expected_usd,
        coalesce(sum(s.balance / o.exchange_rate), 0) as balance_usd,
        coalesce(string_agg(distinct o.category_name, ', '), '') as fees_type
      from public.fee_obligations o
      cross join lateral public._fee_obligation_state(o.id) s
      where o.student_id = p.id and o.status = 'active'
    ) ob on true
    left join lateral (
      select
        coalesce(sum(ft.amount), 0) as total_paid,
        coalesce(sum(ft.amount) filter (where ft.payment_stage = '1st Payment'), 0) as first_paid,
        coalesce(sum(ft.amount) filter (where ft.payment_stage = '2nd Payment'), 0) as second_paid,
        count(*)::int as txn_count
      from public.fee_transactions ft where ft.student_id = p.id
    ) pay on true
    where p.role = 'Student'
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ft.id,
    'receiptId', r.id,
    'receiptNumber', r.receipt_number,
    'receiptEmailStatus', (
      select e.status from public.email_outbox e
      where e.document_type = 'receipt' and e.document_id = r.id
      order by e.created_at desc limit 1
    ),
    'studentId', ft.student_id,
    'studentNumber', coalesce(p.account_number::text, ''),
    'studentName', coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Student'),
    'obligationId', ft.obligation_id,
    'obligationNumber', o.obligation_number,
    'categoryId', ft.category_id,
    'categoryName', ft.category,
    'paymentStage', ft.payment_stage,
    'amount', ft.amount,
    'creditAmount', ft.credit_amount,
    'currency', ft.currency,
    'tenderedAmount', ft.tendered_amount,
    'tenderedCurrency', ft.tendered_currency,
    'programmeNames', ft.programme_names,
    'activity', ft.activity,
    'method', ft.method,
    'reference', ft.reference,
    'provider', ft.provider,
    'providerReference', ft.provider_reference,
    'source', ft.source,
    'verified', true,
    'verifiedByName', ft.verified_by_name,
    'verifiedAt', ft.verified_at,
    'transactionDate', ft.transaction_date,
    'offlineReason', ft.offline_reason,
    'createdAt', ft.created_at
  ) order by ft.transaction_date desc, ft.created_at desc), '[]'::jsonb)
  into v_payments
  from public.fee_transactions ft
  join public.profiles p on p.id = ft.student_id
  join public.fee_obligations o on o.id = ft.obligation_id
  left join public.finance_receipts r on r.fee_transaction_id = ft.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id,
    'studentId', ps.student_id,
    'studentNumber', coalesce(p.account_number::text, ''),
    'studentName', coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Student'),
    'obligationId', ps.obligation_id,
    'obligationNumber', o.obligation_number,
    'categoryName', coalesce(o.category_name, ps.category),
    'paymentStage', ps.payment_stage,
    'amount', ps.amount,
    'currency', ps.currency,
    'provider', ps.provider,
    'transactionReference', ps.transaction_reference,
    'externalReference', ps.external_reference,
    'providerStatus', ps.provider_status,
    'providerVerified', ps.provider_verified,
    'providerError', ps.provider_error,
    'initiatedOnline', ps.initiated_online,
    'paidOn', ps.paid_on,
    'status', ps.status,
    'reviewNote', ps.review_note,
    'reviewedByName', coalesce(nullif(btrim(coalesce(rv.full_name, rv.name, '')), ''), ''),
    'reviewedAt', ps.reviewed_at,
    'invoiceId', ps.invoice_id,
    'createdAt', ps.created_at
  ) order by ps.created_at desc), '[]'::jsonb)
  into v_pending
  from public.payment_submissions ps
  join public.profiles p on p.id = ps.student_id
  left join public.fee_obligations o on o.id = ps.obligation_id
  left join public.profiles rv on rv.id = ps.reviewed_by
  where ps.status = 'pending'
    and upper(coalesce(ps.provider_status, '')) not in ('FAILED', 'EXPIRED', 'CANCELED', 'CANCELLED');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id,
    'studentId', ps.student_id,
    'studentNumber', coalesce(p.account_number::text, ''),
    'studentName', coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), 'Student'),
    'obligationId', ps.obligation_id,
    'obligationNumber', o.obligation_number,
    'categoryName', coalesce(o.category_name, ps.category),
    'paymentStage', ps.payment_stage,
    'amount', ps.amount,
    'currency', ps.currency,
    'provider', ps.provider,
    'transactionReference', ps.transaction_reference,
    'externalReference', ps.external_reference,
    'providerStatus', ps.provider_status,
    'providerVerified', ps.provider_verified,
    'providerError', ps.provider_error,
    'initiatedOnline', ps.initiated_online,
    'paidOn', ps.paid_on,
    'status', ps.status,
    'reviewNote', ps.review_note,
    'reviewedByName', coalesce(nullif(btrim(coalesce(rv.full_name, rv.name, '')), ''), ''),
    'reviewedAt', ps.reviewed_at,
    'createdAt', ps.created_at
  ) order by ps.created_at desc), '[]'::jsonb)
  into v_failed
  from public.payment_submissions ps
  join public.profiles p on p.id = ps.student_id
  left join public.fee_obligations o on o.id = ps.obligation_id
  left join public.profiles rv on rv.id = ps.reviewed_by
  where ps.status = 'rejected'
     or upper(coalesce(ps.provider_status, '')) in ('FAILED', 'EXPIRED', 'CANCELED', 'CANCELLED');

  v_summary := public.get_staff_finance_summary()
    || jsonb_build_object('pendingCount', jsonb_array_length(v_pending), 'failedCount', jsonb_array_length(v_failed));

  return jsonb_build_object(
    'generatedAt', now(),
    'categories', v_categories,
    'summary', v_summary,
    'students', v_students,
    'payments', v_payments,
    'pending', v_pending,
    'failed', v_failed
  );
end;
$$;

create or replace function public.get_finance_audit(p_limit integer default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(500, coalesce(p_limit, 200)));
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('fees.view') or public.has_permission('fees.manage') or public.has_permission('payments.confirm')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id,
      'action', a.action,
      'entityType', a.entity_type,
      'entityId', a.entity_id,
      'studentId', a.student_id,
      'studentName', coalesce(nullif(btrim(coalesce(p.full_name, p.name, '')), ''), ''),
      'actorName', a.actor_name,
      'summary', a.summary,
      'details', a.details,
      'createdAt', a.created_at
    ) order by a.created_at desc)
    from (
      select * from public.finance_audit_log order by created_at desc limit v_limit
    ) a
    left join public.profiles p on p.id = a.student_id
  ), '[]'::jsonb);
end;
$$;

-- ── Triggers ────────────────────────────────────────────────────────────────
drop trigger if exists fee_transaction_guard on public.fee_transactions;
create trigger fee_transaction_guard
  before update or delete on public.fee_transactions
  for each row execute function public._fee_transaction_guard();

drop trigger if exists finance_invoice_guard on public.finance_invoices;
create trigger finance_invoice_guard
  before update or delete on public.finance_invoices
  for each row execute function public._finance_invoice_guard();

drop trigger if exists finance_receipt_guard on public.finance_receipts;
create trigger finance_receipt_guard
  before update or delete on public.finance_receipts
  for each row execute function public._finance_receipt_guard();

drop trigger if exists finance_receipt_for_fee on public.fee_transactions;
create trigger finance_receipt_for_fee
  after insert on public.fee_transactions
  for each row execute function public._finance_receipt_for_fee();

drop trigger if exists finance_auto_invoice_on_activation on public.profiles;
create trigger finance_auto_invoice_on_activation
  after insert or update of status, role, program_ids on public.profiles
  for each row execute function public._finance_auto_invoice_on_activation();

-- ── Backfill one Registration Fee obligation for every active student ───────
do $$
declare r record;
begin
  for r in select id from public.profiles where role = 'Student' and status = 'Active' order by id loop
    perform public._fee_sync_registration_obligation(r.id, false);
  end loop;
end;
$$;

-- ── Grants ──────────────────────────────────────────────────────────────────
revoke all on function public.get_fee_categories() from public, anon;
grant execute on function public.get_fee_categories() to authenticated, service_role;

revoke all on function public.save_fee_category(uuid, numeric, text, boolean, boolean, smallint, numeric, numeric, smallint, boolean, integer, text, integer) from public, anon;
grant execute on function public.save_fee_category(uuid, numeric, text, boolean, boolean, smallint, numeric, numeric, smallint, boolean, integer, text, integer) to authenticated, service_role;

revoke all on function public.assign_fee_obligation(uuid[], uuid, numeric, text, numeric, uuid[], uuid, text, date, integer, uuid[], text) from public, anon;
grant execute on function public.assign_fee_obligation(uuid[], uuid, numeric, text, numeric, uuid[], uuid, text, date, integer, uuid[], text) to authenticated, service_role;

revoke all on function public.record_offline_payment(uuid, numeric, text, text, text, date, text, text, numeric) from public, anon;
grant execute on function public.record_offline_payment(uuid, numeric, text, text, text, date, text, text, numeric) to authenticated, service_role;

revoke all on function public.add_fee_adjustment(uuid, numeric, text) from public, anon;
grant execute on function public.add_fee_adjustment(uuid, numeric, text) to authenticated, service_role;

revoke all on function public.get_my_finance_summary() from public, anon;
grant execute on function public.get_my_finance_summary() to authenticated, service_role;

revoke all on function public.get_student_finance_profile(uuid) from public, anon;
grant execute on function public.get_student_finance_profile(uuid) to authenticated, service_role;

revoke all on function public.get_staff_finance_summary() from public, anon;
grant execute on function public.get_staff_finance_summary() to authenticated, service_role;

revoke all on function public.get_academic_report_finance() from public, anon;
grant execute on function public.get_academic_report_finance() to authenticated, service_role;

revoke all on function public.submit_payment(uuid, numeric, text, text, text, text, date, text, uuid, text, uuid) from public, anon;
grant execute on function public.submit_payment(uuid, numeric, text, text, text, text, date, text, uuid, text, uuid) to authenticated, service_role;

revoke all on function public.review_payment(uuid, text, text, numeric) from public, anon;
grant execute on function public.review_payment(uuid, text, text, numeric) to authenticated, service_role;

revoke all on function public.create_finance_invoice(uuid, uuid[], date, text, numeric, text, text, numeric, uuid[]) from public, anon;
grant execute on function public.create_finance_invoice(uuid, uuid[], date, text, numeric, text, text, numeric, uuid[]) to authenticated, service_role;

revoke all on function public.cancel_finance_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_finance_invoice(uuid, text) to authenticated, service_role;

revoke all on function public.list_finance_invoices() from public, anon;
grant execute on function public.list_finance_invoices() to authenticated, service_role;

revoke all on function public.list_finance_receipts() from public, anon;
grant execute on function public.list_finance_receipts() to authenticated, service_role;

revoke all on function public.get_finance_register() from public, anon;
grant execute on function public.get_finance_register() to authenticated, service_role;

revoke all on function public.get_finance_audit(integer) from public, anon;
grant execute on function public.get_finance_audit(integer) to authenticated, service_role;

commit;
