-- Incoming collections: donations, sponsorships and other institutional revenue.
--
-- Additive only. Student fees keep using payment_submissions / review_payment
-- and the USD ledger exactly as before; a donor has no student account, so
-- donations get their own records instead of a nullable student_id that would
-- weaken the student workflow. No outgoing (withdrawal, transfer, payout,
-- salary, vendor, refund) table or function is created here on purpose: the
-- website collects money in, and disbursements stay in the WinAggregator
-- dashboard.

/* ------------------------------------------------------------- campaigns */

create table if not exists public.donation_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  summary text not null default '',
  purpose text not null default 'General',
  goal_amount numeric(12, 2),
  currency text not null default 'USD',
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint donation_campaigns_currency_check check (currency in ('USD', 'LRD')),
  constraint donation_campaigns_goal_check check (goal_amount is null or goal_amount > 0)
);

comment on table public.donation_campaigns is
  'Public fundraising campaigns a donor can designate a gift to. Content only; the money itself is recorded in public.donations.';

/* -------------------------------------------------------------- donations */

create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  donor_name text not null,
  donor_email text not null,
  donor_phone text not null default '',
  anonymous boolean not null default false,
  campaign_id uuid references public.donation_campaigns (id) on delete set null,
  purpose text not null default 'General',
  revenue_stream text not null default 'donation',
  amount numeric(12, 2) not null,
  currency text not null default 'LRD',
  provider text not null,
  external_reference text not null,
  provider_reference_id text,
  provider_status text not null default 'PENDING',
  provider_status_checked_at timestamptz,
  provider_error text,
  provider_verified boolean not null default false,
  provider_verified_at timestamptz,
  checkout_url text,
  status text not null default 'pending',
  paid_on date not null default CURRENT_DATE,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text not null default '',
  receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint donations_provider_check check (provider in ('mtn_momo', 'orange_money', 'stripe')),
  constraint donations_currency_check check (currency in ('USD', 'LRD')),
  constraint donations_status_check check (status in ('pending', 'confirmed', 'rejected')),
  constraint donations_stream_check check (revenue_stream in ('donation', 'sponsorship', 'other_revenue')),
  constraint donations_amount_check check (amount > 0),
  constraint donations_email_check check (donor_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

comment on table public.donations is
  'Incoming gifts from donors, sponsors and supporters. Created by the winaggregator-donations Edge Function (service role); finance confirms or rejects each row through review_donation. Never a disbursement record.';
comment on column public.donations.revenue_stream is
  'Reporting bucket: donation, sponsorship (a named student sponsorship) or other_revenue (service/programme fees).';
comment on column public.donations.provider_verified is
  'True only when the provider itself confirmed the money (status API or signed callback cross-check). Finance still confirms the row before a receipt is issued.';
comment on column public.donations.checkout_url is
  'Hosted card checkout the donor must finish (Stripe rail); null for mobile money.';

create unique index if not exists donations_external_reference_key
  on public.donations (external_reference);
create index if not exists donations_status_idx on public.donations (status, created_at desc);
create index if not exists donations_campaign_idx on public.donations (campaign_id, created_at desc);
create index if not exists donations_stream_idx on public.donations (revenue_stream, created_at desc);

create sequence if not exists public.donation_receipt_seq;

/* --------------------------------------------------- student fee streams */

-- Keep student fee revenue and other institutional revenue separable in reports
-- without touching the existing review workflow.
alter table public.payment_submissions
  add column if not exists revenue_stream text not null default 'student_fee';

alter table public.payment_submissions drop constraint if exists payment_submissions_stream_check;
alter table public.payment_submissions
  add constraint payment_submissions_stream_check
  check (revenue_stream in ('student_fee', 'other_revenue'));

comment on column public.payment_submissions.revenue_stream is
  'student_fee for academic charges (admission, tuition, examination, ...); other_revenue for approved service and programme fees. Donations are not stored here.';

create index if not exists payment_submissions_stream_idx
  on public.payment_submissions (revenue_stream, created_at desc);

/* ------------------------------------------- callback audit for donations */

alter table public.payment_webhook_events
  add column if not exists donation_id uuid references public.donations (id) on delete set null;

comment on column public.payment_webhook_events.donation_id is
  'The public.donations row whose external_reference matched this callback, when the callback was for a donation rather than a student fee.';

/* ------------------------------------------------ seeds for the public page */

insert into public.donation_campaigns (slug, title, summary, purpose, sort)
values
  ('general-fund', 'General Fund', 'Wherever the need is greatest: classrooms, instructors and daily running costs.', 'General', 0),
  ('scholarship-fund', 'Scholarship Fund', 'Full and partial scholarships for learners who cannot afford tuition.', 'Scholarship', 1),
  ('student-sponsorship', 'Student Sponsorship', 'Sponsor one learner through a whole programme, fees and materials included.', 'Student sponsorship', 2),
  ('institutional-development', 'Institutional Development', 'Laboratories, library and campus improvements that outlast any single cohort.', 'Institutional development', 3)
on conflict (slug) do nothing;

/* ------------------------------------------------------------------- RLS */

alter table public.donation_campaigns enable row level security;
alter table public.donations enable row level security;

-- Campaigns are public content: the giving page lists active ones without a login.
drop policy if exists donation_campaigns_public_read on public.donation_campaigns;
create policy donation_campaigns_public_read on public.donation_campaigns
  for select to anon, authenticated
  using (active);

drop policy if exists donation_campaigns_finance_write on public.donation_campaigns;
create policy donation_campaigns_finance_write on public.donation_campaigns
  for all to authenticated
  using (public.has_permission('fees.manage'))
  with check (public.has_permission('fees.manage'));

-- Donations are written only by the Edge Function (service role); finance reads
-- them. A donor reads their own record through the function, never directly.
drop policy if exists donations_finance_read on public.donations;
create policy donations_finance_read on public.donations
  for select to authenticated
  using (public.has_permission('payments.confirm') or public.has_permission('fees.manage'));

revoke all on public.donations from anon, authenticated;
grant select on public.donations to authenticated;
grant all on public.donations to service_role;

revoke all on public.donation_campaigns from anon, authenticated;
grant select on public.donation_campaigns to anon, authenticated;
grant insert, update, delete on public.donation_campaigns to authenticated;
grant all on public.donation_campaigns to service_role;

grant usage, select on sequence public.donation_receipt_seq to authenticated, service_role;

/* ---------------------------------------------------- donation review RPC */

create or replace function public.review_donation(
  p_donation_id uuid,
  p_decision text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_don public.donations%rowtype;
  v_receipt text;
  v_seq bigint;
  v_method text;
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

  select * into v_don from public.donations where id = p_donation_id for update;
  if v_don.id is null then raise exception 'donation_not_found' using errcode = 'P0002'; end if;
  if v_don.status <> 'pending' then raise exception 'donation_not_pending' using errcode = 'P0001'; end if;

  v_method := case v_don.provider
    when 'mtn_momo' then 'MTN MoMo'
    when 'orange_money' then 'Orange Money'
    when 'stripe' then 'Card (Stripe)'
    else v_don.provider
  end;

  if p_decision = 'confirm' then
    v_seq := nextval('public.donation_receipt_seq');
    v_receipt := 'AOH-DON-' || to_char(now(), 'YYYY') || '-'
      || lpad(v_seq::text, greatest(6, length(v_seq::text)), '0');

    update public.donations
      set status = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now(),
          review_note = coalesce(p_note, ''), receipt_number = v_receipt, updated_at = now()
      where id = p_donation_id;

    -- Gifts may come from people with no portal account, so the thank-you and
    -- receipt go to the email they gave. A missing address must not roll back
    -- the confirmation.
    if v_don.donor_email <> '' then
      begin
        perform public.enqueue_email(
          v_don.donor_email,
          case when v_don.anonymous then 'Friend of Africa of Hope' else v_don.donor_name end,
          'donation_receipt',
          'Thank you — Africa of Hope donation receipt ' || v_receipt,
          jsonb_build_object(
            'receipt_number', v_receipt,
            'amount', v_don.amount,
            'currency', v_don.currency,
            'purpose', v_don.purpose,
            'method', v_method,
            'paid_on', v_don.paid_on,
            'transaction_reference', v_don.external_reference
          ),
          null,
          'donation_receipt:' || p_donation_id::text
        );
      exception when others then
        null;
      end;
    end if;

    return jsonb_build_object('id', p_donation_id, 'status', 'confirmed', 'receipt_number', v_receipt);
  end if;

  update public.donations
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
        review_note = p_note, updated_at = now()
    where id = p_donation_id;

  return jsonb_build_object('id', p_donation_id, 'status', 'rejected', 'receipt_number', null);
end;
$function$;

grant execute on function public.review_donation(uuid, text, text) to authenticated, service_role;

-- Reports read a single shape for both income streams.
create or replace view public.incoming_revenue
with (security_invoker = true) as
  select
    'student_fee'::text as source,
    ps.id,
    ps.student_id as payer_id,
    coalesce(p.full_name, p.name, 'Student') as payer_name,
    ps.category as purpose,
    ps.revenue_stream,
    ps.amount,
    ps.currency,
    ps.provider,
    ps.external_reference,
    ps.provider_verified,
    ps.status,
    ps.receipt_number,
    ps.created_at,
    null::text as campaign_title
  from public.payment_submissions ps
  left join public.profiles p on p.id = ps.student_id
  union all
  select
    'donation'::text as source,
    d.id,
    null::uuid as payer_id,
    case when d.anonymous then 'Anonymous donor' else d.donor_name end as payer_name,
    coalesce(d.purpose, 'General') as purpose,
    d.revenue_stream,
    d.amount,
    d.currency,
    d.provider,
    d.external_reference,
    d.provider_verified,
    d.status,
    d.receipt_number,
    d.created_at,
    c.title as campaign_title
  from public.donations d
  left join public.donation_campaigns c on c.id = d.campaign_id;

comment on view public.incoming_revenue is
  'Incoming funds only, unified for finance reporting: student fees from payment_submissions and gifts from donations. There is no outgoing leg by design.';

grant select on public.incoming_revenue to authenticated, service_role;
