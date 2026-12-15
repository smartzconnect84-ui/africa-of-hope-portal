-- Security audit hardening — 2026-12-15
--
-- Fixes found by a live audit of the Supabase project:
--  1. Public form tables accepted any row shape (yearbook could self-approve).
--  2. entrance_test_results inserts had no value checks and could set applicant_id.
--  3. anon held UPDATE/DELETE/TRUNCATE on tables it only needs to INSERT into,
--     and every public table granted TRUNCATE to anon/authenticated.
--  4. anon could call write RPCs and trigger functions (defence in depth).
--  5. Storage admin policies keyed on is_portal_admin() gave any people.view
--     staff member write access to public site images/videos.
--  6. Two private buckets accepted SVG uploads, which can carry script.
--
-- Safe to run more than once. Wrapped in one transaction.

begin;

/* ---------------------------------------------------------- 1. yearbook */

drop policy if exists "yearbook public submit" on public.yearbook_entries;
create policy "yearbook public submit" on public.yearbook_entries
  for insert to anon, authenticated
  with check (
    is_approved = false
    and photo_url is null
    and length(btrim(coalesce(graduate_name, ''))) between 2 and 100
    and length(btrim(coalesce(cohort, ''))) between 1 and 40
    and length(coalesce(programme, '')) <= 120
    and length(coalesce(note, '')) <= 500
  );

/* ------------------------------------------------ 2. entrance test results */

drop policy if exists entrance_results_insert_any on public.entrance_test_results;
create policy entrance_results_insert_any on public.entrance_test_results
  for insert to authenticated
  with check (
    applicant_id is null
    and length(btrim(coalesce(name, ''))) between 2 and 120
    and length(btrim(coalesce(contact, ''))) between 3 and 180
    and length(coalesce(programme, '')) <= 160
    and length(coalesce(quiz_title, '')) <= 200
    and length(coalesce(ref, '')) <= 80
    and score is not null and max_score is not null
    and score >= 0 and max_score > 0 and max_score <= 1000
    and score <= max_score
    and percent is not null and percent between 0 and 100
  );

/* ------------------------------------------- 3. public support / study forms */

drop policy if exists "support pledges public insert" on public.support_pledges;
create policy "support pledges public insert" on public.support_pledges
  for insert to anon, authenticated
  with check (
    status = 'new'
    and length(btrim(coalesce(name, ''))) between 1 and 120
    and length(coalesce(email, '')) <= 254
    and length(coalesce(phone, '')) <= 40
    and length(coalesce(message, '')) <= 2000
    and length(coalesce(method, '')) <= 60
    and (amount is null or (amount >= 0 and amount <= 1000000000))
  );

drop policy if exists "study plans public insert" on public.study_plans;
create policy "study plans public insert" on public.study_plans
  for insert to anon, authenticated
  with check (
    status = 'new'
    and length(btrim(coalesce(name, ''))) between 1 and 120
    and length(coalesce(email, '')) <= 254
    and length(coalesce(phone, '')) <= 40
    and length(coalesce(program_title, '')) <= 160
    and length(coalesce(mode, '')) <= 40
    and length(coalesce(duration, '')) <= 60
    and length(coalesce(education_level, '')) <= 80
    and length(coalesce(intake, '')) <= 80
    and length(coalesce(notes, '')) <= 2000
  );

/* ------------------------------------------------------------ 4. grants */

-- No API role needs TRUNCATE, REFERENCES or TRIGGER on application tables.
do $$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

-- anon only inserts into the public forms; it never updates or deletes them.
revoke update, delete on public.support_pledges from anon;
revoke update, delete on public.study_plans from anon;
revoke update, delete on public.website_enquiries from anon;

-- Tables with RLS and no policies need no anon access at all.
revoke all on public.aptitude_test_results from anon;
revoke all on public.gradebook_settings from anon;

-- A report view is read-only.
revoke all on public.incoming_revenue from anon, authenticated;
grant select on public.incoming_revenue to authenticated, service_role;

/* ------------------------------------------- 5. security definer functions */

do $$
declare
  f record;
begin
  -- Staff/student write RPCs: signed-in users only.
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in (
        'set_helpdesk_status', 'reply_helpdesk_ticket', 'decide_grade_appeal',
        'create_grade_appeal', 'create_helpdesk_ticket', 'save_quiz_answer',
        'start_quiz_attempt', 'submit_quiz_attempt', 'get_quiz_review',
        'finalize_expired_quiz_attempts', 'review_donation', 'list_appealable_work',
        'protect_certificate_identity', 'protect_record_number'
      )
  loop
    execute format('revoke execute on function public.%I(%s) from public, anon', f.proname, f.args);
    execute format('grant execute on function public.%I(%s) to authenticated', f.proname, f.args);
  end loop;

  -- Trigger functions are never called through the API; triggers still run.
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function public.%I(%s) from public, anon, authenticated', f.proname, f.args);
  end loop;
end $$;

/* ------------------------------------------------ 6. storage permissions */

-- The specific *_manage_all policies already grant these buckets to
-- programs.manage / cms.manage. is_portal_admin() is only people.view, which
-- is too broad for public site media.
drop policy if exists program_images_admin_all on storage.objects;
drop policy if exists site_assets_admin_all on storage.objects;

-- SVG can carry script; remove it from the two private upload buckets.
update storage.buckets
set allowed_mime_types = array_remove(allowed_mime_types, 'image/svg+xml')
where id in ('classwork-submissions', 'training-materials');

commit;
