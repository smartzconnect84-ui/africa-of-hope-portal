-- Third payment rail: Stripe card payments (USD).
-- Additive only. Existing MTN MoMo / Orange Money rows, the review workflow,
-- the webhook audit table and the ledger are untouched.

-- payment_channels and payment_submissions both restrict provider to the two
-- mobile money networks, so widen those two checks. Every existing row keeps
-- its value; the constraints are recreated, not dropped for long.
alter table public.payment_channels drop constraint if exists payment_channels_provider_check;
alter table public.payment_channels
  add constraint payment_channels_provider_check
  check (provider in ('mtn_momo', 'orange_money', 'stripe'));

alter table public.payment_submissions drop constraint if exists payment_submissions_provider_check;
alter table public.payment_submissions
  add constraint payment_submissions_provider_check
  check (provider in ('mtn_momo', 'orange_money', 'stripe'));

-- A Stripe collection answers with a hosted checkout the payer must finish in
-- the browser, so the URL is kept with the submission rather than re-derived.
alter table public.payment_submissions
  add column if not exists checkout_url text;

comment on column public.payment_submissions.checkout_url is
  'Hosted card checkout URL returned by the Stripe rail. Null for mobile money collections, which are approved on the handset.';
