-- WinAggregator MTN MoMo webhook support.
--
-- Adds one audit/idempotency table for signed provider callbacks and three
-- additive columns on the existing finance table. Nothing is duplicated: the
-- ledger (fee_transactions) and the review workflow (review_payment) are
-- untouched, and a verified callback never confirms a submission or posts to
-- the ledger on its own.

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'winaggregator',
  delivery_id text,
  event_type text,
  reference_id text,
  external_id text,
  transaction_status text,
  success boolean,
  gross_amount numeric(14, 2),
  provider_fee numeric(14, 2),
  net_amount numeric(14, 2),
  currency text,
  msisdn text,
  payload jsonb,
  signature_verified boolean not null default false,
  processed_status text not null default 'received',
  provider_status text,
  submission_id uuid references public.payment_submissions (id) on delete set null,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint payment_webhook_events_processed_status_check check (
    processed_status in (
      'received',
      'verified',
      'ignored',
      'unmatched',
      'amount_mismatch',
      'status_mismatch',
      'duplicate_reference',
      'verification_failed',
      'invalid_signature',
      'not_configured',
      'error'
    )
  )
);

comment on table public.payment_webhook_events is
  'Signed WinAggregator (MTN MoMo) callback log: the idempotency key per delivery and the audit trail for every attempt, including rejected signatures.';
comment on column public.payment_webhook_events.delivery_id is
  'Value of the X-Winlib-Delivery header. WinAggregator reuses it across retries of the same event, so it is the idempotency key.';
comment on column public.payment_webhook_events.provider_status is
  'transaction_status returned by the WinAggregator collection-status API when the callback was verified.';
comment on column public.payment_webhook_events.submission_id is
  'The student payment_submissions row whose transaction_reference matched this callback, when one exists.';

-- One row per delivery; a retry of the same event must not be processed twice.
create unique index if not exists payment_webhook_events_delivery_key
  on public.payment_webhook_events (provider, delivery_id)
  where delivery_id is not null;

create index if not exists payment_webhook_events_reference_idx
  on public.payment_webhook_events (reference_id);
create index if not exists payment_webhook_events_received_idx
  on public.payment_webhook_events (received_at desc);
create index if not exists payment_webhook_events_review_idx
  on public.payment_webhook_events (processed_status, received_at desc);

alter table public.payment_webhook_events enable row level security;

drop policy if exists payment_webhook_events_finance_read on public.payment_webhook_events;
create policy payment_webhook_events_finance_read on public.payment_webhook_events
  for select to authenticated
  using (public.has_permission('payments.confirm') or public.has_permission('fees.manage'));

-- Only the service role (the Edge Function) writes this log.
revoke all on public.payment_webhook_events from anon, authenticated;
grant select on public.payment_webhook_events to authenticated;
grant all on public.payment_webhook_events to service_role;

-- Server-side verification of a student's claimed reference. The submission
-- stays in its review state: finance still confirms it, and an LRD payment
-- still needs the reviewer's USD amount.
alter table public.payment_submissions
  add column if not exists provider_verified boolean not null default false,
  add column if not exists provider_verified_at timestamptz,
  add column if not exists provider_reference_id text;

comment on column public.payment_submissions.provider_verified is
  'True when a signed provider callback, cross-checked against the provider status API, confirmed this transaction reference.';
comment on column public.payment_submissions.provider_reference_id is
  'Provider reference_id of the verified callback that matched this submission.';
