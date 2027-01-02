-- Direct and bulk email composer for AFRICA OF HOPE, INC. staff and students.
-- Queues rows into email_outbox; the existing scheduled send-email worker
-- delivers them through Resend. Newsletter/promotional campaigns keep using
-- the existing confirmed-subscriber flow with email.manage access aligned.

alter table public.email_outbox add column if not exists document_type text;
alter table public.email_outbox add column if not exists document_id uuid;

create or replace function public._email_composer_allowed()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.has_permission('email.manage') or public.has_permission('settings.manage');
$function$;

create or replace function public.list_email_recipients(p_audience text default 'all')
returns table (id uuid, email text, name text, role text)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not public._email_composer_allowed() then
    raise exception 'Not authorized';
  end if;
  if p_audience not in ('all', 'staff', 'students') then
    raise exception 'Unknown recipient audience';
  end if;

  return query
    select p.id, lower(btrim(p.email))::text, coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), '')::text, p.role::text
    from public.profiles p
    where p.status = 'Active'
      and p.email is not null
      and btrim(p.email) <> ''
      and p.role is not null
      and (
        p_audience = 'all'
        or (p_audience = 'students' and lower(p.role) like '%student%')
        or (p_audience = 'staff' and lower(p.role) not like '%student%' and lower(p.role) not like '%applicant%')
      )
    order by coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), p.email);
end;
$function$;

create or replace function public.queue_direct_email(
  p_email text,
  p_name text,
  p_subject text,
  p_body text,
  p_campaign_id uuid,
  p_related_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_profile_id uuid;
begin
  if not public._email_composer_allowed() then
    raise exception 'Not authorized';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid recipient email address';
  end if;
  if v_subject = '' or length(v_subject) > 200 or v_subject ~ '[\r\n]' then
    raise exception 'Enter a one-line subject up to 200 characters';
  end if;
  if v_body = '' or length(v_body) > 20000 then
    raise exception 'Enter a message up to 20,000 characters';
  end if;
  if p_campaign_id is null then
    raise exception 'Missing message reference';
  end if;

  select p.id into v_profile_id
  from public.profiles p
  where p.id = p_related_user_id
  limit 1;

  insert into public.email_outbox (
    to_email, to_name, template, subject, payload, related_user_id,
    dedupe_key, document_type, document_id
  ) values (
    v_email,
    left(btrim(coalesce(p_name, '')), 120),
    'bulk_email',
    v_subject,
    jsonb_build_object('body', v_body, 'campaign_id', p_campaign_id, 'audience', 'individual'),
    v_profile_id,
    'direct:' || p_campaign_id::text || ':' || v_email,
    'direct_email',
    p_campaign_id
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;

  return v_id;
end;
$function$;

create or replace function public.queue_bulk_email(
  p_audience text,
  p_subject text,
  p_body text,
  p_campaign_id uuid
)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_count int := 0;
  v_recipient record;
  v_id uuid;
begin
  if not public._email_composer_allowed() then
    raise exception 'Not authorized';
  end if;
  if p_audience not in ('staff', 'students') then
    raise exception 'Unknown recipient audience';
  end if;
  if v_subject = '' or length(v_subject) > 200 or v_subject ~ '[\r\n]' then
    raise exception 'Enter a one-line subject up to 200 characters';
  end if;
  if v_body = '' or length(v_body) > 20000 then
    raise exception 'Enter a message up to 20,000 characters';
  end if;
  if p_campaign_id is null then
    raise exception 'Missing campaign reference';
  end if;

  for v_recipient in
    select p.id, lower(btrim(p.email)) as email,
           coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), '') as name
    from public.profiles p
    where p.status = 'Active'
      and p.email is not null
      and btrim(p.email) <> ''
      and p.role is not null
      and (
        (p_audience = 'students' and lower(p.role) like '%student%')
        or (p_audience = 'staff' and lower(p.role) not like '%student%' and lower(p.role) not like '%applicant%')
      )
      and p.email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  loop
    v_id := null;
    insert into public.email_outbox (
      to_email, to_name, template, subject, payload, related_user_id,
      dedupe_key, document_type, document_id
    ) values (
      v_recipient.email,
      left(coalesce(v_recipient.name, ''), 120),
      'bulk_email',
      v_subject,
      jsonb_build_object('body', v_body, 'campaign_id', p_campaign_id, 'audience', p_audience),
      v_recipient.id,
      'bulk:' || p_campaign_id::text || ':' || v_recipient.email,
      'bulk_email',
      p_campaign_id
    )
    on conflict (dedupe_key) do nothing
    returning id into v_id;
    if v_id is not null then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$function$;

create or replace function public.queue_newsletter_campaign(p_template_id uuid, p_campaign_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_template public.email_templates%rowtype; v_sub public.newsletter_subscribers%rowtype; v_count int := 0; v_inserted uuid;
begin
  if not public._email_composer_allowed() then raise exception 'Not authorized'; end if;
  select * into v_template from public.email_templates where id = p_template_id;
  if not found then raise exception 'Save a valid template first'; end if;
  insert into public.newsletter_campaigns(id, template_id, subject, body, created_by)
  values (p_campaign_id, v_template.id, v_template.subject, v_template.body, auth.uid())
  on conflict (id) do nothing returning id into v_inserted;
  if v_inserted is null then
    select recipient_count into v_count from public.newsletter_campaigns where id = p_campaign_id;
    return v_count;
  end if;
  for v_sub in select * from public.newsletter_subscribers where status = 'active' loop
    perform public.enqueue_email(v_sub.email, v_sub.name, 'newsletter', v_template.subject,
      jsonb_build_object('body', v_template.body, 'subscriber_id', v_sub.id, 'campaign_id', p_campaign_id),
      null, 'newsletter:' || p_campaign_id::text || ':' || v_sub.id::text);
    v_count := v_count + 1;
  end loop;
  update public.newsletter_campaigns set recipient_count = v_count where id = p_campaign_id;
  return v_count;
end;
$function$;

create or replace function public.retry_failed_emails()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_failed_count int;
  v_stale_count int;
begin
  if not public._email_composer_allowed() then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  update public.email_outbox
    set status = 'queued', attempts = 0, last_error = null, send_after = now(), updated_at = now()
    where status = 'failed';
  get diagnostics v_failed_count = row_count;

  update public.email_outbox
    set status = 'queued', attempts = coalesce(attempts, 0), last_error = 'reclaimed after being stuck in sending', send_after = now(), updated_at = now()
    where status = 'sending' and updated_at < now() - interval '15 minutes';
  get diagnostics v_stale_count = row_count;

  return v_failed_count + v_stale_count;
end;
$function$;

drop policy if exists "email templates managers" on public.email_templates;
create policy "email templates managers" on public.email_templates
  for all to authenticated
  using (public.has_permission('settings.manage') or public.has_permission('email.manage'))
  with check (public.has_permission('settings.manage') or public.has_permission('email.manage'));

drop policy if exists "newsletter campaigns managers read" on public.newsletter_campaigns;
create policy "newsletter campaigns managers read" on public.newsletter_campaigns
  for select to authenticated
  using (public.has_permission('settings.manage') or public.has_permission('email.manage'));

drop policy if exists "newsletter subscribers managers read" on public.newsletter_subscribers;
create policy "newsletter subscribers managers read" on public.newsletter_subscribers
  for select to authenticated
  using (public.has_permission('settings.manage') or public.has_permission('email.manage'));

revoke all on function public._email_composer_allowed() from public, anon, authenticated;
revoke all on function public.list_email_recipients(text) from public, anon;
grant execute on function public.list_email_recipients(text) to authenticated;
revoke all on function public.queue_direct_email(text, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.queue_direct_email(text, text, text, text, uuid, uuid) to authenticated;
revoke all on function public.queue_bulk_email(text, text, text, uuid) from public, anon;
grant execute on function public.queue_bulk_email(text, text, text, uuid) to authenticated;
