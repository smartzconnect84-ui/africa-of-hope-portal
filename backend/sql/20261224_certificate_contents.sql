-- Certificate per-issue content edits — 2026-12-24
--
-- Certificate Studio lets the issuer edit the text printed on one certificate
-- before issuing: holder name, title, award name, course duration and completion
-- wording. The edited text is stored with that certificate in
-- certificates.overrides. Empty fields use the text generated from the account,
-- programme, certificate type and studio design.
--
-- Only certificate managers may save edits. A student self-claim never stores
-- overrides.
--
-- Safe to run more than once.

begin;

alter table public.certificates
  add column if not exists overrides jsonb not null default '{}'::jsonb;

-- The parameter list changes, so the 5-argument function is replaced.
drop function if exists public.issue_certificate(uuid, uuid, text, text, date);

create or replace function public.issue_certificate(
  p_student_id uuid,
  p_program_id uuid,
  p_honors text default 'Pass',
  p_certificate_type text default 'Certificate of Completion',
  p_completion_date date default null,
  p_overrides jsonb default null
)
returns public.certificates
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_certificate public.certificates%rowtype;
  v_student public.profiles%rowtype;
  v_manager boolean;
  v_role text;
  v_direct boolean;
  v_requires boolean;
  v_status text;
  v_units bigint;
  v_done bigint;
  v_type text := coalesce(nullif(btrim(p_certificate_type), ''), 'Certificate of Completion');
  v_student_name text;
  v_program_title text;
  v_overrides jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'An active signed-in account is required';
  end if;
  select p.role into v_role
  from public.profiles p
  where p.id = auth.uid() and p.status = 'Active';
  if v_role is null then
    raise exception 'An active signed-in account is required';
  end if;

  v_manager := public.has_permission('certificates.manage');
  if not v_manager and p_student_id is distinct from auth.uid() then
    raise exception 'Not authorized';
  end if;
  if p_honors is null or p_honors not in ('Pass', 'Merit', 'Distinction') then
    raise exception 'Invalid award class';
  end if;
  if not v_manager and p_honors <> 'Pass' then
    raise exception 'Only certificate staff can assign honors';
  end if;
  if v_type not in ('Certificate of Completion', 'Certificate of Achievement', 'Certificate of Participation',
                    'Professional Training Certificate', 'Certificate of Excellence', 'Diploma Certificate') then
    raise exception 'Invalid certificate type';
  end if;
  if v_type = 'Diploma Certificate' and not v_manager then
    raise exception 'Not authorized for that certificate type';
  end if;
  if p_completion_date is not null and p_completion_date > current_date then
    raise exception 'The completion date cannot be in the future';
  end if;

  -- Only managers can save edited certificate text; keep known keys only.
  if v_manager and p_overrides is not null and jsonb_typeof(p_overrides) = 'object' then
    select coalesce(jsonb_object_agg(o.key, to_jsonb(left(btrim(o.value), 4000))), '{}'::jsonb)
      into v_overrides
    from jsonb_each_text(p_overrides) as o(key, value)
    where o.key in ('holderName', 'title', 'completionWording', 'awardTitle', 'duration')
      and jsonb_typeof(p_overrides -> o.key) = 'string'
      and length(btrim(o.value)) > 0;
  end if;

  select * into v_student from public.profiles where id = p_student_id and status = 'Active';
  if v_student.id is null then
    raise exception 'The holder must be an active account';
  end if;
  select title into v_program_title from public.programs where id = p_program_id;
  if v_program_title is null then
    raise exception 'Programme not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_student_id::text || ':' || p_program_id::text, 0));
  select * into v_certificate from public.certificates
    where student_id = p_student_id and program_id = p_program_id
    order by issue_date desc nulls last, id limit 1;
  -- Issuing again for the same holder and programme returns the existing record:
  -- that is the authorised reissue path and it never renumbers a serial.
  if v_certificate.id is not null then
    return v_certificate;
  end if;

  if not v_manager then
    select count(*), count(*) filter (where exists (
      select 1 from public.student_learning_progress pr
      where pr.student_id = p_student_id and pr.learning_unit_id = u.id and pr.status = 'completed'
    )) into v_units, v_done
    from public.learning_units u
    where u.program_id = p_program_id and u.status = 'approved'
      and (u.available_from is null or u.available_from <= now())
      and ((u.cohort_id is null and p_program_id = any(coalesce(v_student.program_ids, array[]::uuid[])))
           or exists (select 1 from public.cohort_students cs where cs.cohort_id = u.cohort_id and cs.student_id = p_student_id and cs.active));
    if v_units = 0 or v_done <> v_units then
      raise exception 'Complete all approved lessons before claiming this certificate';
    end if;
  end if;

  -- Only leadership issues directly. Every other manager and every student
  -- self-claim must pass both CEO-side and Director of Education approval.
  v_direct := v_manager and v_role in ('Super Admin', 'CEO', 'Founder', 'Director of Education');
  v_requires := not v_direct;
  v_status := case when v_requires then 'Pending Approval' else 'Valid' end;

  insert into public.certificates
    (student_id, program_id, serial, issue_date, honors, grade, status, certificate_type, completion_date,
     issued_by, issued_by_role, approval_required, approved_at, overrides)
  values
    (p_student_id, p_program_id, public.next_certificate_serial(), current_date, p_honors, '', v_status,
     v_type, coalesce(p_completion_date, current_date),
     auth.uid(), v_role, v_requires,
     case when v_requires then null else now() end,
     v_overrides)
  returning * into v_certificate;

  if v_requires then
    v_student_name := coalesce(nullif(v_student.name, ''), nullif(v_student.full_name, ''), 'Student');
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
    select p.id,
           'certificate_pending',
           'Certificate waiting for approval',
           format('Certificate %s for %s (%s) needs your approval before it can reach the student portal.',
                  v_certificate.serial, v_student_name, v_program_title),
           'certificate',
           v_certificate.id,
           '/'
    from public.profiles p
    where p.status = 'Active'
      and p.role in ('Super Admin', 'CEO', 'Founder', 'Director of Education');
  end if;

  return v_certificate;
end $function$;

revoke all on function public.issue_certificate(uuid, uuid, text, text, date, jsonb) from public, anon;
grant execute on function public.issue_certificate(uuid, uuid, text, text, date, jsonb) to authenticated;

commit;
