-- Certificate approval workflow and student portal production fixes — 2026-12-22
--
-- 1. Certificates issued by Registrar, Program Director, Coordinator, School Admin,
--    Data Entry Officer (or any non-leadership certificate manager) and student
--    self-claims start as "Pending Approval". Both the CEO side (CEO, Founder or
--    Super Admin) and the Director of Education must approve before the certificate
--    becomes Valid and reachable to the student portal. Super Admin, CEO, Founder and
--    Director of Education issue directly as Valid.
-- 2. Fixes the certificates RLS bug that hid every student's own certificates and
--    replaces direct table writes with checked RPCs.
-- 3. Student portal RLS fixes: own cohort plan and finance document reads, report
--    comments privacy, programme-level approved training materials, study material
--    audience scoping, and self-paced approval/grading field protection.

-- ---------------------------------------------------------------------------
-- A. New staff roles and role permissions
-- ---------------------------------------------------------------------------
insert into public.roles (name, sort, label, is_system, description) values
  ('Founder', 12, 'Founder', true, 'Institutional founder: issues certificates directly and oversees portal leadership functions.'),
  ('CEO', 14, 'CEO', true, 'Chief executive: issues certificates directly and approves certificates issued by other staff.'),
  ('Program Director', 34, 'Program Director', true, 'Leads programme delivery, academic records and certificate requests.'),
  ('Coordinator', 36, 'Coordinator', true, 'Coordinates cohorts, schedules, student records and certificate requests.')
on conflict (name) do update
set label = excluded.label,
    sort = excluded.sort,
    description = excluded.description;

insert into public.role_permissions (role, permission)
select 'CEO', permission from public.role_permissions where role = 'School Admin'
on conflict (role, permission) do nothing;

insert into public.role_permissions (role, permission)
select 'Founder', permission from public.role_permissions where role = 'School Admin'
on conflict (role, permission) do nothing;

insert into public.role_permissions (role, permission) values
  ('Program Director', 'academic_plans.approve'),
  ('Program Director', 'academic_plans.manage'),
  ('Program Director', 'announcements.manage'),
  ('Program Director', 'assignments.manage'),
  ('Program Director', 'assistant.admin_help'),
  ('Program Director', 'assistant.use'),
  ('Program Director', 'attendance.manage'),
  ('Program Director', 'certificates.manage'),
  ('Program Director', 'chat.use'),
  ('Program Director', 'cohorts.manage'),
  ('Program Director', 'courses.enroll'),
  ('Program Director', 'fees.view'),
  ('Program Director', 'grades.manage'),
  ('Program Director', 'grades.review_appeals'),
  ('Program Director', 'helpdesk.manage'),
  ('Program Director', 'lessons.manage'),
  ('Program Director', 'library.manage'),
  ('Program Director', 'materials.approve'),
  ('Program Director', 'materials.manage'),
  ('Program Director', 'people.view'),
  ('Program Director', 'programs.manage'),
  ('Program Director', 'quizzes.manage'),
  ('Program Director', 'quizzes.manage_all'),
  ('Program Director', 'quizzes.view_results'),
  ('Program Director', 'reports.manage'),
  ('Program Director', 'students.manage'),
  ('Program Director', 'timetable.manage'),
  ('Program Director', 'verification.manage'),
  ('Coordinator', 'academic_plans.manage'),
  ('Coordinator', 'announcements.manage'),
  ('Coordinator', 'assistant.use'),
  ('Coordinator', 'attendance.manage'),
  ('Coordinator', 'certificates.manage'),
  ('Coordinator', 'chat.use'),
  ('Coordinator', 'cohorts.manage'),
  ('Coordinator', 'courses.enroll'),
  ('Coordinator', 'helpdesk.manage'),
  ('Coordinator', 'lessons.manage'),
  ('Coordinator', 'library.manage'),
  ('Coordinator', 'materials.manage'),
  ('Coordinator', 'people.view'),
  ('Coordinator', 'quizzes.manage'),
  ('Coordinator', 'reports.manage'),
  ('Coordinator', 'students.manage'),
  ('Coordinator', 'timetable.manage'),
  ('Coordinator', 'verification.manage')
on conflict (role, permission) do nothing;

-- All active non-student accounts are staff for shared content policies.
create or replace function public.is_staff()
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.status = 'Active'
      and p.role <> 'Student'
  );
$function$;

create or replace function public.is_program_student(p_program uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.status = 'Active'
      and (
        p_program = any(coalesce(p.program_ids, array[]::uuid[]))
        or exists (
          select 1 from public.self_paced_participations sp
          where sp.user_id = auth.uid()
            and sp.program_id = p_program
            and sp.status in ('active', 'pending_approval')
        )
        or exists (
          select 1 from public.self_paced_plans spp
          where spp.user_id = auth.uid()
            and spp.program_id = p_program
        )
        or exists (
          select 1 from public.cohort_students cs
          join public.cohorts c on c.id = cs.cohort_id
          where cs.student_id = auth.uid()
            and coalesce(cs.active, true)
            and c.program_id = p_program
        )
      )
  );
$function$;
revoke all on function public.is_program_student(uuid) from public, anon;
grant execute on function public.is_program_student(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- B. Certificate approval schema
-- ---------------------------------------------------------------------------
alter table public.certificates
  add column if not exists issued_by_role text,
  add column if not exists approval_required boolean not null default false,
  add column if not exists ceo_approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists ceo_approved_at timestamptz,
  add column if not exists director_approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists director_approved_at timestamptz,
  add column if not exists approved_at timestamptz;

update public.certificates c
set issued_by_role = coalesce(c.issued_by_role, p.role),
    approved_at = coalesce(c.approved_at, c.created_at)
from public.profiles p
where p.id = c.issued_by
  and c.status = 'Valid'
  and c.approval_required = false;

alter table public.certificates drop constraint if exists certificates_status_check;
alter table public.certificates
  add constraint certificates_status_check
  check (status in ('Pending Approval', 'Valid', 'Revoked'));

alter table public.certificate_audit drop constraint if exists certificate_audit_action_check;
alter table public.certificate_audit
  add constraint certificate_audit_action_check
  check (action in ('issued', 'submitted', 'approved', 'revoked'));

-- ---------------------------------------------------------------------------
-- C. Certificate RPCs
-- ---------------------------------------------------------------------------
create or replace function public.issue_certificate(
  p_student_id uuid,
  p_program_id uuid,
  p_honors text default 'Pass',
  p_certificate_type text default 'Certificate of Completion',
  p_completion_date date default null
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
     issued_by, issued_by_role, approval_required, approved_at)
  values
    (p_student_id, p_program_id, public.next_certificate_serial(), current_date, p_honors, '', v_status,
     v_type, coalesce(p_completion_date, current_date),
     auth.uid(), v_role, v_requires,
     case when v_requires then null else now() end)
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

create or replace function public.approve_certificate(p_certificate_id uuid)
returns public.certificates
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_certificate public.certificates%rowtype;
  v_role text;
  v_ceo_side boolean;
  v_director_side boolean;
  v_program_title text;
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

  v_ceo_side := v_role in ('Super Admin', 'CEO', 'Founder');
  v_director_side := v_role = 'Director of Education';
  if not (v_ceo_side or v_director_side) then
    raise exception 'Only the CEO, Founder, Super Admin or Director of Education may approve certificates';
  end if;

  select * into v_certificate from public.certificates where id = p_certificate_id for update;
  if v_certificate.id is null then
    raise exception 'Certificate not found';
  end if;
  if v_certificate.status = 'Revoked' then
    raise exception 'A revoked certificate cannot be approved';
  end if;
  if v_certificate.status = 'Valid' then
    return v_certificate;
  end if;
  if not v_certificate.approval_required then
    raise exception 'This certificate does not need approval';
  end if;

  if v_ceo_side and v_certificate.ceo_approved_at is null then
    update public.certificates
    set ceo_approved_by = auth.uid(), ceo_approved_at = now(), updated_at = now()
    where id = p_certificate_id
    returning * into v_certificate;
  elsif v_director_side and v_certificate.director_approved_at is null then
    update public.certificates
    set director_approved_by = auth.uid(), director_approved_at = now(), updated_at = now()
    where id = p_certificate_id
    returning * into v_certificate;
  end if;

  if v_certificate.ceo_approved_at is not null and v_certificate.director_approved_at is not null then
    update public.certificates
    set status = 'Valid', approved_at = now(), updated_at = now()
    where id = p_certificate_id
    returning * into v_certificate;

    select title into v_program_title from public.programs where id = v_certificate.program_id;
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id, url)
    select v_certificate.student_id,
           'certificate_approved',
           'Certificate approved',
           format('Your certificate %s%s is approved. Open My Certificates to view and download it.',
                  v_certificate.serial,
                  case when v_program_title is not null then ' for ' || v_program_title else '' end),
           'certificate',
           v_certificate.id,
           '/'
    where exists (select 1 from public.profiles p where p.id = v_certificate.student_id);
  end if;

  return v_certificate;
end $function$;

create or replace function public.revoke_certificate(p_certificate_id uuid, p_reason text)
returns public.certificates
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_certificate public.certificates%rowtype;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'Active'
      and role in ('Super Admin', 'School Admin', 'CEO', 'Founder')
  ) then
    raise exception 'Only active Super Admin, School Admin, CEO or Founder accounts may revoke certificates';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 5 and 1000 then
    raise exception 'Provide a revocation reason (5–1000 characters)';
  end if;
  select * into v_certificate from public.certificates where id = p_certificate_id for update;
  if v_certificate.id is null then
    raise exception 'Certificate not found';
  end if;
  if v_certificate.status = 'Revoked' then
    return v_certificate;
  end if;
  update public.certificates
  set status = 'Revoked', revoked_at = now(), revoked_by = auth.uid(), revocation_reason = btrim(p_reason), updated_at = now()
  where id = p_certificate_id
  returning * into v_certificate;
  return v_certificate;
end $function$;

create or replace function public.delete_revoked_certificates(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_count integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'Active'
      and role in ('Super Admin', 'School Admin', 'CEO', 'Founder')
  ) then
    raise exception 'Only active Super Admin, School Admin, CEO or Founder accounts may delete revoked certificates';
  end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then
    return 0;
  end if;
  delete from public.certificates where id = any(p_ids) and status = 'Revoked';
  get diagnostics v_count = row_count;
  return v_count;
end $function$;

create or replace function public.my_pending_certificate_requests()
returns table (program_id uuid, requested_at timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select c.program_id, coalesce(c.created_at, c.updated_at, c.issue_date::timestamptz)
  from public.certificates c
  where c.student_id = auth.uid()
    and c.status = 'Pending Approval'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active'
    );
$function$;

create or replace function public.log_certificate_event()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    insert into public.certificate_audit (certificate_id, serial, action, actor_id, reason)
    values (
      new.id,
      new.serial,
      case
        when new.status = 'Pending Approval' then 'submitted'
        when new.status = 'Revoked' then 'revoked'
        else 'issued'
      end,
      auth.uid(),
      case
        when new.status = 'Pending Approval' then 'Awaiting CEO and Director of Education approval'
        when new.status = 'Revoked' then new.revocation_reason
        else null
      end
    );
    return new;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    insert into public.certificate_audit (certificate_id, serial, action, actor_id, reason)
    values (
      new.id,
      new.serial,
      case
        when new.status = 'Revoked' then 'revoked'
        when old.status = 'Pending Approval' and new.status = 'Valid' then 'approved'
        else 'issued'
      end,
      auth.uid(),
      case when new.status = 'Revoked' then new.revocation_reason else null end
    );
  end if;
  return new;
end $function$;

create or replace function public.verify_public_certificate(p_serial text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare v_result jsonb;
begin
  if p_serial is null or length(btrim(p_serial)) not between 1 and 80 then
    raise exception 'A certificate serial between 1 and 80 characters is required';
  end if;
  select jsonb_build_object(
    'serial', c.serial, 'issueDate', c.issue_date, 'honors', c.honors,
    'grade', c.grade, 'status', case when c.status = 'Valid' then 'Valid' else 'Revoked' end,
    'certificateType', coalesce(c.certificate_type, 'Certificate of Completion'),
    'completionDate', c.completion_date,
    'holderName', coalesce(p.name, p.full_name, 'Not recorded'),
    'programTitle', coalesce(pr.title, 'Not recorded'),
    'revokedAt', c.revoked_at
  ) into v_result
  from public.certificates c
  left join public.profiles p on p.id = c.student_id
  left join public.programs pr on pr.id = c.program_id
  where lower(btrim(c.serial)) = lower(btrim(p_serial))
    and c.status in ('Valid', 'Revoked')
  limit 1;
  return v_result;
end $function$;

revoke all on function public.issue_certificate(uuid, uuid, text, text, date) from public, anon;
revoke all on function public.approve_certificate(uuid) from public, anon;
revoke all on function public.revoke_certificate(uuid, text) from public, anon;
revoke all on function public.delete_revoked_certificates(uuid[]) from public, anon;
revoke all on function public.my_pending_certificate_requests() from public, anon;
revoke all on function public.verify_public_certificate(text) from public, anon;

grant execute on function public.issue_certificate(uuid, uuid, text, text, date) to authenticated;
grant execute on function public.approve_certificate(uuid) to authenticated;
grant execute on function public.revoke_certificate(uuid, text) to authenticated;
grant execute on function public.delete_revoked_certificates(uuid[]) to authenticated;
grant execute on function public.my_pending_certificate_requests() to authenticated;
grant execute on function public.verify_public_certificate(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- D. Certificate RLS and audit access
-- ---------------------------------------------------------------------------
drop policy if exists certificates_private_register on public.certificates;
drop policy if exists certificates_write on public.certificates;
drop policy if exists certificates_select_own on public.certificates;
drop policy if exists certificates_select_staff on public.certificates;

create policy certificates_select_own on public.certificates
  for select to authenticated
  using (
    student_id = auth.uid()
    and status in ('Valid', 'Revoked')
    and exists (
      select 1 from public.profiles me
      where me.id = auth.uid() and me.status = 'Active'
    )
  );

create policy certificates_select_staff on public.certificates
  for select to authenticated
  using (public.has_permission('certificates.manage'));

revoke all on table public.certificates from anon;
revoke insert, update, delete on table public.certificates from authenticated;
grant select on table public.certificates to authenticated;

drop policy if exists certificate_audit_staff_only on public.certificate_audit;
drop policy if exists certificate_audit_select_staff on public.certificate_audit;
create policy certificate_audit_select_staff on public.certificate_audit
  for select to authenticated
  using (
    public.has_permission('certificates.manage')
    or public.has_permission('verification.manage')
  );
revoke insert, update, delete on table public.certificate_audit from anon, authenticated;
grant select on table public.certificate_audit to authenticated;

-- ---------------------------------------------------------------------------
-- E. Student portal shared data and RLS fixes
-- ---------------------------------------------------------------------------
-- 1. portal_kv: students can read their own cohort plan choice, their own finance
--    document and the shared finance template, but not other students' records.
drop policy if exists portal_kv_read on public.portal_kv;
create policy portal_kv_read on public.portal_kv
  for select to authenticated
  using (
    not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'Student'
    )
    or not (key like 'finance-%' or key like 'cohort-plan:%')
    or key = 'finance-template'
    or key = 'finance-doc-' || auth.uid()::text
    or (key like 'cohort-plan:%' and position(auth.uid()::text in key) > 0)
  );

drop policy if exists portal_kv_write_academic on public.portal_kv;
create policy portal_kv_write_academic on public.portal_kv
  for all to authenticated
  using (
    key like 'academic-%'
    and key not like 'academic-cohort-config:%'
    and public.has_permission('reports.manage')
  )
  with check (
    key like 'academic-%'
    and key not like 'academic-cohort-config:%'
    and public.has_permission('reports.manage')
  );

drop policy if exists portal_kv_write_cohort_config on public.portal_kv;
create policy portal_kv_write_cohort_config on public.portal_kv
  for all to authenticated
  using (key like 'academic-cohort-config:%' and public.has_permission('cohorts.manage'))
  with check (key like 'academic-cohort-config:%' and public.has_permission('cohorts.manage'));

drop policy if exists portal_kv_write_cohort_plan_staff on public.portal_kv;
create policy portal_kv_write_cohort_plan_staff on public.portal_kv
  for all to authenticated
  using (key like 'cohort-plan:%' and public.has_permission('cohorts.manage'))
  with check (key like 'cohort-plan:%' and public.has_permission('cohorts.manage'));

drop policy if exists portal_kv_write_finance on public.portal_kv;
create policy portal_kv_write_finance on public.portal_kv
  for all to authenticated
  using (key like 'finance-%' and public.has_permission('fees.manage'))
  with check (key like 'finance-%' and public.has_permission('fees.manage'));

drop policy if exists portal_kv_write_broadcasts on public.portal_kv;
create policy portal_kv_write_broadcasts on public.portal_kv
  for all to authenticated
  using (
    key = 'broadcasts'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active'
        and p.role in ('Super Admin', 'School Admin', 'CEO', 'Founder')
    )
  )
  with check (
    key = 'broadcasts'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active'
        and p.role in ('Super Admin', 'School Admin', 'CEO', 'Founder')
    )
  );

-- 2. Term report comments: remove public read and let students read only their
--    own cohort comment.
drop policy if exists term_report_comments_read_all on public.term_report_comments;
drop policy if exists term_report_comments_write_staff on public.term_report_comments;
drop policy if exists term_report_comments_read_staff on public.term_report_comments;

create policy term_report_comments_read_staff on public.term_report_comments
  for select to authenticated
  using (
    public.has_permission('reports.manage')
    or public.has_permission('grades.manage')
    or public.has_permission('grades.review_appeals')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
    or (student_id = auth.uid()::text and cohort_id ~* '^[0-9a-f-]{36}$' and public.is_cohort_member(cohort_id::uuid))
  );

create policy term_report_comments_write_staff on public.term_report_comments
  for all to authenticated
  using (
    public.has_permission('reports.manage')
    or public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  )
  with check (
    public.has_permission('reports.manage')
    or public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  );

revoke all on table public.term_report_comments from anon;
grant select, insert, update, delete on table public.term_report_comments to authenticated;

-- 3. Approved training materials: students can read programme-level approved
--    materials without a cohort (e.g. curated external course links).
drop policy if exists training_materials_read on public.training_materials;
create policy training_materials_read on public.training_materials
  for select to authenticated
  using (
    (
      status = 'approved'
      and (
        (cohort_id is not null and public.is_cohort_member(cohort_id))
        or (cohort_id is null and program_id is not null and public.is_program_student(program_id))
      )
    )
    or created_by = auth.uid()
    or (cohort_id is not null and public.is_cohort_teacher(cohort_id))
    or public.has_permission('materials.approve')
  );

-- 4. Study materials: scope published rows to the student's audience instead of
--    exposing every published row to every signed-in account.
drop policy if exists sm_select_all on public.study_materials;
create policy sm_select_all on public.study_materials
  for select to authenticated
  using (
    public.is_portal_admin()
    or public.has_permission('students.manage')
    or public.has_permission('materials.manage')
    or public.has_permission('materials.approve')
    or public.has_permission('library.manage')
    or (
      published = true
      and (
        audience = 'all'
        or (program_id is not null and public.is_program_student(program_id))
        or (cohort_id is not null and public.is_cohort_member(cohort_id))
      )
    )
  );

-- 5. Timetable and grade settings: add the new leadership/academic roles.
drop policy if exists cohort_timetable_write_staff on public.cohort_timetable_slots;
create policy cohort_timetable_write_staff on public.cohort_timetable_slots
  for all to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active'
        and p.role in (
          'Super Admin', 'School Admin', 'Registrar', 'Teacher-Instructor',
          'Director of Education', 'Executive Assistant', 'CEO', 'Founder',
          'Program Director', 'Coordinator', 'Data Entry Officer'
        )
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active'
        and p.role in (
          'Super Admin', 'School Admin', 'Registrar', 'Teacher-Instructor',
          'Director of Education', 'Executive Assistant', 'CEO', 'Founder',
          'Program Director', 'Coordinator', 'Data Entry Officer'
        )
    )
  );

drop policy if exists grade_assessments_write_staff on public.grade_assessments;
create policy grade_assessments_write_staff on public.grade_assessments
  for all to authenticated
  using (
    public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  )
  with check (
    public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  );

drop policy if exists grade_evaluation_insert_staff on public.grade_evaluation_settings;
create policy grade_evaluation_insert_staff on public.grade_evaluation_settings
  for insert to authenticated
  with check (
    public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  );
drop policy if exists grade_evaluation_write_staff on public.grade_evaluation_settings;
create policy grade_evaluation_write_staff on public.grade_evaluation_settings
  for update to authenticated
  using (
    public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  )
  with check (
    public.has_permission('grades.manage')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'Active' and p.role = 'Executive Assistant'
    )
  );

-- 6. Self-paced learning: students may submit work and choose a pathway, but
--    cannot approve their own participation or grade their own submissions.
create or replace function public.protect_self_paced_submission_fields()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_role text;
begin
  if auth.uid() is null then return new; end if;
  select p.role into v_role from public.profiles p where p.id = auth.uid() and p.status = 'Active';
  if v_role = 'Student' then
    if tg_op = 'INSERT' then
      new.score := null;
      new.feedback := null;
      new.graded_by := null;
      new.graded_at := null;
      new.status := 'submitted';
    elsif tg_op = 'UPDATE' then
      if new.activity_id is distinct from old.activity_id or new.user_id is distinct from old.user_id then
        raise exception 'Submission identity cannot be changed';
      end if;
      if old.status = 'graded' then
        raise exception 'Graded submissions cannot be changed';
      end if;
      new.score := null;
      new.feedback := null;
      new.graded_by := null;
      new.graded_at := null;
      new.status := 'submitted';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists protect_self_paced_submission_fields on public.self_paced_submissions;
create trigger protect_self_paced_submission_fields
  before insert or update on public.self_paced_submissions
  for each row execute function public.protect_self_paced_submission_fields();

create or replace function public.protect_self_paced_participation_fields()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_requires boolean;
begin
  if auth.uid() is null then return new; end if;
  select p.role into v_role from public.profiles p where p.id = auth.uid() and p.status = 'Active';
  if v_role = 'Student' then
    select coalesce(pr.self_paced_requires_approval, false) into v_requires
    from public.programs pr where pr.id = new.program_id;

    if tg_op = 'INSERT' then
      new.approved_by := null;
      new.approved_at := null;
      new.requires_approval := coalesce(v_requires, false);
      new.status := case when coalesce(v_requires, false) then 'pending_approval' else 'active' end;
    elsif tg_op = 'UPDATE' then
      if new.user_id is distinct from old.user_id or new.program_id is distinct from old.program_id then
        raise exception 'Participation identity cannot be changed';
      end if;
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.requires_approval := old.requires_approval;
      if old.status in ('active', 'completed', 'pending_approval') then
        new.status := old.status;
      else
        new.status := case when coalesce(v_requires, false) then 'pending_approval' else 'active' end;
      end if;
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists protect_self_paced_participation_fields on public.self_paced_participations;
create trigger protect_self_paced_participation_fields
  before insert or update on public.self_paced_participations
  for each row execute function public.protect_self_paced_participation_fields();
