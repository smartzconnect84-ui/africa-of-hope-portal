-- AFRICA OF HOPE — Invoice, Receipt & Automatic Email system
-- Additive migration. Reuses fee_transactions (verified USD ledger),
-- payment_submissions (mobile money / card reports), review_payment(),
-- email_outbox and the existing Resend send-email worker.

-- ── Email delivery tracking columns (reuse email_outbox) ───────────────────
alter table public.email_outbox add column if not exists document_type text;
alter table public.email_outbox add column if not exists document_id uuid;
alter table public.email_outbox add column if not exists retry_count integer not null default 0;
alter table public.email_outbox add column if not exists delivered_at timestamptz;

alter table public.email_outbox drop constraint if exists email_outbox_status_check;
alter table public.email_outbox
  add constraint email_outbox_status_check
  check (status = any (array['queued','sending','retrying','sent','delivered','failed','skipped']));

create index if not exists email_outbox_document_idx
  on public.email_outbox (document_type, document_id, created_at desc);

-- ── Sequences and document tables ──────────────────────────────────────────
create sequence if not exists public.finance_invoice_seq as bigint start with 1 increment by 1;
create sequence if not exists public.finance_receipt_seq as bigint start with 1 increment by 1;

create table if not exists public.finance_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  student_id uuid not null references public.profiles(id) on delete restrict,
  currency text not null default 'USD' check (currency in ('USD','LRD')),
  issue_date date not null default current_date,
  due_date date not null default current_date,
  session_label text not null default '',
  student_snapshot jsonb not null default '{}'::jsonb,
  programme_names text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  notes text not null default '',
  pdf_path text,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete set null,
  cancel_reason text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  student_id uuid not null references public.profiles(id) on delete restrict,
  fee_transaction_id uuid unique references public.fee_transactions(id) on delete restrict,
  payment_submission_id uuid unique references public.payment_submissions(id) on delete set null,
  currency text not null check (currency in ('USD','LRD')),
  amount numeric(12,2) not null check (amount > 0),
  amount_usd numeric(12,2) not null check (amount_usd > 0),
  category text not null default '',
  method text not null default '',
  reference text not null default '',
  paid_on date not null default current_date,
  programme_names text not null default '',
  student_snapshot jsonb not null default '{}'::jsonb,
  total_fees numeric(12,2) not null default 0,
  previous_payments numeric(12,2) not null default 0,
  paid_to_date numeric(12,2) not null default 0,
  balance_after numeric(12,2) not null default 0,
  payment_status text not null default 'PAYMENT RECEIVED',
  pdf_path text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists finance_invoices_student_idx on public.finance_invoices (student_id, created_at desc);
create index if not exists finance_invoices_due_idx on public.finance_invoices (due_date);
create index if not exists finance_receipts_student_idx on public.finance_receipts (student_id, created_at desc);

-- ── Helpers ────────────────────────────────────────────────────────────────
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
      'address', 'Boystown Junction, Lower Margibi County, Liberia',
      'email', 'info@africaofhopelr.org',
      'phone', '+231 77 667 9963',
      'website', 'www.africaofhopelr.org'
    )
  );
$$;

create or replace function public._finance_student_snapshot(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_p public.profiles%rowtype;
  v_prog jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_names text := '';
  v_email text;
begin
  select * into v_p from public.profiles where id = p_student_id;
  if not found then return '{}'::jsonb; end if;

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
  where pr.id = any (coalesce(v_p.program_ids, '{}'::uuid[]));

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

create or replace function public._finance_next_invoice_number()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_seq bigint;
begin
  v_seq := nextval('public.finance_invoice_seq');
  return 'AOH-INV-' || to_char(now(), 'YYYY') || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

create or replace function public._finance_next_receipt_number()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_seq bigint;
begin
  v_seq := nextval('public.finance_receipt_seq');
  return 'AOH-RCT-' || to_char(now(), 'YYYY') || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

create or replace function public._notify_finance_staff(
  p_title text, p_body text, p_entity_type text, p_entity_id uuid
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
  select p.id, 'finance-email-failed', p_title, p_body, p_entity_type, p_entity_id
  from public.profiles p
  where p.status = 'Active'
    and (
      p.role = 'Super Admin'
      or exists (
        select 1 from public.role_permissions rp
        where rp.role = p.role and rp.permission in ('fees.manage', 'fees.view')
      )
    );
exception when others then
  null;
end;
$$;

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
      select p.paid,
        greatest(i.total - p.paid, 0)::numeric(12,2) as balance,
        case
          when i.cancelled_at is not null then 'CANCELLED'
          when p.paid >= i.total then 'PAID'
          when p.paid > 0 then 'PARTIALLY PAID'
          when i.due_date < current_date then 'OVERDUE'
          else 'UNPAID'
        end as status
      from (
        select case when i.currency = 'USD'
          then coalesce((select sum(ft.amount) from public.fee_transactions ft where ft.student_id = i.student_id), 0)
          else coalesce((select sum(ps.amount) from public.payment_submissions ps
                         where ps.student_id = i.student_id and ps.status = 'confirmed' and ps.currency = 'LRD'), 0)
        end::numeric(12,2) as paid
      ) p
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

-- ── Create invoice (internal + RPC) ────────────────────────────────────────
create or replace function public._create_finance_invoice_record(
  p_student_id uuid,
  p_due_date date,
  p_currency text,
  p_extra_items jsonb,
  p_discount numeric,
  p_session_label text,
  p_notes text,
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

  for v_prog in select value from jsonb_array_elements(coalesce(v_snap -> 'programmes', '[]'::jsonb)) loop
    v_unit := round(greatest(coalesce((v_prog ->> 'fee')::numeric, 0), 0), 2);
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
      'programme', v_snap ->> 'programme'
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
  p_notes text default ''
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
    p_session_label, p_notes, v_uid
  );
end;
$$;

create or replace function public.cancel_finance_invoice(p_invoice_id uuid, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_invoice public.finance_invoices%rowtype;
declare v_paid numeric := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select * into v_invoice from public.finance_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found' using errcode = 'P0002'; end if;
  if v_invoice.cancelled_at is not null then
    return jsonb_build_object('id', v_invoice.id, 'status', 'CANCELLED');
  end if;

  if v_invoice.currency = 'USD' then
    select coalesce(sum(amount), 0) into v_paid from public.fee_transactions where student_id = v_invoice.student_id;
  else
    select coalesce(sum(amount), 0) into v_paid from public.payment_submissions
      where student_id = v_invoice.student_id and status = 'confirmed' and currency = 'LRD';
  end if;
  if v_paid > 0 then
    raise exception 'invoice_has_payments' using errcode = 'P0001';
  end if;

  update public.finance_invoices
    set cancelled_at = now(), cancelled_by = auth.uid(),
        cancel_reason = left(coalesce(p_reason, ''), 500), updated_at = now()
    where id = p_invoice_id;
  return jsonb_build_object('id', p_invoice_id, 'status', 'CANCELLED');
end;
$$;

-- ── Receipt generation for every verified ledger payment ───────────────────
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
begin
  if exists (select 1 from public.finance_receipts where fee_transaction_id = new.id) then
    return new;
  end if;

  select * into v_sub from public.payment_submissions
    where fee_transaction_id = new.id and status = 'confirmed' limit 1;

  if v_sub.id is not null then
    v_currency := v_sub.currency;
    v_amount := v_sub.amount;
  else
    v_currency := 'USD';
    v_amount := new.amount;
  end if;

  v_snap := public._finance_student_snapshot(new.student_id);
  v_total := round(coalesce((v_snap ->> 'total_fees')::numeric, 0), 2);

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

-- ── Replace review_payment: keep confirmation flow, use the new receipt ─────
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

    insert into public.fee_transactions (student_id, category, amount, transaction_date, method, reference)
    values (v_sub.student_id, v_sub.category, v_ledger_amount, v_sub.paid_on, v_method, v_fee_reference)
    returning id into v_fee_id;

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

-- ── List RPCs (students see own records, finance staff see all) ─────────────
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
        select p.paid,
          greatest(i.total - p.paid, 0)::numeric(12,2) as balance,
          case
            when i.cancelled_at is not null then 'CANCELLED'
            when p.paid >= i.total then 'PAID'
            when p.paid > 0 then 'PARTIALLY PAID'
            when i.due_date < current_date then 'OVERDUE'
            else 'UNPAID'
          end as status
        from (
          select case when i.currency = 'USD'
            then coalesce((select sum(ft.amount) from public.fee_transactions ft where ft.student_id = i.student_id), 0)
            else coalesce((select sum(ps.amount) from public.payment_submissions ps
                           where ps.student_id = i.student_id and ps.status = 'confirmed' and ps.currency = 'LRD'), 0)
          end::numeric(12,2) as paid
        ) p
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

-- ── Resend / retry ──────────────────────────────────────────────────────────
create or replace function public.resend_finance_document(p_document_type text, p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_type text := lower(coalesce(p_document_type, ''));
  v_student uuid;
  v_number text;
  v_template text;
  v_subject text;
  v_email text;
  v_name text;
  v_payload jsonb;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_type = 'invoice' then
    select student_id, invoice_number into v_student, v_number
    from public.finance_invoices where id = p_document_id;
    v_template := 'finance_invoice';
    v_subject := 'Your Official AFRICA OF HOPE Invoice';
    v_payload := jsonb_build_object('invoice_id', p_document_id, 'invoice_number', v_number);
  elsif v_type = 'receipt' then
    select student_id, receipt_number into v_student, v_number
    from public.finance_receipts where id = p_document_id;
    v_template := 'finance_receipt';
    v_subject := 'Your AFRICA OF HOPE Payment Receipt';
    v_payload := jsonb_build_object('receipt_id', p_document_id, 'receipt_number', v_number);
  else
    raise exception 'invalid_document_type' using errcode = 'P0001';
  end if;

  if v_student is null then raise exception 'document_not_found' using errcode = 'P0002'; end if;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_email, v_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = v_student;

  if v_email is null or btrim(v_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    insert into public.email_outbox (
      to_email, to_name, template, subject, payload, status, last_error,
      related_user_id, dedupe_key, document_type, document_id
    ) values (
      '', coalesce(v_name, ''), v_template, v_subject, v_payload, 'failed',
      'missing_student_email', v_student,
      'finance_resend:' || v_type || ':' || p_document_id::text || ':' || gen_random_uuid()::text,
      v_type, p_document_id
    ) returning id into v_id;
    perform public._notify_finance_staff(
      'Document email not sent',
      coalesce(v_name, 'A student') || ' has no registered email address. ' || initcap(v_type) || ' ' || coalesce(v_number, '') || ' could not be emailed.',
      'finance_' || v_type, p_document_id
    );
    return jsonb_build_object('queued', false, 'email_id', v_id, 'error', 'missing_student_email');
  end if;

  insert into public.email_outbox (
    to_email, to_name, template, subject, payload, related_user_id,
    dedupe_key, document_type, document_id
  ) values (
    btrim(v_email), coalesce(v_name, ''), v_template, v_subject, v_payload, v_student,
    'finance_resend:' || v_type || ':' || p_document_id::text || ':' || gen_random_uuid()::text,
    v_type, p_document_id
  ) returning id into v_id;

  return jsonb_build_object('queued', true, 'email_id', v_id);
end;
$$;

create or replace function public.retry_finance_email(p_email_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_row public.email_outbox%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('fees.manage') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select * into v_row from public.email_outbox where id = p_email_id for update;
  if not found or v_row.template not in ('finance_invoice', 'finance_receipt') then
    raise exception 'email_not_found' using errcode = 'P0002';
  end if;
  if v_row.status not in ('failed', 'skipped') then
    return jsonb_build_object('queued', v_row.status = 'queued' or v_row.status = 'retrying');
  end if;
  if v_row.to_email is null or btrim(v_row.to_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'missing_student_email' using errcode = 'P0001';
  end if;
  update public.email_outbox
    set status = 'queued', attempts = 0, last_error = null, send_after = now(),
        retry_count = coalesce(retry_count, 0) + 1, updated_at = now()
    where id = p_email_id;
  return jsonb_build_object('queued', true);
end;
$$;

-- ── Immutability guards ─────────────────────────────────────────────────────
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
     or new.created_at is distinct from old.created_at then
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
     or new.created_at is distinct from old.created_at then
    raise exception 'financial_record_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ── Automatic invoice on student activation ─────────────────────────────────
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
     ) then
    if not exists (
      select 1 from public.finance_invoices where student_id = new.id and cancelled_at is null
    ) then
      begin
        perform public._create_finance_invoice_record(
          new.id, current_date + 14, 'USD', '[]'::jsonb, 0, 'Registration', '', null
        );
      exception when others then
        null;
      end;
    end if;
  end if;
  return new;
end;
$$;

-- ── Triggers ────────────────────────────────────────────────────────────────
drop trigger if exists finance_receipt_for_fee on public.fee_transactions;
create trigger finance_receipt_for_fee
  after insert on public.fee_transactions
  for each row execute function public._finance_receipt_for_fee();

drop trigger if exists finance_invoice_guard on public.finance_invoices;
create trigger finance_invoice_guard
  before update or delete on public.finance_invoices
  for each row execute function public._finance_invoice_guard();

drop trigger if exists finance_receipt_guard on public.finance_receipts;
create trigger finance_receipt_guard
  before update or delete on public.finance_receipts
  for each row execute function public._finance_receipt_guard();

drop trigger if exists finance_auto_invoice_on_activation on public.profiles;
create trigger finance_auto_invoice_on_activation
  after insert or update of status, role, program_ids on public.profiles
  for each row execute function public._finance_auto_invoice_on_activation();

-- ── RLS and permissions ─────────────────────────────────────────────────────
alter table public.finance_invoices enable row level security;
alter table public.finance_receipts enable row level security;

drop policy if exists finance_invoices_read on public.finance_invoices;
create policy finance_invoices_read on public.finance_invoices
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.has_permission('fees.view')
    or public.has_permission('fees.manage')
  );

drop policy if exists finance_receipts_read on public.finance_receipts;
create policy finance_receipts_read on public.finance_receipts
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.has_permission('fees.view')
    or public.has_permission('fees.manage')
  );

drop policy if exists email_outbox_read_finance on public.email_outbox;
create policy email_outbox_read_finance on public.email_outbox
  for select to authenticated
  using (public.has_permission('fees.manage'));

revoke all on table public.finance_invoices from anon, authenticated;
revoke all on table public.finance_receipts from anon, authenticated;
grant select on table public.finance_invoices to authenticated;
grant select on table public.finance_receipts to authenticated;
grant all on table public.finance_invoices to service_role;
grant all on table public.finance_receipts to service_role;
grant usage, select on sequence public.finance_invoice_seq to service_role;
grant usage, select on sequence public.finance_receipt_seq to service_role;

revoke all on function public._finance_document_context(text, uuid) from public, anon, authenticated;
grant execute on function public._finance_document_context(text, uuid) to service_role;
revoke all on function public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, uuid) from public, anon, authenticated;
grant execute on function public._create_finance_invoice_record(uuid, date, text, jsonb, numeric, text, text, uuid) to service_role;
revoke all on function public._finance_school_info() from public, anon, authenticated;
grant execute on function public._finance_school_info() to service_role;
revoke all on function public._finance_student_snapshot(uuid) from public, anon, authenticated;
grant execute on function public._finance_student_snapshot(uuid) to service_role;
revoke all on function public._notify_finance_staff(text, text, text, uuid) from public, anon, authenticated;

revoke all on function public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text) from public, anon;
grant execute on function public.create_finance_invoice(uuid, date, text, jsonb, numeric, text, text) to authenticated, service_role;
revoke all on function public.cancel_finance_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_finance_invoice(uuid, text) to authenticated, service_role;
revoke all on function public.list_finance_invoices() from public, anon;
grant execute on function public.list_finance_invoices() to authenticated, service_role;
revoke all on function public.list_finance_receipts() from public, anon;
grant execute on function public.list_finance_receipts() to authenticated, service_role;
revoke all on function public.resend_finance_document(text, uuid) from public, anon;
grant execute on function public.resend_finance_document(text, uuid) to authenticated, service_role;
revoke all on function public.retry_finance_email(uuid) from public, anon;
grant execute on function public.retry_finance_email(uuid) to authenticated, service_role;
