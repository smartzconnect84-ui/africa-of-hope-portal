-- AFRICA OF HOPE — Student Fees, Contributions & Financial Management System
-- Schema + approved fresh financial baseline.
-- Approved: clear the old US$30 transaction, its receipt, email record and files.
-- Approved fee categories: Registration Fee, Dinner Fee, Graduation Fee,
-- Internship/Practical Fee, Other Admin-Approved Fees.
-- Tuition is free and is not a billable category.

begin;

-- ── 1. Fresh financial baseline (approved by management) ───────────────────
drop trigger if exists finance_receipt_guard on public.finance_receipts;
drop trigger if exists finance_invoice_guard on public.finance_invoices;
drop trigger if exists finance_auto_invoice_on_activation on public.profiles;
drop trigger if exists finance_receipt_for_fee on public.fee_transactions;

delete from public.payment_webhook_events;
delete from public.finance_receipts;
delete from public.payment_submissions;
delete from public.finance_invoices;
delete from public.fee_transactions;

delete from public.email_outbox
where template in ('finance_receipt', 'finance_invoice')
   or document_type in ('receipt', 'invoice');

delete from public.notifications
where kind in ('payment_confirmed', 'payment_rejected', 'payment_submitted', 'finance-email-failed')
   or entity_type in ('payment_submission', 'finance_invoice', 'finance_receipt');

delete from public.activity_log
where entity_type in ('fee_transactions', 'fee_transaction', 'finance_invoices', 'finance_invoice', 'finance_receipts', 'finance_receipt', 'payment_submissions', 'payment_submission');

select setval('public.finance_receipt_seq', 1, false);
select setval('public.finance_invoice_seq', 1, false);
select setval('public.payment_receipt_seq', 1, false);

-- Both approved payment channels are active. The two saved account numbers
-- were entered on the wrong networks; correct them to match the networks.
update public.payment_channels
set active = true,
    account_number = case provider
      when 'mtn_momo' then '0888061379'
      when 'orange_money' then '0776679963'
      else account_number
    end,
    updated_at = now()
where provider in ('mtn_momo', 'orange_money');

-- ── 2. Fee categories (approved list only) ─────────────────────────────────
create table if not exists public.fee_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  description text not null default '',
  default_amount numeric(12,2) not null default 0 check (default_amount >= 0),
  currency text not null default 'USD' check (currency in ('USD','LRD')),
  active boolean not null default true,
  is_mandatory boolean not null default false,
  stages smallint not null default 2 check (stages in (1,2)),
  first_percent numeric(5,2) not null default 50 check (first_percent > 0 and first_percent <= 100),
  second_percent numeric(5,2) not null default 50 check (second_percent >= 0 and second_percent < 100),
  months_between_stages smallint not null default 3 check (months_between_stages between 0 and 36),
  allow_full_payment boolean not null default true,
  default_deadline_days integer not null default 14 check (default_deadline_days between 1 and 365),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fee_categories_approved_code check (code in ('registration_fee','dinner_fee','graduation_fee','internship_practical_fee','other_admin_fee')),
  constraint fee_categories_approved_name check (name in ('Registration Fee','Dinner Fee','Graduation Fee','Internship/Practical Fee','Other Admin-Approved Fees')),
  constraint fee_categories_percent_sum check (first_percent + second_percent = 100)
);

insert into public.fee_categories
  (code, name, description, default_amount, currency, active, is_mandatory, stages, first_percent, second_percent, months_between_stages, allow_full_payment, default_deadline_days, sort_order)
values
  ('registration_fee', 'Registration Fee', 'Registration fee for all active programmes. The amount is calculated from the programme registration fees. Tuition remains free.', 0, 'USD', true, true, 2, 50, 50, 3, true, 14, 1),
  ('dinner_fee', 'Dinner Fee', 'Optional dinner fee. The administration assigns it to a programme, cohort, activity or student.', 0, 'USD', true, false, 2, 50, 50, 3, true, 14, 2),
  ('graduation_fee', 'Graduation Fee', 'Optional graduation fee. The administration assigns it to a programme, cohort, activity or student.', 0, 'USD', true, false, 2, 50, 50, 3, true, 14, 3),
  ('internship_practical_fee', 'Internship/Practical Fee', 'Optional internship or practical fee. The administration assigns it to a programme, cohort, activity or student.', 0, 'USD', true, false, 2, 50, 50, 3, true, 14, 4),
  ('other_admin_fee', 'Other Admin-Approved Fees', 'Other fee approved by the administration. The administration assigns it to a programme, cohort, activity or student.', 0, 'USD', true, false, 2, 50, 50, 3, true, 14, 5)
on conflict (code) do nothing;

-- ── 3. Student fee obligations ─────────────────────────────────────────────
create sequence if not exists public.fee_obligation_seq as bigint start with 1 increment by 1;

create table if not exists public.fee_obligations (
  id uuid primary key default gen_random_uuid(),
  obligation_number text not null unique,
  student_id uuid not null references public.profiles(id) on delete restrict,
  category_id uuid not null references public.fee_categories(id) on delete restrict,
  category_name text not null,
  program_ids uuid[] not null default '{}'::uuid[],
  programme_names text not null default '',
  programme_details jsonb not null default '[]'::jsonb,
  cohort_id uuid references public.cohorts(id) on delete set null,
  activity text not null default '',
  expected_amount numeric(12,2) not null default 0 check (expected_amount >= 0),
  currency text not null default 'USD' check (currency in ('USD','LRD')),
  exchange_rate numeric(14,6) not null default 1 check (exchange_rate > 0),
  stages smallint not null default 2 check (stages in (1,2)),
  first_percent numeric(5,2) not null default 50,
  second_percent numeric(5,2) not null default 50,
  first_amount numeric(12,2) not null default 0 check (first_amount >= 0),
  second_amount numeric(12,2) not null default 0 check (second_amount >= 0),
  first_due_date date not null default current_date,
  second_available_on date not null default (current_date + interval '3 months')::date,
  deadline date,
  allow_full_payment boolean not null default true,
  is_optional boolean not null default true,
  notes text not null default '',
  allowed_channel_ids uuid[] not null default '{}'::uuid[],
  status text not null default 'active' check (status in ('active','cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fee_obligations_percent_sum check (first_percent + second_percent = 100),
  constraint fee_obligations_first_second_sum check (first_amount + second_amount = expected_amount)
);

create unique index if not exists fee_obligations_one_registration_per_student
  on public.fee_obligations (student_id)
  where status = 'active' and category_name = 'Registration Fee';

create index if not exists fee_obligations_student_idx on public.fee_obligations (student_id, created_at desc);
create index if not exists fee_obligations_category_idx on public.fee_obligations (category_id, status);
create index if not exists fee_obligations_status_idx on public.fee_obligations (status, deadline);

-- ── 4. Authorized adjustments and audit log ────────────────────────────────
create table if not exists public.fee_adjustments (
  id uuid primary key default gen_random_uuid(),
  obligation_id uuid not null references public.fee_obligations(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount_delta numeric(12,2) not null check (amount_delta <> 0),
  reason text not null check (length(btrim(reason)) > 0),
  adjusted_by uuid references public.profiles(id) on delete set null,
  adjusted_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists fee_adjustments_obligation_idx on public.fee_adjustments (obligation_id, created_at desc);
create index if not exists fee_adjustments_student_idx on public.fee_adjustments (student_id, created_at desc);

create table if not exists public.finance_audit_log (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  student_id uuid references public.profiles(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  summary text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists finance_audit_created_idx on public.finance_audit_log (created_at desc);
create index if not exists finance_audit_student_idx on public.finance_audit_log (student_id, created_at desc);

-- ── 5. Extend verified ledger (fee_transactions) ───────────────────────────
delete from public.activity_log
where entity_type in ('fee_transactions', 'fee_transaction')
   or summary ilike '%fee transaction%';

alter table public.fee_transactions drop constraint if exists fee_transactions_student_id_fkey;
alter table public.fee_transactions
  add constraint fee_transactions_student_id_fkey
  foreign key (student_id) references public.profiles(id) on delete restrict;

alter table public.fee_transactions alter column category drop default;
alter table public.fee_transactions alter column category set default '';
alter table public.fee_transactions alter column reference set default '';
alter table public.fee_transactions alter column method set default '';

alter table public.fee_transactions
  add column if not exists obligation_id uuid references public.fee_obligations(id) on delete restrict,
  add column if not exists category_id uuid references public.fee_categories(id) on delete restrict,
  add column if not exists payment_stage text,
  add column if not exists credit_amount numeric(12,2),
  add column if not exists currency text not null default 'USD',
  add column if not exists programme_names text not null default '',
  add column if not exists activity text not null default '',
  add column if not exists provider text not null default '',
  add column if not exists provider_reference text not null default '',
  add column if not exists source text not null default 'manual_offline',
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_by_name text not null default '',
  add column if not exists verified_at timestamptz not null default now(),
  add column if not exists offline_reason text not null default '',
  add column if not exists tendered_amount numeric(14,4),
  add column if not exists tendered_currency text not null default 'USD';

-- Table is empty after the approved cleanup, so the new payment identity rules are safe.
alter table public.fee_transactions alter column obligation_id set not null;
alter table public.fee_transactions alter column category_id set not null;
alter table public.fee_transactions alter column payment_stage set not null;
alter table public.fee_transactions alter column credit_amount set not null;
alter table public.fee_transactions alter column verified_by set not null;

alter table public.fee_transactions drop constraint if exists fee_transactions_stage_check;
alter table public.fee_transactions
  add constraint fee_transactions_stage_check
  check (payment_stage in ('1st Payment','2nd Payment'));

alter table public.fee_transactions drop constraint if exists fee_transactions_currency_check;
alter table public.fee_transactions
  add constraint fee_transactions_currency_check
  check (currency in ('USD','LRD'));

alter table public.fee_transactions drop constraint if exists fee_transactions_tender_currency_check;
alter table public.fee_transactions
  add constraint fee_transactions_tender_currency_check
  check (tendered_currency in ('USD','LRD'));

alter table public.fee_transactions drop constraint if exists fee_transactions_source_check;
alter table public.fee_transactions
  add constraint fee_transactions_source_check
  check (source in ('manual_offline','online','legacy'));

alter table public.fee_transactions drop constraint if exists fee_transactions_credit_positive_check;
alter table public.fee_transactions
  add constraint fee_transactions_credit_positive_check
  check (credit_amount > 0);

create index if not exists fee_transactions_obligation_idx on public.fee_transactions (obligation_id, payment_stage, transaction_date);
create index if not exists fee_transactions_category_idx on public.fee_transactions (category_id, transaction_date desc);
create unique index if not exists fee_transactions_reference_unique
  on public.fee_transactions (upper(reference))
  where reference <> '';

-- Verified payments are permanent. Clients can read them, but only the
-- controlled RPCs can insert them; update and delete are always blocked.
drop policy if exists fee_transactions_write on public.fee_transactions;
revoke insert, update, delete, truncate, references, trigger on public.fee_transactions from anon, authenticated;
revoke all on public.fee_transactions from anon;
grant select on public.fee_transactions to authenticated;
grant all on public.fee_transactions to service_role;

-- ── 6. Extend payment submissions, invoices and receipts ───────────────────
alter table public.payment_submissions drop constraint if exists payment_submissions_student_id_fkey;
alter table public.payment_submissions
  add constraint payment_submissions_student_id_fkey
  foreign key (student_id) references public.profiles(id) on delete restrict;

alter table public.payment_submissions alter column category drop default;
alter table public.payment_submissions alter column category set default '';

alter table public.payment_submissions
  add column if not exists obligation_id uuid references public.fee_obligations(id) on delete restrict,
  add column if not exists category_id uuid references public.fee_categories(id) on delete restrict,
  add column if not exists payment_stage text,
  add column if not exists invoice_id uuid references public.finance_invoices(id) on delete set null,
  add column if not exists programme_names text not null default '',
  add column if not exists activity text not null default '';

alter table public.payment_submissions drop constraint if exists payment_submissions_stage_check;
alter table public.payment_submissions
  add constraint payment_submissions_stage_check
  check (payment_stage is null or payment_stage in ('1st Payment','2nd Payment'));

create index if not exists payment_submissions_obligation_idx on public.payment_submissions (obligation_id, status);
create index if not exists payment_submissions_invoice_idx on public.payment_submissions (invoice_id);

revoke insert, update, delete, truncate on public.payment_submissions from anon, authenticated;
revoke all on public.payment_submissions from anon;
grant select on public.payment_submissions to authenticated;
grant all on public.payment_submissions to service_role;

alter table public.finance_invoices
  add column if not exists obligation_ids uuid[] not null default '{}'::uuid[],
  add column if not exists allowed_channel_ids uuid[] not null default '{}'::uuid[];

alter table public.finance_receipts
  add column if not exists obligation_id uuid references public.fee_obligations(id) on delete restrict,
  add column if not exists obligation_number text not null default '',
  add column if not exists category_id uuid references public.fee_categories(id) on delete restrict,
  add column if not exists payment_stage text not null default '',
  add column if not exists activity text not null default '';

create index if not exists finance_receipts_obligation_idx on public.finance_receipts (obligation_id, created_at desc);

-- ── 7. RLS for new tables ──────────────────────────────────────────────────
alter table public.fee_categories enable row level security;
alter table public.fee_obligations enable row level security;
alter table public.fee_adjustments enable row level security;
alter table public.finance_audit_log enable row level security;

drop policy if exists fee_categories_read on public.fee_categories;
create policy fee_categories_read on public.fee_categories
  for select to authenticated using (true);

drop policy if exists fee_obligations_read on public.fee_obligations;
create policy fee_obligations_read on public.fee_obligations
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.has_permission('fees.view')
    or public.has_permission('fees.manage')
    or public.has_permission('payments.confirm')
  );

drop policy if exists fee_adjustments_read on public.fee_adjustments;
create policy fee_adjustments_read on public.fee_adjustments
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.has_permission('fees.view')
    or public.has_permission('fees.manage')
  );

drop policy if exists finance_audit_read on public.finance_audit_log;
create policy finance_audit_read on public.finance_audit_log
  for select to authenticated
  using (
    public.has_permission('fees.view')
    or public.has_permission('fees.manage')
    or public.has_permission('payments.confirm')
  );

revoke all on public.fee_categories from anon, authenticated;
revoke all on public.fee_obligations from anon, authenticated;
revoke all on public.fee_adjustments from anon, authenticated;
revoke all on public.finance_audit_log from anon, authenticated;

grant select on public.fee_categories to authenticated;
grant select on public.fee_obligations to authenticated;
grant select on public.fee_adjustments to authenticated;
grant select on public.finance_audit_log to authenticated;

grant all on public.fee_categories to service_role;
grant all on public.fee_obligations to service_role;
grant all on public.fee_adjustments to service_role;
grant all on public.finance_audit_log to service_role;
grant usage, select on sequence public.fee_obligation_seq to service_role;

commit;
