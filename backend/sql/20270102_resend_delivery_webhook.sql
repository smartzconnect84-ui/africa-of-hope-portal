-- AFRICA OF HOPE — Resend delivery webhook support.
-- The webhook matches email_outbox rows by Resend's provider message id.
-- delivered_at is set only when Resend confirms delivery (email.delivered).

create index if not exists email_outbox_provider_message_id_idx
  on public.email_outbox (provider_message_id)
  where provider_message_id is not null;

comment on column public.email_outbox.delivered_at is
  'Set only when the Resend email.delivered webhook confirms delivery.';
