-- Donate page: finance-managed mobile money channels
--
-- The public /donate page reads active payment_channels rows so the finance
-- office can change the recipient or numbers in the admin panel without a
-- deploy. payment_channels_read only covers the `authenticated` role, so add a
-- permissive anon policy for active rows (the giving details are published on
-- the public page anyway). Inactive rows stay hidden from anonymous visitors.
--
-- Applied to production 2026-12-05.

drop policy if exists payment_channels_public_read on public.payment_channels;
create policy payment_channels_public_read on public.payment_channels for select to anon using (active);

-- Seed the two official accounts only when the table is still empty.
insert into public.payment_channels (provider, label, account_name, account_number, instructions, active, sort)
select * from (values
  ('mtn_momo'::text, 'MTN MoMo', 'Shedrick K. Nungehn', '0776679963', 'Send from any MTN Mobile Money wallet.', true, 0),
  ('orange_money'::text, 'Orange Money', 'Shedrick K. Nungehn', '0888061379', 'Send from any Orange Money wallet.', true, 1)
) as seed(provider, label, account_name, account_number, instructions, active, sort)
where not exists (select 1 from public.payment_channels);
