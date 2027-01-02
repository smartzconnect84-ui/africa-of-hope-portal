-- AFRICA OF HOPE — finance documents follow-up fix (LRD accuracy).
-- 1. review_payment() inserts the USD ledger row before confirming the payment
--    submission. The receipt trigger receives the pending submission id via a
--    transaction-local setting, so LRD receipts keep the original LRD amount,
--    the correct submission link, and an LRD programme-fee total.
-- 2. LRD invoices convert USD programme fees with an explicit LRD-per-USD rate.
-- Apply after 20270102_finance_documents.sql.

create or replace function public._finance_receipt_for_fee()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sub public.payment_submissions%rowtype;
  v_snap jsonb;
  v_currency text;
  v_amount numeric;
  v_prev numeric := 0;
  v_total numeric := 0;
  v_paid numeric := 0;
  v_balance numeric := 0;
  v_status text;
  v_number text;
  v_id uuid;
  v_email text;
  v_name text;
  v_hint text;
begin
  if exists (select 1 from public.finance_receipts where fee_transaction_id = new.id) then
    return new;
  end if;

  select * into v_sub from public.payment_submissions
    where fee_transaction_id = new.id and status = 'confirmed' limit 1;

  -- review_payment() inserts the ledger row before confirming the submission.
  -- Read the submission id it passes through a transaction-local setting so LRD
  -- receipts keep the original LRD amount while the ledger row stays in USD.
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

  if v_sub.id is not null then
    v_currency := v_sub.currency;
    v_amount := v_sub.amount;
  else
    v_currency := 'USD';
    v_amount := new.amount;
  end if;

  v_snap := public._finance_student_snapshot(new.student_id);
  v_total := round(coalesce((v_snap ->> 'total_fees')::numeric, 0), 2);

  -- Programme fees are set in USD. For an LRD receipt, show the programme fees
  -- in LRD using the exchange rate implied by this verified payment, so every
  -- figure in the LRD summary uses LRD only. USD receipts keep the USD total.
  if v_currency = 'LRD' and v_amount > 0 and new.amount > 0 then
    v_total := round(v_total * (v_amount / new.amount), 2);
  end if;

  if v_currency = 'USD' then
    select coalesce(sum(amount), 0) into v_prev
    from public.fee_transactions where student_id = new.student_id and id <> new.id;
  else
    select coalesce(sum(amount), 0) into v_prev
    from public.payment_submissions
    where student_id = new.student_id and status = 'confirmed' and currency = 'LRD'
      and (v_sub.id is null or id <> v_sub.id);
  end if;

  v_paid := round(v_prev + v_amount, 2);
  v_balance := round(greatest(v_total - v_paid, 0), 2);
  if v_total <= 0 then
    v_status := 'PAYMENT RECEIVED';
  elsif v_balance <= 0 then
    v_status := 'FULL PAYMENT COMPLETED';
  else
    v_status := 'PARTIAL PAYMENT RECEIVED';
  end if;

  v_number := public._finance_next_receipt_number();

  insert into public.finance_receipts (
    receipt_number, student_id, fee_transaction_id, payment_submission_id,
    currency, amount, amount_usd, category, method, reference, paid_on,
    programme_names, student_snapshot, total_fees, previous_payments,
    paid_to_date, balance_after, payment_status, created_by
  ) values (
    v_number, new.student_id, new.id, v_sub.id,
    v_currency, round(v_amount, 2), round(new.amount, 2),
    coalesce(new.category, ''), coalesce(new.method, ''), coalesce(new.reference, ''),
    coalesce(new.transaction_date, current_date),
    coalesce(v_snap ->> 'programme', ''),
    jsonb_build_object(
      'name', v_snap ->> 'name',
      'student_id', v_snap ->> 'student_id',
      'email', v_snap ->> 'email',
      'programme', v_snap ->> 'programme'
    ),
    v_total, round(v_prev, 2), v_paid, v_balance, v_status, new.created_by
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

create or replace function public.review_payment(
  p_submission_id uuid, p_decision text, p_note text, p_ledger_amount_usd numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sub public.payment_submissions%rowtype;
  v_method text;
  v_fee_id uuid;
  v_receipt text;
  v_seq bigint;
  v_student_email text;
  v_student_name text;
  v_ledger_amount numeric(12, 2);
  v_fee_reference text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('payments.confirm') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if coalesce(p_decision, '') not in ('confirm', 'reject') then
    raise exception 'invalid_decision' using errcode = 'P0001';
  end if;
  if p_decision = 'reject' and length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'rejection_note_required' using errcode = 'P0001';
  end if;

  select * into v_sub from public.payment_submissions where id = p_submission_id for update;
  if v_sub.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if v_sub.status <> 'pending' then raise exception 'payment_not_pending' using errcode = 'P0001'; end if;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_student_email, v_student_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = v_sub.student_id;

  if p_decision = 'confirm' then
    v_method := case v_sub.provider
      when 'mtn_momo' then 'MTN MoMo'
      when 'orange_money' then 'Orange Money'
      else v_sub.provider
    end;

    if v_sub.currency = 'USD' then
      v_ledger_amount := v_sub.amount;
      v_fee_reference := v_sub.transaction_reference;
    else
      if p_ledger_amount_usd is null or p_ledger_amount_usd <= 0 then
        raise exception 'ledger_amount_required' using errcode = 'P0001';
      end if;
      v_ledger_amount := p_ledger_amount_usd;
      v_fee_reference := v_sub.transaction_reference || ' (LRD ' || v_sub.amount::text || ')';
    end if;

    -- Let the receipt trigger see the pending submission for this ledger row.
    perform set_config('aoh.receipt_submission_id', v_sub.id::text, true);

    insert into public.fee_transactions (student_id, category, amount, transaction_date, method, reference)
    values (v_sub.student_id, v_sub.category, v_ledger_amount, v_sub.paid_on, v_method, v_fee_reference)
    returning id into v_fee_id;

    perform set_config('aoh.receipt_submission_id', '', true);

    select fr.receipt_number into v_receipt
    from public.finance_receipts fr where fr.fee_transaction_id = v_fee_id limit 1;
    if v_receipt is null then
      v_seq := nextval('public.payment_receipt_seq');
      v_receipt := 'AOH-RCT-' || to_char(now(), 'YYYY') || '-'
        || lpad(v_seq::text, greatest(6, length(v_seq::text)), '0');
    end if;

    update public.payment_submissions
      set status = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now(),
          review_note = coalesce(p_note, ''), fee_transaction_id = v_fee_id, receipt_number = v_receipt,
          ledger_amount_usd = v_ledger_amount
      where id = p_submission_id;

    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (
      v_sub.student_id, 'payment_confirmed', 'Payment confirmed',
      'Your ' || v_method || ' payment of ' || v_sub.currency || ' ' || v_sub.amount::text
        || ' was confirmed. Receipt ' || v_receipt || '.',
      'payment_submission', p_submission_id
    );

    return jsonb_build_object('id', p_submission_id, 'status', 'confirmed', 'receipt_number', v_receipt);
  else
    update public.payment_submissions
      set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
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
      v_sub.student_id,
      'payment_rejected:' || p_submission_id::text
    );

    return jsonb_build_object('id', p_submission_id, 'status', 'rejected', 'receipt_number', null);
  end if;
end;
$$;

drop function if exists public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text);
drop function if exists public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, uuid);

create or replace function public._create_finance_invoice_record(
  p_student_id uuid,
  p_due_date date,
  p_currency text,
  p_extra_items jsonb,
  p_discount numeric,
  p_session_label text,
  p_notes text,
  p_exchange_rate numeric,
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
  v_prog jsonb;
  v_extra jsonb;
  v_item jsonb;
  v_desc text;
  v_qty integer;
  v_unit numeric;
  v_amount numeric;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric := 0;
  v_due date;
  v_number text;
  v_id uuid;
  v_email text;
  v_name text;
  v_queued boolean := false;
  v_ord integer := 0;
  v_rate numeric := null;
begin
  select * into v_student from public.profiles where id = p_student_id and role = 'Student';
  if not found then
    raise exception 'student_not_found' using errcode = 'P0001';
  end if;

  v_currency := upper(coalesce(nullif(btrim(p_currency), ''), 'USD'));
  if v_currency not in ('USD', 'LRD') then
    raise exception 'invalid_currency' using errcode = 'P0001';
  end if;

  v_due := coalesce(p_due_date, current_date + 14);
  v_snap := public._finance_student_snapshot(p_student_id);

  if v_currency = 'LRD' and p_exchange_rate is not null and p_exchange_rate > 0 and p_exchange_rate <= 1000000 then
    v_rate := round(p_exchange_rate, 6);
  end if;

  for v_prog in select value from jsonb_array_elements(coalesce(v_snap -> 'programmes', '[]'::jsonb)) loop
    v_unit := round(greatest(coalesce((v_prog ->> 'fee')::numeric, 0), 0), 2);
    if v_currency = 'LRD' and v_unit > 0 then
      if v_rate is null then
        raise exception 'exchange_rate_required' using errcode = 'P0001';
      end if;
      v_unit := round(v_unit * v_rate, 2);
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', coalesce(v_prog ->> 'title', 'Programme') || ' — registration package',
      'quantity', 1,
      'unit_amount', v_unit,
      'amount', v_unit
    ));
  end loop;

  if p_extra_items is not null and jsonb_typeof(p_extra_items) = 'array' then
    for v_extra in select value from jsonb_array_elements(p_extra_items) loop
      v_ord := v_ord + 1;
      exit when v_ord > 20;
      if jsonb_typeof(v_extra) <> 'object' then continue; end if;
      v_desc := left(btrim(coalesce(v_extra ->> 'description', '')), 160);
      if v_desc = '' then continue; end if;
      begin
        v_qty := greatest(1, least(999, coalesce((v_extra ->> 'quantity')::numeric, 1)::integer));
      exception when others then
        v_qty := 1;
      end;
      begin
        v_unit := round(coalesce((v_extra ->> 'unit_amount')::numeric, 0), 2);
      exception when others then
        v_unit := 0;
      end;
      if v_unit <= 0 or v_unit > 100000000 then continue; end if;
      v_amount := round(v_unit * v_qty, 2);
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', v_desc,
        'quantity', v_qty,
        'unit_amount', v_unit,
        'amount', v_amount
      ));
    end loop;
  end if;

  if jsonb_array_length(v_items) = 0 then
    raise exception 'invoice_has_no_items' using errcode = 'P0001';
  end if;

  select coalesce(sum((x ->> 'amount')::numeric), 0) into v_subtotal from jsonb_array_elements(v_items) x;
  v_subtotal := round(v_subtotal, 2);
  v_discount := round(greatest(least(coalesce(p_discount, 0), v_subtotal), 0), 2);
  v_total := round(greatest(v_subtotal - v_discount, 0), 2);

  v_number := public._finance_next_invoice_number();

  insert into public.finance_invoices (
    invoice_number, student_id, currency, issue_date, due_date, session_label,
    student_snapshot, programme_names, items, subtotal, discount, total, notes, created_by
  ) values (
    v_number, p_student_id, v_currency, current_date, v_due, left(btrim(coalesce(p_session_label, '')), 120),
    jsonb_build_object(
      'name', v_snap ->> 'name',
      'student_id', v_snap ->> 'student_id',
      'email', v_snap ->> 'email',
      'programme', v_snap ->> 'programme',
      'exchange_rate', case when v_currency = 'LRD' then v_rate else null end
    ),
    coalesce(v_snap ->> 'programme', ''),
    v_items, v_subtotal, v_discount, v_total, left(coalesce(p_notes, ''), 2000), p_created_by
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
    'email_queued', v_queued
  );
end;
$$;

create or replace function public.create_finance_invoice(
  p_student_id uuid,
  p_due_date date default null,
  p_currency text default 'USD',
  p_extra_items jsonb default '[]'::jsonb,
  p_discount numeric default 0,
  p_session_label text default '',
  p_notes text default '',
  p_exchange_rate numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return public._create_finance_invoice_record(
    p_student_id, p_due_date, p_currency, p_extra_items, p_discount,
    p_session_label, p_notes, p_exchange_rate, v_uid
  );
end;
$$;

revoke all on function public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, numeric, uuid) from public, anon, authenticated;
grant execute on function public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, numeric, uuid) to service_role;
revoke all on function public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text, numeric) from public, anon;
grant execute on function public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text, numeric) to authenticated, service_role;
