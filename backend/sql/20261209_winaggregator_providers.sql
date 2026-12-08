-- WinAggregator online collections for MTN MoMo and Orange Money.
-- Additive only: the existing submission fields, statuses, review workflow,
-- webhook audit table and ledger stay exactly as they are.

alter table public.payment_submissions
  add column if not exists external_reference text,
  add column if not exists provider_status text,
  add column if not exists provider_status_checked_at timestamptz,
  add column if not exists provider_error text,
  add column if not exists initiated_online boolean not null default false;

comment on column public.payment_submissions.external_reference is
  'Merchant reference (also the idempotency key) sent to the mobile money provider when the collection was initiated online. Unique across submissions.';
comment on column public.payment_submissions.provider_status is
  'Latest provider-reported state for an online collection: PENDING, SUCCESSFUL, FAILED or EXPIRED. Review status stays in status/provider_verified.';
comment on column public.payment_submissions.provider_status_checked_at is
  'When the provider status endpoint was last consulted for this submission.';
comment on column public.payment_submissions.provider_error is
  'Last provider or transport error for an online collection, for finance diagnosis.';
comment on column public.payment_submissions.initiated_online is
  'True when the school charge was pushed to the customer wallet by the Edge Function rather than reported manually by the student.';

-- One live submission per merchant reference so a retried request cannot
-- create a second charge attempt.
create unique index if not exists payment_submissions_external_reference_key
  on public.payment_submissions (external_reference)
  where external_reference is not null;

create index if not exists payment_submissions_provider_status_idx
  on public.payment_submissions (provider, provider_status);

-- The audit table already covers rejected signatures and duplicates; online
-- collections reuse it unchanged.
