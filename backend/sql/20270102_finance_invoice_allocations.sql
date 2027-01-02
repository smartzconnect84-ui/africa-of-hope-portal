-- AFRICA OF HOPE — invoice payment allocation fix.
-- Verified payments are applied once to a student's invoices, oldest first,
-- per currency. Cancelled invoices receive no payment allocation and do not
-- block later invoices from receiving payments. An invoice can be cancelled
-- only when no verified payment is applied to it.
-- Apply after 20270102_finance_documents.sql and 20270102_finance_documents_lrd_fix.sql.

create or replace function public._finance_invoice_allocations(p_student_id uuid, p_currency text)
returns table(invoice_id uuid, paid numeric, balance numeric, status text)
language sql
stable
security definer
set search_path to 'public'
as $$
  with pool as (
    select case when upper(coalesce(p_currency, 'USD')) = 'USD'
      then coalesce((select sum(ft.amount) from public.fee_transactions ft where ft.student_id = p_student_id), 0)
      else coalesce((select sum(ps.amount) from public.payment_submissions ps
                     where ps.student_id = p_student_id and ps.status = 'confirmed'
                       and ps.currency = upper(coalesce(p_currency, 'USD'))), 0)
    end::numeric(12,2) as total_paid
  ),
  ordered as (
    select i.id, i.total, i.due_date, i.cancelled_at,
      coalesce(sum(case when i.cancelled_at is null then i.total else 0 end) over (
        order by i.issue_date asc, i.created_at asc, i.invoice_number asc
        rows between unbounded preceding and 1 preceding
      ), 0)::numeric(12,2) as prior_active_total
    from public.finance_invoices i
    where i.student_id = p_student_id
      and i.currency = upper(coalesce(p_currency, 'USD'))
  ),
  calc as (
    select o.id, o.total, o.due_date, o.cancelled_at,
      case when o.cancelled_at is not null then 0::numeric(12,2)
           else greatest(least(o.total, (select total_paid from pool) - o.prior_active_total), 0)::numeric(12,2)
      end as allocated
    from ordered o
  )
  select c.id as invoice_id,
    c.allocated as paid,
    case when c.cancelled_at is not null then 0::numeric(12,2)
         else greatest(c.total - c.allocated, 0)::numeric(12,2)
    end as balance,
    case
      when c.cancelled_at is not null then 'CANCELLED'
      when c.allocated >= c.total then 'PAID'
      when c.allocated > 0 then 'PARTIALLY PAID'
      when c.due_date < current_date then 'OVERDUE'
      else 'UNPAID'
    end as status
  from calc c;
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

  select coalesce(a.paid, 0) into v_paid
  from public._finance_invoice_allocations(v_invoice.student_id, v_invoice.currency) a
  where a.invoice_id = v_invoice.id;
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
        select a.paid, a.balance, a.status
        from public._finance_invoice_allocations(i.student_id, i.currency) a
        where a.invoice_id = i.id
      ) calc
      where v_can or i.student_id = v_uid
    ) t
  ), '[]'::jsonb);
end;
$$;

revoke all on function public._finance_invoice_allocations(uuid, text) from public, anon, authenticated;
grant execute on function public._finance_invoice_allocations(uuid, text) to service_role;
revoke all on function public.cancel_finance_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_finance_invoice(uuid, text) to authenticated, service_role;
revoke all on function public.list_finance_invoices() from public, anon;
grant execute on function public.list_finance_invoices() to authenticated, service_role;
revoke all on function public._finance_document_context(text, uuid) from public, anon, authenticated;
grant execute on function public._finance_document_context(text, uuid) to service_role;
