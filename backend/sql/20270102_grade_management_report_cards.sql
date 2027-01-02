-- Africa of Hope: grade management, academic approval, official report cards,
-- three-signature authorization, public verification, and email delivery.
-- Additive only. No student academic records are seeded by this migration.

create sequence if not exists public.report_card_serial_seq;

create table if not exists public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_date date not null,
  end_date date not null,
  status text not null default 'planned' check (status in ('planned','active','closed')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (length(btrim(name)) between 2 and 120)
);

create table if not exists public.reporting_periods (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  name text not null,
  sequence int not null default 1 check (sequence > 0),
  start_date date not null,
  end_date date not null,
  status text not null default 'planned' check (status in ('planned','open','closed')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, name),
  check (end_date >= start_date),
  check (length(btrim(name)) between 2 and 120)
);

create table if not exists public.grading_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  version int not null default 1 check (version > 0),
  description text not null default '',
  pass_mark numeric(5,2) not null default 50 check (pass_mark between 0 and 100),
  status text not null default 'draft' check (status in ('draft','submitted','approved','active','inactive')),
  policy_snapshot jsonb not null default '{}'::jsonb,
  submitted_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  activated_by uuid references public.profiles(id) on delete set null,
  activated_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, version)
);

create unique index if not exists grading_policies_one_active
  on public.grading_policies ((status)) where status = 'active';

create table if not exists public.grading_components (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.grading_policies(id) on delete cascade,
  component_key text not null,
  name text not null,
  max_points numeric(6,2) not null check (max_points > 0),
  sort_order int not null default 1 check (sort_order > 0),
  created_at timestamptz not null default now(),
  unique (policy_id, component_key),
  unique (policy_id, sort_order),
  check (component_key ~ '^[a-z0-9_]{2,40}$'),
  check (length(btrim(name)) between 1 and 120)
);

create table if not exists public.grading_bands (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.grading_policies(id) on delete cascade,
  grade text not null,
  min_percent numeric(5,2) not null check (min_percent between 0 and 100),
  max_percent numeric(5,2) not null check (max_percent between 0 and 100),
  remark text not null,
  sort_order int not null default 1 check (sort_order > 0),
  created_at timestamptz not null default now(),
  unique (policy_id, grade),
  check (max_percent > min_percent),
  check (length(btrim(grade)) between 1 and 12),
  check (length(btrim(remark)) between 1 and 160)
);

create table if not exists public.grade_sheets (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete restrict,
  program_id uuid not null references public.programs(id) on delete restrict,
  session_id uuid not null references public.academic_sessions(id) on delete restrict,
  period_id uuid not null references public.reporting_periods(id) on delete restrict,
  instructor_id uuid not null references public.profiles(id) on delete restrict,
  policy_id uuid not null references public.grading_policies(id) on delete restrict,
  policy_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (
    status in ('draft','submitted','under_review','returned_for_correction','resubmitted','approved','rejected','issued')
  ),
  class_remarks text not null default '',
  incomplete_exception_reason text,
  incomplete_exception_by uuid references public.profiles(id) on delete set null,
  incomplete_exception_at timestamptz,
  submitted_at timestamptz,
  submitted_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  returned_at timestamptz,
  returned_by uuid references public.profiles(id) on delete set null,
  rejected_at timestamptz,
  rejected_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  decision_note text,
  revision int not null default 1 check (revision > 0),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists grade_sheets_active_unique
  on public.grade_sheets (cohort_id, session_id, period_id)
  where status <> 'rejected';

create table if not exists public.grade_sheet_records (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.grade_sheets(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  total_score numeric(6,2) not null default 0,
  percentage numeric(6,2) not null default 0,
  final_grade text not null default '',
  academic_remark text not null default '',
  result_status text not null default 'Incomplete' check (result_status in ('Pass','Fail','Incomplete')),
  observations text not null default '',
  strengths text not null default '',
  improvement_areas text not null default '',
  recommendations text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sheet_id, student_id)
);

create table if not exists public.grade_sheet_scores (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.grade_sheet_records(id) on delete cascade,
  sheet_id uuid not null references public.grade_sheets(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  component_key text not null,
  component_name text not null,
  max_points numeric(6,2) not null check (max_points > 0),
  score numeric(6,2) check (score is null or (score >= 0 and score <= max_points)),
  sort_order int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (record_id, component_key)
);

create table if not exists public.grade_sheet_events (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.grade_sheets(id) on delete cascade,
  action text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.report_cards (
  id uuid primary key default gen_random_uuid(),
  report_id text not null unique,
  verification_code text not null unique,
  sheet_id uuid not null references public.grade_sheets(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  cohort_id uuid not null references public.cohorts(id) on delete restrict,
  program_id uuid not null references public.programs(id) on delete restrict,
  session_id uuid not null references public.academic_sessions(id) on delete restrict,
  period_id uuid not null references public.reporting_periods(id) on delete restrict,
  policy_id uuid not null references public.grading_policies(id) on delete restrict,
  version int not null default 1 check (version > 0),
  status text not null default 'pending_signatures' check (
    status in ('pending_signatures','issued','superseded','revoked')
  ),
  policy_snapshot jsonb not null default '{}'::jsonb,
  student_snapshot jsonb not null default '{}'::jsonb,
  scores_snapshot jsonb not null default '[]'::jsonb,
  attendance_snapshot jsonb not null default '{}'::jsonb,
  remarks_snapshot jsonb not null default '{}'::jsonb,
  class_remarks text not null default '',
  total_score numeric(6,2) not null default 0,
  percentage numeric(6,2) not null default 0,
  final_grade text not null default '',
  academic_remark text not null default '',
  result_status text not null default 'Incomplete',
  branding_snapshot jsonb not null default '{}'::jsonb,
  issue_date date,
  issued_at timestamptz,
  issued_by uuid references public.profiles(id) on delete set null,
  pdf_path text,
  supersedes_id uuid references public.report_cards(id) on delete set null,
  superseded_by_id uuid references public.report_cards(id) on delete set null,
  correction_reason text,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoke_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists report_cards_active_unique
  on public.report_cards (sheet_id, student_id)
  where status in ('pending_signatures','issued');

create table if not exists public.report_card_signatures (
  id uuid primary key default gen_random_uuid(),
  report_card_id uuid not null references public.report_cards(id) on delete cascade,
  role_key text not null check (role_key in ('cohort_sponsor','registrar','doe_ceo')),
  role_label text not null,
  signer_id uuid references public.profiles(id) on delete set null,
  signer_name text,
  signer_title text,
  signature_method text check (signature_method is null or signature_method in ('digital','upload')),
  signature_data text,
  status text not null default 'pending' check (status in ('pending','signed','declined')),
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (report_card_id, role_key)
);

create table if not exists public.report_card_events (
  id uuid primary key default gen_random_uuid(),
  report_card_id uuid not null references public.report_cards(id) on delete cascade,
  action text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ helpers
create or replace function public.is_grade_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_permission('grades.configure')
      or public.has_permission('grades.approve')
      or public.has_permission('grades.issue');
$$;

create or replace function public.is_grade_approver()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_permission('grades.approve');
$$;

-- Staff who can sign at least one report-card area (or are in a signer role).
-- Signers can read report cards so they can review and sign their own area.
create or replace function public.is_grade_signer()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_permission('grades.sign_cohort_sponsor')
      or public.has_permission('grades.sign_registrar')
      or public.has_permission('grades.sign_doe_ceo')
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.status = 'Active'
          and p.role in (
            'School Admin','Program Director','Coordinator','Registrar',
            'Director of Education','CEO','Founder'
          )
      );
$$;

create or replace function public._is_active_profile(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p_id and status = 'Active');
$$;

create or replace function public._can_access_grade_sheet(p_sheet_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_grade_admin()
      or exists (
        select 1 from public.grade_sheets s
        where s.id = p_sheet_id
          and (
            s.instructor_id = auth.uid()
            or public.is_cohort_teacher(s.cohort_id)
            or exists (
              select 1 from public.cohort_facilitators cf
              where cf.cohort_id = s.cohort_id and cf.staff_id = auth.uid()
            )
          )
      );
$$;

create or replace function public._can_access_report_card(p_report_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_grade_admin()
      or public.is_grade_signer()
      or exists (
        select 1 from public.report_cards rc
        where rc.id = p_report_id
          and (
            (rc.student_id = auth.uid() and rc.status in ('issued','superseded'))
            or exists (
              select 1 from public.grade_sheets s
              where s.id = rc.sheet_id
                and rc.status in ('issued','superseded')
                and (
                  s.instructor_id = auth.uid()
                  or public.is_cohort_teacher(s.cohort_id)
                  or exists (
                    select 1 from public.cohort_facilitators cf
                    where cf.cohort_id = s.cohort_id and cf.staff_id = auth.uid()
                  )
                )
            )
          )
      );
$$;

create or replace function public._build_policy_snapshot(p_policy_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'version', p.version,
    'description', p.description,
    'pass_mark', p.pass_mark,
    'status', p.status,
    'approved_at', p.approved_at,
    'components', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', c.component_key,
        'name', c.name,
        'max_points', c.max_points,
        'sort_order', c.sort_order
      ) order by c.sort_order)
      from public.grading_components c where c.policy_id = p.id
    ), '[]'::jsonb),
    'bands', coalesce((
      select jsonb_agg(jsonb_build_object(
        'grade', b.grade,
        'min_percent', b.min_percent,
        'max_percent', b.max_percent,
        'remark', b.remark
      ) order by b.min_percent)
      from public.grading_bands b where b.policy_id = p.id
    ), '[]'::jsonb)
  )
  from public.grading_policies p
  where p.id = p_policy_id;
$$;

create or replace function public._validate_grading_policy(p_policy_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_total numeric;
  v_band record;
  v_prev_max numeric := null;
  v_grade_count int;
begin
  select count(*), coalesce(sum(max_points), 0) into v_count, v_total
  from public.grading_components where policy_id = p_policy_id;
  if v_count = 0 then
    raise exception 'Add at least one assessment component.' using errcode = 'P0001';
  end if;
  if abs(v_total - 100) > 0.001 then
    raise exception 'Component maximum points must total exactly 100 (currently %).', v_total using errcode = 'P0001';
  end if;

  select count(*) into v_grade_count from public.grading_bands where policy_id = p_policy_id;
  if v_grade_count = 0 then
    raise exception 'Add the approved grading scale.' using errcode = 'P0001';
  end if;

  for v_band in
    select grade, min_percent, max_percent, remark
    from public.grading_bands where policy_id = p_policy_id order by min_percent
  loop
    if v_prev_max is null then
      if abs(v_band.min_percent) > 0.001 then
        raise exception 'The grading scale must start at 0%%.' using errcode = 'P0001';
      end if;
    else
      if v_band.min_percent <= v_prev_max then
        raise exception 'Grading bands overlap at % (% to %).', v_band.grade, v_band.min_percent, v_band.max_percent using errcode = 'P0001';
      end if;
      if v_band.min_percent - v_prev_max > 0.011 then
        raise exception 'Grading scale has a gap before % %.', v_band.grade, v_band.min_percent using errcode = 'P0001';
      end if;
    end if;
    v_prev_max := v_band.max_percent;
  end loop;

  if v_prev_max is null or abs(v_prev_max - 100) > 0.001 then
    raise exception 'The grading scale must end at 100%%.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public._get_policy_band(p_policy jsonb, p_percentage numeric)
returns table(grade text, remark text) language plpgsql stable security definer set search_path = public as $$
declare
  v_band jsonb;
begin
  if p_percentage is null then
    return;
  end if;
  for v_band in select value from jsonb_array_elements(coalesce(p_policy->'bands','[]'::jsonb)) loop
    if p_percentage >= (v_band->>'min_percent')::numeric
       and p_percentage <= (v_band->>'max_percent')::numeric then
      grade := v_band->>'grade';
      remark := v_band->>'remark';
      return next;
      return;
    end if;
  end loop;
end;
$$;

create or replace function public._insert_grade_event(
  p_sheet_id uuid, p_action text, p_note text default null, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text := '';
  v_role text := '';
begin
  select coalesce(nullif(p.full_name,''), p.name, 'System'), p.role
    into v_name, v_role from public.profiles p where p.id = auth.uid();
  insert into public.grade_sheet_events(sheet_id, action, actor_id, actor_name, actor_role, note, details)
  values (p_sheet_id, p_action, auth.uid(), coalesce(v_name,'System'), coalesce(v_role,''), p_note, coalesce(p_details,'{}'::jsonb));
end;
$$;

create or replace function public._insert_report_event(
  p_report_id uuid, p_action text, p_note text default null, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text := '';
  v_role text := '';
begin
  select coalesce(nullif(p.full_name,''), p.name, 'System'), p.role
    into v_name, v_role from public.profiles p where p.id = auth.uid();
  insert into public.report_card_events(report_card_id, action, actor_id, actor_name, actor_role, note, details)
  values (p_report_id, p_action, auth.uid(), coalesce(v_name,'System'), coalesce(v_role,''), p_note, coalesce(p_details,'{}'::jsonb));
end;
$$;

create or replace function public._notify_grade_recipient(
  p_recipient uuid, p_kind text, p_title text, p_body text,
  p_entity_type text, p_entity_id text, p_url text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_recipient is null or p_recipient = auth.uid() then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_recipient and status = 'Active') then
    return;
  end if;
  insert into public.notifications(recipient_id, user_id, kind, title, body, entity_type, entity_id, url)
  values (
    p_recipient, p_recipient, p_kind,
    left(coalesce(nullif(btrim(p_title),''),'Notification'), 250),
    coalesce(p_body,''), p_entity_type, nullif(p_entity_id,'')::uuid, p_url
  );
end;
$$;

create or replace function public._notify_grade_admins(
  p_kind text, p_title text, p_body text, p_entity_type text, p_entity_id text, p_url text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_admin record;
begin
  for v_admin in
    select distinct p.id
    from public.profiles p
    where p.status = 'Active'
      and (
        p.role = 'Super Admin'
        or exists (
          select 1 from public.role_permissions rp
          where rp.role = p.role and rp.permission in ('grades.approve','grades.issue')
        )
      )
  loop
    perform public._notify_grade_recipient(v_admin.id, p_kind, p_title, p_body, p_entity_type, p_entity_id, p_url);
  end loop;
end;
$$;

create or replace function public._recompute_grade_sheet_record(p_record_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_record record;
  v_sheet record;
  v_comp jsonb;
  v_score numeric;
  v_total numeric := 0;
  v_total_possible numeric := 0;
  v_missing int := 0;
  v_pct numeric := 0;
  v_grade text := '';
  v_remark text := '';
  v_status text;
  v_pass numeric := 50;
begin
  select * into v_record from public.grade_sheet_records where id = p_record_id;
  if v_record.id is null then
    return;
  end if;
  select * into v_sheet from public.grade_sheets where id = v_record.sheet_id;
  v_pass := coalesce((v_sheet.policy_snapshot->>'pass_mark')::numeric, 50);

  for v_comp in select value from jsonb_array_elements(coalesce(v_sheet.policy_snapshot->'components','[]'::jsonb)) loop
    v_total_possible := v_total_possible + coalesce((v_comp->>'max_points')::numeric, 0);
    select gs.score into v_score
    from public.grade_sheet_scores gs
    where gs.record_id = p_record_id and gs.component_key = v_comp->>'key';
    if v_score is null then
      v_missing := v_missing + 1;
    else
      v_total := v_total + v_score;
    end if;
  end loop;

  v_pct := case when v_total_possible > 0 then round((v_total / v_total_possible) * 100, 2) else 0 end;
  select grade, remark into v_grade, v_remark
  from public._get_policy_band(v_sheet.policy_snapshot, v_pct);
  v_status := case
    when v_missing > 0 then 'Incomplete'
    when v_pct >= v_pass then 'Pass'
    else 'Fail'
  end;

  update public.grade_sheet_records
  set total_score = round(v_total, 2),
      percentage = v_pct,
      final_grade = coalesce(v_grade, ''),
      academic_remark = coalesce(v_remark, ''),
      result_status = v_status,
      updated_at = now()
  where id = p_record_id;
end;
$$;

create or replace function public._grade_sheet_missing_count(p_sheet_id uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int
  from public.grade_sheet_records r
  where r.sheet_id = p_sheet_id
    and exists (
      select 1
      from jsonb_array_elements(coalesce((select policy_snapshot->'components' from public.grade_sheets where id = p_sheet_id),'[]'::jsonb)) c
      where not exists (
        select 1 from public.grade_sheet_scores gs
        where gs.record_id = r.id and gs.component_key = c->>'key' and gs.score is not null
      )
    );
$$;

create or replace function public._grade_sheet_bundle_internal(p_sheet_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sheet', to_jsonb(s) || jsonb_build_object(
      'cohort_name', c.name,
      'program_title', pr.name,
      'instructor_name', coalesce(nullif(ip.full_name,''), ip.name, ''),
      'session_name', se.name,
      'period_name', pe.name,
      'policy_name', s.policy_snapshot->>'name',
      'policy_version', s.policy_snapshot->>'version'
    ),
    'policy', s.policy_snapshot,
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'record_id', r.id,
        'student_id', r.student_id,
        'student_name', coalesce(nullif(sp.full_name,''), sp.name, 'Student'),
        'student_number', coalesce(sp.account_number::text, ''),
        'total_score', r.total_score,
        'percentage', r.percentage,
        'final_grade', r.final_grade,
        'academic_remark', r.academic_remark,
        'result_status', r.result_status,
        'observations', r.observations,
        'strengths', r.strengths,
        'improvement_areas', r.improvement_areas,
        'recommendations', r.recommendations,
        'scores', coalesce((
          select jsonb_object_agg(gs.component_key, gs.score)
          from public.grade_sheet_scores gs where gs.record_id = r.id
        ), '{}'::jsonb)
      ) order by coalesce(nullif(sp.full_name,''), sp.name, 'Student'))
      from public.grade_sheet_records r
      join public.profiles sp on sp.id = r.student_id
      where r.sheet_id = s.id
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'action', e.action, 'actor_name', e.actor_name, 'actor_role', e.actor_role,
        'note', e.note, 'details', e.details, 'created_at', e.created_at
      ) order by e.created_at desc)
      from public.grade_sheet_events e where e.sheet_id = s.id
    ), '[]'::jsonb)
  )
  from public.grade_sheets s
  join public.cohorts c on c.id = s.cohort_id
  join public.programs pr on pr.id = s.program_id
  join public.profiles ip on ip.id = s.instructor_id
  join public.academic_sessions se on se.id = s.session_id
  join public.reporting_periods pe on pe.id = s.period_id
  where s.id = p_sheet_id;
$$;

create or replace function public._report_card_bundle_internal(p_report_card_id uuid, p_include_events boolean default true)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(rc) || jsonb_build_object(
    'signatures', coalesce((
      select jsonb_agg(to_jsonb(sig) order by case sig.role_key
        when 'cohort_sponsor' then 1 when 'registrar' then 2 when 'doe_ceo' then 3 else 4 end)
      from public.report_card_signatures sig where sig.report_card_id = rc.id
    ), '[]'::jsonb),
    'events', case when p_include_events then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'action', e.action, 'actor_name', e.actor_name, 'actor_role', e.actor_role,
        'note', e.note, 'details', e.details, 'created_at', e.created_at
      ) order by e.created_at desc)
      from public.report_card_events e where e.report_card_id = rc.id
    ), '[]'::jsonb) else '[]'::jsonb end
  )
  from public.report_cards rc
  where rc.id = p_report_card_id;
$$;

create or replace function public._new_report_identifiers()
returns table(report_id text, verification_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from now())::int;
  v_seq bigint := nextval('public.report_card_serial_seq');
  v_code text;
begin
  report_id := 'AOH-RPT-' || v_year::text || '-' || lpad(v_seq::text, 6, '0');
  loop
    v_code := upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text || random()::text), 1, 10));
    exit when not exists (select 1 from public.report_cards rc where rc.verification_code = v_code);
  end loop;
  verification_code := v_code;
  return next;
end;
$$;

-- ------------------------------------------------------------ config RPCs
create or replace function public.save_grading_policy(
  p_policy_id uuid, p_name text, p_description text, p_pass_mark numeric,
  p_components jsonb, p_bands jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_version int;
  v_status text;
  v_item jsonb;
  v_ord int := 0;
  v_key text;
  v_name text;
  v_max numeric;
  v_grade text;
  v_min numeric;
  v_max_pct numeric;
  v_remark text;
begin
  if not public.has_permission('grades.configure') then
    raise exception 'You are not authorized to configure grading policies.' using errcode = '42501';
  end if;
  if p_name is null or length(btrim(p_name)) < 2 or length(btrim(p_name)) > 120 then
    raise exception 'Enter a policy name (2 to 120 characters).' using errcode = 'P0001';
  end if;
  if p_pass_mark is null or p_pass_mark < 0 or p_pass_mark > 100 then
    raise exception 'Pass mark must be between 0 and 100.' using errcode = 'P0001';
  end if;
  if p_components is null or jsonb_typeof(p_components) <> 'array' or jsonb_array_length(p_components) = 0 then
    raise exception 'Add at least one assessment component.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_components) > 20 then
    raise exception 'A policy can have at most 20 assessment components.' using errcode = 'P0001';
  end if;
  if p_bands is null or jsonb_typeof(p_bands) <> 'array' or jsonb_array_length(p_bands) = 0 then
    raise exception 'Add the approved grading scale.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_bands) > 30 then
    raise exception 'A grading scale can have at most 30 bands.' using errcode = 'P0001';
  end if;

  if p_policy_id is null then
    select coalesce(max(version), 0) + 1 into v_version
    from public.grading_policies where lower(name) = lower(btrim(p_name));
    insert into public.grading_policies(name, version, description, pass_mark, status, created_by)
    values (btrim(p_name), v_version, coalesce(p_description, ''), p_pass_mark, 'draft', auth.uid())
    returning id into v_id;
  else
    select id, status into v_id, v_status from public.grading_policies where id = p_policy_id for update;
    if v_id is null then raise exception 'Grading policy not found.' using errcode = 'P0002'; end if;
    if v_status <> 'draft' then
      raise exception 'Only draft policies can be edited. Create a new version to change an approved policy.' using errcode = 'P0001';
    end if;
    update public.grading_policies
    set name = btrim(p_name), description = coalesce(p_description,''), pass_mark = p_pass_mark, updated_at = now()
    where id = p_policy_id;
    delete from public.grading_components where policy_id = p_policy_id;
    delete from public.grading_bands where policy_id = p_policy_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_components) loop
    v_ord := v_ord + 1;
    v_key := lower(btrim(coalesce(v_item->>'key', '')));
    if v_key = '' then
      v_key := 'component_' || v_ord::text;
    end if;
    if v_key !~ '^[a-z0-9_]{2,40}$' then
      raise exception 'Component key "%" must use 2 to 40 lowercase letters, numbers, or underscores.', v_key using errcode = 'P0001';
    end if;
    v_name := btrim(coalesce(v_item->>'name',''));
    if length(v_name) < 1 or length(v_name) > 120 then
      raise exception 'Component % needs a name.', v_ord using errcode = 'P0001';
    end if;
    begin
      v_max := (v_item->>'max_points')::numeric;
    exception when others then
      raise exception 'Enter a valid maximum points value for % .', v_name using errcode = 'P0001';
    end;
    if v_max is null or v_max <= 0 then
      raise exception 'Maximum points for % must be greater than zero.', v_name using errcode = 'P0001';
    end if;
    insert into public.grading_components(policy_id, component_key, name, max_points, sort_order)
    values (v_id, v_key, v_name, v_max, v_ord);
  end loop;

  v_ord := 0;
  for v_item in select value from jsonb_array_elements(p_bands) loop
    v_ord := v_ord + 1;
    v_grade := btrim(coalesce(v_item->>'grade',''));
    v_remark := btrim(coalesce(v_item->>'remark',''));
    if length(v_grade) < 1 or length(v_grade) > 12 then
      raise exception 'Band % needs a grade label (1 to 12 characters).', v_ord using errcode = 'P0001';
    end if;
    if length(v_remark) < 1 or length(v_remark) > 160 then
      raise exception 'Band % needs a remark.', v_ord using errcode = 'P0001';
    end if;
    begin
      v_min := (v_item->>'min_percent')::numeric;
      v_max_pct := (v_item->>'max_percent')::numeric;
    exception when others then
      raise exception 'Enter valid percentages for band %.', v_grade using errcode = 'P0001';
    end;
    insert into public.grading_bands(policy_id, grade, min_percent, max_percent, remark, sort_order)
    values (v_id, v_grade, v_min, v_max_pct, v_remark, v_ord);
  end loop;

  perform public._validate_grading_policy(v_id);
  update public.grading_policies
  set policy_snapshot = public._build_policy_snapshot(v_id), updated_at = now()
  where id = v_id;
  return v_id;
end;
$$;

create or replace function public.set_grading_policy_status(p_policy_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_policy public.grading_policies;
begin
  if p_status in ('approved','active') then
    if not public.has_permission('grades.approve') then
      raise exception 'You are not authorized to approve or activate grading policies.' using errcode = '42501';
    end if;
  else
    if not public.has_permission('grades.configure') then
      raise exception 'You are not authorized to configure grading policies.' using errcode = '42501';
    end if;
  end if;
  select * into v_policy from public.grading_policies where id = p_policy_id for update;
  if v_policy.id is null then raise exception 'Grading policy not found.' using errcode = 'P0002'; end if;

  if p_status = 'submitted' and v_policy.status = 'draft' then
    perform public._validate_grading_policy(p_policy_id);
    update public.grading_policies
    set status = 'submitted', submitted_by = auth.uid(), submitted_at = now(),
        policy_snapshot = public._build_policy_snapshot(p_policy_id), updated_at = now()
    where id = p_policy_id;
  elsif p_status = 'approved' and v_policy.status = 'submitted' then
    perform public._validate_grading_policy(p_policy_id);
    update public.grading_policies
    set status = 'approved', approved_by = auth.uid(), approved_at = now(),
        policy_snapshot = public._build_policy_snapshot(p_policy_id), updated_at = now()
    where id = p_policy_id;
  elsif p_status = 'active' and v_policy.status = 'approved' then
    perform public._validate_grading_policy(p_policy_id);
    update public.grading_policies set status = 'inactive', updated_at = now()
    where status = 'active' and id <> p_policy_id;
    update public.grading_policies
    set status = 'active', activated_by = auth.uid(), activated_at = now(),
        policy_snapshot = public._build_policy_snapshot(p_policy_id), updated_at = now()
    where id = p_policy_id;
  elsif p_status = 'inactive' and v_policy.status = 'active' then
    update public.grading_policies set status = 'inactive', updated_at = now() where id = p_policy_id;
  else
    raise exception 'Invalid policy status change: % to %.', v_policy.status, p_status using errcode = 'P0001';
  end if;
  return public._build_policy_snapshot(p_policy_id);
end;
$$;

-- ---------------------------------------------------------- grade sheet RPCs
create or replace function public.ensure_grade_sheet(
  p_cohort_id uuid, p_session_id uuid, p_period_id uuid, p_policy_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cohort public.cohorts;
  v_period public.reporting_periods;
  v_policy public.grading_policies;
  v_sheet public.grade_sheets;
  v_students int;
  v_snapshot jsonb;
begin
  if auth.uid() is null or not public._is_active_profile(auth.uid()) then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  select * into v_cohort from public.cohorts where id = p_cohort_id;
  if v_cohort.id is null then raise exception 'Cohort not found.' using errcode = 'P0002'; end if;
  if v_cohort.teacher_id is null then
    raise exception 'Assign an instructor to this cohort before opening a grade sheet.' using errcode = 'P0001';
  end if;
  if not (
    public.is_grade_admin()
    or v_cohort.teacher_id = auth.uid()
    or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = p_cohort_id and cf.staff_id = auth.uid())
  ) then
    raise exception 'You can only manage grade sheets for your assigned cohort.' using errcode = '42501';
  end if;

  select * into v_period from public.reporting_periods
  where id = p_period_id and session_id = p_session_id;
  if v_period.id is null then
    raise exception 'Select a reporting period that belongs to the academic session.' using errcode = 'P0001';
  end if;

  if p_policy_id is not null then
    select * into v_policy from public.grading_policies where id = p_policy_id and status = 'active';
  else
    select * into v_policy from public.grading_policies where status = 'active' limit 1;
  end if;
  if v_policy.id is null then
    raise exception 'No active grading policy. Ask an administrator to approve and activate one.' using errcode = 'P0001';
  end if;

  select * into v_sheet from public.grade_sheets
  where cohort_id = p_cohort_id and session_id = p_session_id and period_id = p_period_id
    and status <> 'rejected'
  order by created_at desc limit 1;
  if v_sheet.id is not null then
    return to_jsonb(v_sheet);
  end if;

  v_snapshot := public._build_policy_snapshot(v_policy.id);
  insert into public.grade_sheets(
    cohort_id, program_id, session_id, period_id, instructor_id, policy_id, policy_snapshot, status, created_by
  ) values (
    p_cohort_id, v_cohort.program_id, p_session_id, p_period_id, v_cohort.teacher_id, v_policy.id, v_snapshot, 'draft', auth.uid()
  ) returning * into v_sheet;

  insert into public.grade_sheet_records(sheet_id, student_id)
  select v_sheet.id, p.id
  from public.profiles p
  where p.role = 'Student' and p.status = 'Active'
    and (
      exists (select 1 from public.cohort_students cs where cs.cohort_id = p_cohort_id and cs.student_id = p.id and cs.active = true)
      or exists (select 1 from public.course_enrollments ce where ce.cohort_id = p_cohort_id and ce.student_id = p.id and ce.status in ('approved','active'))
    );
  get diagnostics v_students = row_count;
  if v_students = 0 then
    delete from public.grade_sheets where id = v_sheet.id;
    raise exception 'This cohort has no active students.' using errcode = 'P0001';
  end if;

  insert into public.grade_sheet_scores(record_id, sheet_id, student_id, component_key, component_name, max_points, sort_order, score)
  select r.id, v_sheet.id, r.student_id, c->>'key', c->>'name', (c->>'max_points')::numeric, (c->>'sort_order')::int, null
  from public.grade_sheet_records r
  cross join jsonb_array_elements(v_snapshot->'components') c
  where r.sheet_id = v_sheet.id;

  perform public._insert_grade_event(v_sheet.id, 'created', 'Grade sheet opened', jsonb_build_object('policy_id', v_policy.id, 'students', v_students));
  return to_jsonb(v_sheet);
end;
$$;

create or replace function public.get_grade_sheet_bundle(p_sheet_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._can_access_grade_sheet(p_sheet_id) then
    raise exception 'You do not have access to this grade sheet.' using errcode = '42501';
  end if;
  return public._grade_sheet_bundle_internal(p_sheet_id);
end;
$$;

create or replace function public.list_grade_sheets()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'cohort_id', s.cohort_id,
    'cohort_name', c.name,
    'program_id', s.program_id,
    'program_title', pr.name,
    'instructor_id', s.instructor_id,
    'instructor_name', coalesce(nullif(ip.full_name,''), ip.name, ''),
    'session_id', s.session_id,
    'session_name', se.name,
    'period_id', s.period_id,
    'period_name', pe.name,
    'policy_id', s.policy_id,
    'policy_name', coalesce(s.policy_snapshot->>'name',''),
    'policy_version', coalesce(s.policy_snapshot->>'version',''),
    'status', s.status,
    'class_remarks', s.class_remarks,
    'incomplete_exception_reason', s.incomplete_exception_reason,
    'submitted_at', s.submitted_at,
    'reviewed_at', s.reviewed_at,
    'approved_at', s.approved_at,
    'returned_at', s.returned_at,
    'rejected_at', s.rejected_at,
    'decision_note', s.decision_note,
    'revision', s.revision,
    'updated_at', s.updated_at,
    'student_count', (select count(*) from public.grade_sheet_records r where r.sheet_id = s.id),
    'missing_count', (select count(*) from public.grade_sheet_records r where r.sheet_id = s.id and r.result_status = 'Incomplete'),
    'student_ids', coalesce((select jsonb_agg(r.student_id) from public.grade_sheet_records r where r.sheet_id = s.id), '[]'::jsonb),
    'student_names', coalesce((
      select jsonb_agg(coalesce(nullif(p.full_name,''), p.name, 'Student'))
      from public.grade_sheet_records r join public.profiles p on p.id = r.student_id where r.sheet_id = s.id
    ), '[]'::jsonb)
  ) order by s.updated_at desc), '[]'::jsonb)
  into v_result
  from public.grade_sheets s
  join public.cohorts c on c.id = s.cohort_id
  join public.programs pr on pr.id = s.program_id
  join public.profiles ip on ip.id = s.instructor_id
  join public.academic_sessions se on se.id = s.session_id
  join public.reporting_periods pe on pe.id = s.period_id
  where public.is_grade_admin()
     or s.instructor_id = auth.uid()
     or public.is_cohort_teacher(s.cohort_id)
     or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = s.cohort_id and cf.staff_id = auth.uid());
  return coalesce(v_result, '[]'::jsonb);
end;
$$;

create or replace function public.save_grade_sheet_draft(
  p_sheet_id uuid, p_rows jsonb, p_class_remarks text default null, p_exception_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
  v_row jsonb;
  v_student uuid;
  v_record public.grade_sheet_records;
  v_comp jsonb;
  v_key text;
  v_raw text;
  v_score numeric;
  v_max numeric;
  v_old record;
  v_changes jsonb := '[]'::jsonb;
  v_scores_changed int := 0;
  v_changed_students int := 0;
  v_remarks jsonb;
  v_old_obs text;
  v_old_str text;
  v_old_imp text;
  v_old_rec text;
begin
  if auth.uid() is null or not public._is_active_profile(auth.uid()) then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;
  if v_sheet.status not in ('draft','returned_for_correction') then
    raise exception 'This grade sheet is locked. It can be edited only while draft or returned for correction.' using errcode = 'P0001';
  end if;
  if not (
    v_sheet.instructor_id = auth.uid()
    or public.is_cohort_teacher(v_sheet.cohort_id)
    or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = v_sheet.cohort_id and cf.staff_id = auth.uid())
  ) then
    raise exception 'Only the assigned instructor can edit this grade sheet.' using errcode = '42501';
  end if;
  if p_exception_reason is not null and length(btrim(p_exception_reason)) > 0 then
    if not public.has_permission('grades.approve') then
      raise exception 'Only an authorized administrator can record an incomplete-sheet exception.' using errcode = '42501';
    end if;
    if length(btrim(p_exception_reason)) < 5 then
      raise exception 'Give a clear reason for the incomplete-sheet exception.' using errcode = 'P0001';
    end if;
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Score rows are required.' using errcode = 'P0001';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_student := (v_row->>'student_id')::uuid;
    select * into v_record from public.grade_sheet_records
    where sheet_id = p_sheet_id and student_id = v_student for update;
    if v_record.id is null then
      raise exception 'Student is not part of this grade sheet.' using errcode = 'P0001';
    end if;
    v_changed_students := v_changed_students + 1;

    for v_comp in select value from jsonb_array_elements(coalesce(v_sheet.policy_snapshot->'components','[]'::jsonb)) loop
      v_key := v_comp->>'key';
      v_max := (v_comp->>'max_points')::numeric;
      v_raw := nullif(btrim(coalesce(v_row->'scores'->>v_key, '')), '');
      if v_raw is null then
        v_score := null;
      else
        begin
          v_score := v_raw::numeric;
        exception when others then
          raise exception 'Score for % must be a number.', v_comp->>'name' using errcode = 'P0001';
        end;
        if v_score < 0 or v_score > v_max then
          raise exception 'Score for % must be between 0 and %.', v_comp->>'name', v_max using errcode = 'P0001';
        end if;
      end if;

      select score into v_old from public.grade_sheet_scores
      where record_id = v_record.id and component_key = v_key;
      if v_old.score is distinct from v_score then
        insert into public.grade_sheet_scores(record_id, sheet_id, student_id, component_key, component_name, max_points, sort_order, score, updated_at)
        values (v_record.id, p_sheet_id, v_student, v_key, v_comp->>'name', v_max, coalesce((v_comp->>'sort_order')::int, 1), v_score, now())
        on conflict (record_id, component_key) do update
          set component_name = excluded.component_name, max_points = excluded.max_points,
              sort_order = excluded.sort_order, score = excluded.score, updated_at = now();
        v_scores_changed := v_scores_changed + 1;
        v_changes := v_changes || jsonb_build_array(jsonb_build_object(
          'student_id', v_student, 'component_key', v_key, 'from', v_old.score, 'to', v_score
        ));
      end if;
    end loop;

    v_remarks := coalesce(v_row->'remarks','{}'::jsonb);
    v_old_obs := v_record.observations;
    v_old_str := v_record.strengths;
    v_old_imp := v_record.improvement_areas;
    v_old_rec := v_record.recommendations;
    update public.grade_sheet_records
    set observations = coalesce(nullif(btrim(coalesce(v_remarks->>'observations','')), ''), case when v_remarks ? 'observations' then '' else observations end),
        strengths = coalesce(nullif(btrim(coalesce(v_remarks->>'strengths','')), ''), case when v_remarks ? 'strengths' then '' else strengths end),
        improvement_areas = coalesce(nullif(btrim(coalesce(v_remarks->>'improvement_areas','')), ''), case when v_remarks ? 'improvement_areas' then '' else improvement_areas end),
        recommendations = coalesce(nullif(btrim(coalesce(v_remarks->>'recommendations','')), ''), case when v_remarks ? 'recommendations' then '' else recommendations end),
        updated_at = now()
    where id = v_record.id;

    perform public._recompute_grade_sheet_record(v_record.id);
  end loop;

  if p_class_remarks is not null and p_class_remarks is distinct from v_sheet.class_remarks then
    update public.grade_sheets set class_remarks = p_class_remarks, updated_at = now() where id = p_sheet_id;
  end if;
  if p_exception_reason is not null and length(btrim(p_exception_reason)) > 0 then
    update public.grade_sheets
    set incomplete_exception_reason = btrim(p_exception_reason), incomplete_exception_by = auth.uid(),
        incomplete_exception_at = now(), updated_at = now()
    where id = p_sheet_id;
  end if;

  if v_scores_changed > 0 or (p_class_remarks is not null and p_class_remarks is distinct from v_sheet.class_remarks)
     or (p_exception_reason is not null and length(btrim(p_exception_reason)) > 0) then
    perform public._insert_grade_event(
      p_sheet_id, 'draft_saved', null,
      jsonb_build_object('students_updated', v_changed_students, 'scores_changed', v_scores_changed, 'changes', v_changes)
    );
  end if;
  update public.grade_sheets set updated_at = now() where id = p_sheet_id;
  return public._grade_sheet_bundle_internal(p_sheet_id);
end;
$$;

create or replace function public.record_grade_sheet_exception(p_sheet_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
begin
  if not public.has_permission('grades.approve') then
    raise exception 'You are not authorized to record a grade sheet exception.' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Give a clear reason for the incomplete-sheet exception.' using errcode = 'P0001';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;
  if v_sheet.status not in ('draft','returned_for_correction','submitted','under_review','resubmitted') then
    raise exception 'An exception cannot be recorded at this stage.' using errcode = 'P0001';
  end if;
  update public.grade_sheets
  set incomplete_exception_reason = btrim(p_reason), incomplete_exception_by = auth.uid(),
      incomplete_exception_at = now(), updated_at = now()
  where id = p_sheet_id;
  perform public._insert_grade_event(p_sheet_id, 'incomplete_exception_recorded', btrim(p_reason), jsonb_build_object('missing_students', public._grade_sheet_missing_count(p_sheet_id)));
  perform public._notify_grade_recipient(
    v_sheet.instructor_id, 'grade-sheet-exception', 'Incomplete grade sheet exception recorded',
    'An administrator recorded an exception for a grade sheet: ' || btrim(p_reason),
    'grade_sheet', p_sheet_id::text, '/?push_view=assessments'
  );
  return public._grade_sheet_bundle_internal(p_sheet_id);
end;
$$;

create or replace function public.submit_grade_sheet(p_sheet_id uuid, p_exception_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
  v_missing int;
  v_status text;
  v_action text;
  v_actor_name text;
begin
  if auth.uid() is null or not public._is_active_profile(auth.uid()) then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;
  if not (
    v_sheet.instructor_id = auth.uid()
    or public.is_cohort_teacher(v_sheet.cohort_id)
    or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = v_sheet.cohort_id and cf.staff_id = auth.uid())
  ) then
    raise exception 'Only the assigned instructor can submit this grade sheet.' using errcode = '42501';
  end if;
  if v_sheet.status in ('submitted','under_review','resubmitted','approved','issued') then
    raise exception 'This grade sheet has already been submitted.' using errcode = 'P0001';
  end if;
  if v_sheet.status = 'rejected' then
    raise exception 'This grade sheet was rejected and cannot be resubmitted.' using errcode = 'P0001';
  end if;
  if v_sheet.status not in ('draft','returned_for_correction') then
    raise exception 'This grade sheet cannot be submitted in its current status.' using errcode = 'P0001';
  end if;

  if p_exception_reason is not null and length(btrim(p_exception_reason)) > 0 then
    if not public.has_permission('grades.approve') then
      raise exception 'Only an authorized administrator can record an incomplete-sheet exception.' using errcode = '42501';
    end if;
    if length(btrim(p_exception_reason)) < 5 then
      raise exception 'Give a clear reason for the incomplete-sheet exception.' using errcode = 'P0001';
    end if;
    update public.grade_sheets
    set incomplete_exception_reason = btrim(p_exception_reason), incomplete_exception_by = auth.uid(),
        incomplete_exception_at = now()
    where id = p_sheet_id;
    v_sheet.incomplete_exception_reason := btrim(p_exception_reason);
  end if;

  v_missing := public._grade_sheet_missing_count(p_sheet_id);
  if v_missing > 0 and coalesce(length(btrim(v_sheet.incomplete_exception_reason)), 0) = 0 then
    raise exception 'This grade sheet has missing scores for % student(s). Complete every score, or ask an administrator to record an incomplete-sheet exception with a reason.', v_missing using errcode = 'P0001';
  end if;

  -- freeze the approved policy version used by this sheet
  if (select status from public.grading_policies where id = v_sheet.policy_id) not in ('approved','active','inactive') then
    raise exception 'The grading policy for this sheet is not approved.' using errcode = 'P0001';
  end if;
  update public.grade_sheets
  set policy_snapshot = public._build_policy_snapshot(v_sheet.policy_id),
      status = case when v_sheet.status = 'returned_for_correction' then 'resubmitted' else 'submitted' end,
      submitted_at = now(), submitted_by = auth.uid(),
      decision_note = case when v_sheet.status = 'returned_for_correction' then null else decision_note end,
      revision = case when v_sheet.status = 'returned_for_correction' then revision + 1 else revision end,
      updated_at = now()
  where id = p_sheet_id
  returning * into v_sheet;
  v_status := v_sheet.status;
  v_action := case when v_status = 'resubmitted' then 'resubmitted' else 'submitted' end;

  perform public._insert_grade_event(p_sheet_id, v_action, null, jsonb_build_object('missing_students', v_missing, 'revision', v_sheet.revision));
  perform public._notify_grade_admins(
    'grade-sheet-' || v_action,
    case when v_action = 'resubmitted' then 'Grade sheet resubmitted for approval' else 'Grade sheet submitted for approval' end,
    'A grade sheet for ' || coalesce(v_sheet.policy_snapshot->>'name','') || ' is ready for review.',
    'grade_sheet', p_sheet_id::text, '/?push_view=report-cards'
  );
  return to_jsonb(v_sheet);
end;
$$;

create or replace function public.review_grade_sheet(p_sheet_id uuid, p_action text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
  v_note text := nullif(btrim(coalesce(p_note,'')), '');
  v_title text;
  v_body text;
begin
  if not public.has_permission('grades.approve') then
    raise exception 'You are not authorized to review or approve grade sheets.' using errcode = '42501';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;

  if p_action = 'start_review' then
    if v_sheet.status not in ('submitted','resubmitted') then
      raise exception 'Only submitted or resubmitted sheets can be marked under review.' using errcode = 'P0001';
    end if;
    update public.grade_sheets
    set status = 'under_review', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = p_sheet_id returning * into v_sheet;
    perform public._insert_grade_event(p_sheet_id, 'review_started', v_note, '{}'::jsonb);
  elsif p_action in ('return','reject','approve') then
    if v_sheet.status not in ('submitted','under_review','resubmitted') then
      raise exception 'This grade sheet cannot be reviewed in its current status.' using errcode = 'P0001';
    end if;
    if p_action in ('return','reject') and (v_note is null or length(v_note) < 5) then
      raise exception 'Give a clear reason for returning or rejecting the grade sheet.' using errcode = 'P0001';
    end if;
    if p_action = 'return' then
      update public.grade_sheets
      set status = 'returned_for_correction', returned_by = auth.uid(), returned_at = now(),
          reviewed_by = auth.uid(), reviewed_at = now(), decision_note = v_note, updated_at = now()
      where id = p_sheet_id returning * into v_sheet;
      perform public._insert_grade_event(p_sheet_id, 'returned_for_correction', v_note, '{}'::jsonb);
      v_title := 'Grade sheet returned for correction';
    elsif p_action = 'reject' then
      update public.grade_sheets
      set status = 'rejected', rejected_by = auth.uid(), rejected_at = now(),
          reviewed_by = auth.uid(), reviewed_at = now(), decision_note = v_note, updated_at = now()
      where id = p_sheet_id returning * into v_sheet;
      perform public._insert_grade_event(p_sheet_id, 'rejected', v_note, '{}'::jsonb);
      v_title := 'Grade sheet rejected';
    else
      update public.grade_sheets
      set status = 'approved', approved_by = auth.uid(), approved_at = now(),
          reviewed_by = auth.uid(), reviewed_at = now(), decision_note = v_note, updated_at = now()
      where id = p_sheet_id returning * into v_sheet;
      perform public._insert_grade_event(p_sheet_id, 'approved', v_note, '{}'::jsonb);
      v_title := 'Grade sheet approved';
    end if;
    v_body := 'Your grade sheet is now: ' || replace(v_sheet.status, '_', ' ') || case when v_note is not null then '. Note: ' || v_note else '.' end;
    perform public._notify_grade_recipient(
      v_sheet.instructor_id, 'grade-sheet-' || case p_action when 'return' then 'returned' when 'reject' then 'rejected' else 'approved' end,
      v_title, v_body, 'grade_sheet', p_sheet_id::text, '/?push_view=assessments'
    );
  else
    raise exception 'Unknown review action.' using errcode = 'P0001';
  end if;
  return to_jsonb(v_sheet);
end;
$$;

create or replace function public.admin_correct_grade(
  p_sheet_id uuid, p_student_id uuid, p_component_key text, p_score numeric, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
  v_record public.grade_sheet_records;
  v_score public.grade_sheet_scores;
  v_comp jsonb;
  v_old numeric;
begin
  if not public.has_permission('grades.approve') then
    raise exception 'You are not authorized to record grade corrections.' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Give a clear reason for the administrative correction.' using errcode = 'P0001';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;
  if v_sheet.status in ('approved','issued') then
    raise exception 'Approved or issued results need the report card correction process. Use Correct / Supersede on the issued report card.' using errcode = 'P0001';
  end if;
  if v_sheet.status not in ('submitted','under_review','returned_for_correction','resubmitted') then
    raise exception 'Administrative corrections apply to submitted grade sheets.' using errcode = 'P0001';
  end if;

  select * into v_record from public.grade_sheet_records
  where sheet_id = p_sheet_id and student_id = p_student_id for update;
  if v_record.id is null then raise exception 'Student record not found in this grade sheet.' using errcode = 'P0002'; end if;

  select value into v_comp from jsonb_array_elements(coalesce(v_sheet.policy_snapshot->'components','[]'::jsonb))
  where value->>'key' = p_component_key;
  if v_comp is null then raise exception 'Component not found in this grade sheet.' using errcode = 'P0002'; end if;
  if p_score is null or p_score < 0 or p_score > (v_comp->>'max_points')::numeric then
    raise exception 'Score for % must be between 0 and %.', v_comp->>'name', v_comp->>'max_points' using errcode = 'P0001';
  end if;

  select * into v_score from public.grade_sheet_scores
  where record_id = v_record.id and component_key = p_component_key for update;
  v_old := v_score.score;
  if v_score.id is null then
    insert into public.grade_sheet_scores(record_id, sheet_id, student_id, component_key, component_name, max_points, sort_order, score)
    values (v_record.id, p_sheet_id, p_student_id, p_component_key, v_comp->>'name', (v_comp->>'max_points')::numeric, coalesce((v_comp->>'sort_order')::int,1), p_score);
  else
    update public.grade_sheet_scores set score = p_score, updated_at = now() where id = v_score.id;
  end if;
  perform public._recompute_grade_sheet_record(v_record.id);
  perform public._insert_grade_event(
    p_sheet_id, 'admin_correction', btrim(p_reason),
    jsonb_build_object('student_id', p_student_id, 'component_key', p_component_key, 'component_name', v_comp->>'name', 'from', v_old, 'to', p_score, 'reason', btrim(p_reason))
  );
  perform public._notify_grade_recipient(
    v_sheet.instructor_id, 'grade-sheet-corrected', 'Administrator corrected a score',
    'An administrator corrected ' || coalesce(v_comp->>'name','a component') || ' for a student. Reason: ' || btrim(p_reason),
    'grade_sheet', p_sheet_id::text, '/?push_view=assessments'
  );
  select * into v_record from public.grade_sheet_records where id = v_record.id;
  return to_jsonb(v_record);
end;
$$;

-- -------------------------------------------------------- report card RPCs
create or replace function public.generate_report_cards_for_sheet(p_sheet_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sheet public.grade_sheets;
  v_record record;
  v_policy jsonb;
  v_comp jsonb;
  v_scores jsonb;
  v_item jsonb;
  v_score numeric;
  v_missing int;
  v_total numeric;
  v_pct numeric;
  v_grade text;
  v_remark text;
  v_status text;
  v_student_snap jsonb;
  v_att jsonb;
  v_remarks jsonb;
  v_branding jsonb;
  v_ids record;
  v_report uuid;
  v_created int := 0;
  v_skipped int := 0;
  v_report_ids jsonb := '[]'::jsonb;
  v_program public.programs;
  v_cohort public.cohorts;
  v_teacher_name text;
  v_session public.academic_sessions;
  v_period public.reporting_periods;
  v_att_rate numeric;
  v_att_present int;
  v_att_total int;
  v_progress numeric;
  v_completion text;
  v_req int;
  v_done int;
  v_enrollment record;
  v_learning text;
begin
  if not public.has_permission('grades.issue') then
    raise exception 'You are not authorized to generate report cards.' using errcode = '42501';
  end if;
  select * into v_sheet from public.grade_sheets where id = p_sheet_id for update;
  if v_sheet.id is null then raise exception 'Grade sheet not found.' using errcode = 'P0002'; end if;
  if v_sheet.status <> 'approved' then
    raise exception 'Only an approved grade sheet can generate report cards.' using errcode = 'P0001';
  end if;
  v_policy := v_sheet.policy_snapshot;
  select * into v_program from public.programs where id = v_sheet.program_id;
  select * into v_cohort from public.cohorts where id = v_sheet.cohort_id;
  select coalesce(nullif(p.full_name,''), p.name, '') into v_teacher_name from public.profiles p where p.id = v_sheet.instructor_id;
  select * into v_session from public.academic_sessions where id = v_sheet.session_id;
  select * into v_period from public.reporting_periods where id = v_sheet.period_id;
  select coalesce(website_settings->'certificate','{}'::jsonb) into v_branding from public.system_settings limit 1;

  for v_record in
    select r.*, p.full_name, p.name, p.account_number, p.role, p.status
    from public.grade_sheet_records r
    join public.profiles p on p.id = r.student_id
    where r.sheet_id = p_sheet_id
    order by coalesce(nullif(p.full_name,''), p.name)
  loop
    if exists (
      select 1 from public.report_cards rc
      where rc.sheet_id = p_sheet_id and rc.student_id = v_record.student_id
        and rc.status in ('pending_signatures','issued')
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_student_snap := null;
    v_enrollment := null;
    select ce.learning_arrangement, ce.progress_percent, ce.completion_status
      into v_enrollment
    from public.course_enrollments ce
    where ce.cohort_id = v_sheet.cohort_id and ce.student_id = v_record.student_id
    order by ce.updated_at desc limit 1;
    v_learning := initcap(coalesce(
      nullif(coalesce(v_enrollment.learning_arrangement,''), ''),
      nullif(coalesce(v_cohort.learning_mode,''), ''),
      array_to_string(coalesce(v_program.delivery_modes, array[]::text[]), ', '),
      ''
    ));
    v_student_snap := jsonb_build_object(
      'student_id', v_record.student_id,
      'student_name', coalesce(nullif(v_record.full_name,''), v_record.name, 'Student'),
      'student_number', coalesce(v_record.account_number::text, ''),
      'programme_title', coalesce(v_program.name, ''),
      'cohort_name', coalesce(v_cohort.name, ''),
      'learning_type', v_learning,
      'instructor_name', v_teacher_name,
      'session_name', coalesce(v_session.name, ''),
      'period_name', coalesce(v_period.name, '')
    );

    v_scores := '[]'::jsonb;
    v_missing := 0;
    v_total := 0;
    for v_comp in select value from jsonb_array_elements(coalesce(v_policy->'components','[]'::jsonb)) loop
      select gs.score into v_score from public.grade_sheet_scores gs
      where gs.record_id = v_record.id and gs.component_key = v_comp->>'key';
      if v_score is null then v_missing := v_missing + 1; else v_total := v_total + v_score; end if;
      v_item := jsonb_build_object(
        'no', coalesce((v_comp->>'sort_order')::int, 0),
        'key', v_comp->>'key',
        'name', v_comp->>'name',
        'max_points', (v_comp->>'max_points')::numeric,
        'score', v_score,
        'percentage', case when v_score is not null and (v_comp->>'max_points')::numeric > 0
          then round((v_score / (v_comp->>'max_points')::numeric) * 100, 2) else null end
      );
      v_scores := v_scores || jsonb_build_array(v_item);
    end loop;
    v_pct := round((v_total / 100) * 100, 2);
    select grade, remark into v_grade, v_remark from public._get_policy_band(v_policy, v_pct);
    v_status := case when v_missing > 0 then 'Incomplete' when v_pct >= coalesce((v_policy->>'pass_mark')::numeric, 50) then 'Pass' else 'Fail' end;

    v_att_present := null; v_att_total := null; v_att_rate := null;
    select count(*) filter (where a.status = 'Present')::int, count(*)::int
      into v_att_present, v_att_total
    from public.attendance a
    where a.cohort_id = v_sheet.cohort_id and a.student_id = v_record.student_id;
    if coalesce(v_att_total, 0) > 0 then v_att_rate := round((v_att_present::numeric / v_att_total) * 100, 1); end if;

    v_progress := v_enrollment.progress_percent;
    v_completion := nullif(coalesce(v_enrollment.completion_status,''), '');
    select count(*)::int into v_done from public.student_learning_progress slp
    where slp.student_id = v_record.student_id and slp.cohort_id = v_sheet.cohort_id and slp.status = 'completed';
    select count(*)::int into v_req from public.learning_units lu
    where lu.program_id = v_sheet.program_id and lu.archived_at is null
      and (lu.cohort_id is null or lu.cohort_id = v_sheet.cohort_id)
      and coalesce(lu.status, '') not in ('draft','archived','rejected');

    v_att := jsonb_build_object(
      'data_available', (v_att_rate is not null or v_progress is not null or v_req > 0 or v_done > 0),
      'attendance_rate', v_att_rate,
      'attendance_present', v_att_present,
      'attendance_total', v_att_total,
      'required_activities', case when v_req > 0 then v_req else null end,
      'completed_activities', case when v_req > 0 or v_done > 0 then v_done else null end,
      'learning_progress', v_progress,
      'course_completion_status', v_completion
    );

    v_remarks := jsonb_build_object(
      'observations', coalesce(v_record.observations,''),
      'strengths', coalesce(v_record.strengths,''),
      'improvement_areas', coalesce(v_record.improvement_areas,''),
      'recommendations', coalesce(v_record.recommendations,''),
      'academic_remark', coalesce(v_record.academic_remark,'')
    );

    select * into v_ids from public._new_report_identifiers();
    insert into public.report_cards(
      report_id, verification_code, sheet_id, student_id, cohort_id, program_id, session_id, period_id,
      policy_id, version, status, policy_snapshot, student_snapshot, scores_snapshot, attendance_snapshot,
      remarks_snapshot, class_remarks, total_score, percentage, final_grade, academic_remark, result_status, branding_snapshot
    ) values (
      v_ids.report_id, v_ids.verification_code, p_sheet_id, v_record.student_id, v_sheet.cohort_id,
      v_sheet.program_id, v_sheet.session_id, v_sheet.period_id, v_sheet.policy_id, 1, 'pending_signatures',
      v_policy, v_student_snap, v_scores, v_att, v_remarks, coalesce(v_sheet.class_remarks,''),
      round(v_total,2), v_pct, coalesce(v_grade,''), coalesce(v_remark,''), v_status, coalesce(v_branding,'{}'::jsonb)
    ) returning id into v_report;

    insert into public.report_card_signatures(report_card_id, role_key, role_label)
    values (v_report, 'cohort_sponsor', 'Cohort Sponsor'),
           (v_report, 'registrar', 'Registrar'),
           (v_report, 'doe_ceo', 'DOE/CEO');
    perform public._insert_report_event(v_report, 'generated', 'Report card generated from approved grade sheet', jsonb_build_object('sheet_id', p_sheet_id, 'report_id', v_ids.report_id));
    v_created := v_created + 1;
    v_report_ids := v_report_ids || jsonb_build_array(v_report);
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'report_card_ids', v_report_ids);
end;
$$;

create or replace function public.sign_report_card(
  p_report_id uuid, p_role_key text, p_method text default 'digital', p_signature_data text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_report public.report_cards;
  v_sig public.report_card_signatures;
  v_profile public.profiles;
  v_allowed boolean := false;
  v_method text := coalesce(nullif(btrim(p_method), ''), 'digital');
  v_data text := coalesce(p_signature_data, '');
begin
  if auth.uid() is null or not public._is_active_profile(auth.uid()) then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = auth.uid();
  select * into v_report from public.report_cards where id = p_report_id for update;
  if v_report.id is null then raise exception 'Report card not found.' using errcode = 'P0002'; end if;
  if v_report.status <> 'pending_signatures' then
    raise exception 'This report card is not open for signatures.' using errcode = 'P0001';
  end if;

  if p_role_key = 'cohort_sponsor' then
    v_allowed := public.has_permission('grades.sign_cohort_sponsor') or v_profile.role in ('Program Director','Coordinator','School Admin');
  elsif p_role_key = 'registrar' then
    v_allowed := public.has_permission('grades.sign_registrar') or v_profile.role = 'Registrar';
  elsif p_role_key = 'doe_ceo' then
    v_allowed := public.has_permission('grades.sign_doe_ceo') or v_profile.role in ('Director of Education','CEO','Founder');
  else
    raise exception 'Unknown signature area.' using errcode = 'P0001';
  end if;
  if not v_allowed then
    raise exception 'You are not authorized to sign this signature area.' using errcode = '42501';
  end if;

  if v_method not in ('digital','upload') then
    raise exception 'Signature method must be digital or upload.' using errcode = 'P0001';
  end if;
  if v_method = 'digital' then
    v_data := '';
  else
    if length(v_data) > 700000 or v_data !~ '^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$' then
      raise exception 'Upload a valid PNG, JPEG, or WebP signature image no larger than 500 KB.' using errcode = 'P0001';
    end if;
  end if;

  select * into v_sig from public.report_card_signatures
  where report_card_id = p_report_id and role_key = p_role_key for update;
  if v_sig.id is null then raise exception 'Signature area not found.' using errcode = 'P0002'; end if;
  if v_sig.status = 'signed' then
    raise exception 'This signature area is already signed.' using errcode = 'P0001';
  end if;

  update public.report_card_signatures
  set status = 'signed', signer_id = auth.uid(),
      signer_name = coalesce(nullif(v_profile.full_name,''), v_profile.name, 'Authorized signer'),
      signer_title = coalesce(nullif(v_profile.title,''), v_profile.role, ''),
      signature_method = v_method, signature_data = v_data, signed_at = now(), updated_at = now()
  where id = v_sig.id
  returning * into v_sig;
  perform public._insert_report_event(
    p_report_id, 'signed', null,
    jsonb_build_object('role_key', p_role_key, 'role_label', v_sig.role_label, 'signer_name', v_sig.signer_name, 'signer_title', v_sig.signer_title, 'method', v_method)
  );
  return to_jsonb(v_sig);
end;
$$;

create or replace function public.issue_report_card(p_report_id uuid, p_pdf_path text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_report public.report_cards;
  v_signed int;
  v_pending text;
  v_email text;
  v_name text;
  v_path text := nullif(btrim(coalesce(p_pdf_path,'')), '');
begin
  if not public.has_permission('grades.issue') then
    raise exception 'You are not authorized to issue official report cards.' using errcode = '42501';
  end if;
  select * into v_report from public.report_cards where id = p_report_id for update;
  if v_report.id is null then raise exception 'Report card not found.' using errcode = 'P0002'; end if;
  if v_report.status <> 'pending_signatures' then
    raise exception 'Only report cards pending signatures can be issued.' using errcode = 'P0001';
  end if;
  select count(*)::int into v_signed
  from public.report_card_signatures
  where report_card_id = p_report_id and role_key in ('cohort_sponsor','registrar','doe_ceo')
    and status = 'signed' and signed_at is not null and signer_id is not null;
  if v_signed < 3 then
    select string_agg(role_label, ', ' order by case role_key when 'cohort_sponsor' then 1 when 'registrar' then 2 else 3 end)
      into v_pending
    from public.report_card_signatures
    where report_card_id = p_report_id and role_key in ('cohort_sponsor','registrar','doe_ceo')
      and not (status = 'signed' and signed_at is not null and signer_id is not null);
    raise exception 'All three required signatures must be completed before issuance. Pending: %', coalesce(v_pending, 'unknown') using errcode = 'P0001';
  end if;

  update public.report_cards
  set status = 'issued', issue_date = current_date, issued_at = now(), issued_by = auth.uid(),
      pdf_path = coalesce(v_path, pdf_path), updated_at = now()
  where id = p_report_id
  returning * into v_report;

  perform public._insert_report_event(v_report.id, 'issued', null, jsonb_build_object('report_id', v_report.report_id, 'issue_date', v_report.issue_date, 'pdf_path', v_report.pdf_path));

  insert into public.notifications(recipient_id, user_id, kind, title, body, entity_type, entity_id, url)
  values (
    v_report.student_id, v_report.student_id, 'results-published',
    'Official report card issued',
    'Your official report card for ' || coalesce(v_report.student_snapshot->>'programme_title','your programme') || ' is now available in My Grades & Report Cards.',
    'report_card', v_report.id, '/?push_view=my-grades'
  );

  select u.email, coalesce(nullif(p.full_name,''), p.name, 'Student')
    into v_email, v_name
  from auth.users u left join public.profiles p on p.id = u.id
  where u.id = v_report.student_id;
  if v_email is not null and length(btrim(v_email)) > 0 then
    perform public.enqueue_email(
      v_email, v_name, 'report_card',
      'Official report card issued — ' || coalesce(v_report.student_snapshot->>'student_name', 'Student'),
      jsonb_build_object(
        'report_card_id', v_report.id,
        'report_id', v_report.report_id,
        'verification_code', v_report.verification_code,
        'student_name', coalesce(v_report.student_snapshot->>'student_name','Student'),
        'programme_title', coalesce(v_report.student_snapshot->>'programme_title',''),
        'session_name', coalesce(v_report.student_snapshot->>'session_name',''),
        'period_name', coalesce(v_report.student_snapshot->>'period_name',''),
        'total_score', v_report.total_score,
        'percentage', v_report.percentage,
        'final_grade', v_report.final_grade,
        'result_status', v_report.result_status,
        'issue_date', v_report.issue_date,
        'portal_url', 'https://www.africaofhopelr.org/?push_view=my-grades'
      ),
      v_report.student_id,
      'report_card:' || v_report.id::text || ':issued'
    );
  end if;

  if not exists (
    select 1 from public.report_cards rc
    where rc.sheet_id = v_report.sheet_id and rc.status = 'pending_signatures'
  ) then
    update public.grade_sheets set status = 'issued', updated_at = now()
    where id = v_report.sheet_id and status = 'approved';
    perform public._insert_grade_event(v_report.sheet_id, 'issued', 'All report cards issued', jsonb_build_object('report_card_id', v_report.id));
  end if;

  return public._report_card_bundle_internal(v_report.id, true);
end;
$$;

create or replace function public.supersede_report_card(
  p_report_id uuid, p_reason text, p_scores jsonb default null, p_remarks jsonb default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_old public.report_cards;
  v_new public.report_cards;
  v_policy jsonb;
  v_scores jsonb := '[]'::jsonb;
  v_old_item jsonb;
  v_item jsonb;
  v_key text;
  v_raw text;
  v_score numeric;
  v_max numeric;
  v_new_score numeric;
  v_missing int := 0;
  v_total numeric := 0;
  v_pct numeric;
  v_grade text;
  v_remark text;
  v_status text;
  v_remarks jsonb;
  v_class_remarks text;
  v_ids record;
  v_sig_id uuid;
begin
  if not public.has_permission('grades.issue') then
    raise exception 'You are not authorized to correct or supersede report cards.' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Give a clear reason for correcting this report card.' using errcode = 'P0001';
  end if;
  select * into v_old from public.report_cards where id = p_report_id for update;
  if v_old.id is null then raise exception 'Report card not found.' using errcode = 'P0002'; end if;
  if v_old.status <> 'issued' then
    raise exception 'Only an issued report card can be corrected or superseded.' using errcode = 'P0001';
  end if;
  v_policy := v_old.policy_snapshot;

  for v_old_item in select value from jsonb_array_elements(coalesce(v_old.scores_snapshot,'[]'::jsonb)) loop
    v_key := v_old_item->>'key';
    v_max := coalesce((v_old_item->>'max_points')::numeric, 0);
    v_new_score := case when v_old_item->>'score' is null then null else (v_old_item->>'score')::numeric end;
    if p_scores is not null and jsonb_typeof(p_scores) = 'object' and p_scores ? v_key then
      v_raw := nullif(btrim(coalesce(p_scores->>v_key, '')), '');
      if v_raw is null then
        v_new_score := null;
      else
        begin
          v_new_score := v_raw::numeric;
        exception when others then
          raise exception 'Score for % must be a number.', v_old_item->>'name' using errcode = 'P0001';
        end;
        if v_new_score < 0 or v_new_score > v_max then
          raise exception 'Score for % must be between 0 and %.', v_old_item->>'name', v_max using errcode = 'P0001';
        end if;
      end if;
    end if;
    if v_new_score is null then v_missing := v_missing + 1; else v_total := v_total + v_new_score; end if;
    v_item := v_old_item || jsonb_build_object(
      'score', v_new_score,
      'percentage', case when v_new_score is not null and v_max > 0 then round((v_new_score / v_max) * 100, 2) else null end
    );
    v_scores := v_scores || jsonb_build_array(v_item);
  end loop;
  v_pct := round(v_total, 2);
  select grade, remark into v_grade, v_remark from public._get_policy_band(v_policy, v_pct);
  v_status := case when v_missing > 0 then 'Incomplete' when v_pct >= coalesce((v_policy->>'pass_mark')::numeric, 50) then 'Pass' else 'Fail' end;

  v_remarks := coalesce(v_old.remarks_snapshot, '{}'::jsonb);
  if p_remarks is not null and jsonb_typeof(p_remarks) = 'object' then
    v_remarks := v_remarks || jsonb_build_object(
      'observations', coalesce(p_remarks->>'observations', v_remarks->>'observations', ''),
      'strengths', coalesce(p_remarks->>'strengths', v_remarks->>'strengths', ''),
      'improvement_areas', coalesce(p_remarks->>'improvement_areas', v_remarks->>'improvement_areas', ''),
      'recommendations', coalesce(p_remarks->>'recommendations', v_remarks->>'recommendations', ''),
      'academic_remark', coalesce(v_remark, '')
    );
    v_class_remarks := coalesce(p_remarks->>'class_remarks', v_old.class_remarks, '');
  else
    v_remarks := v_remarks || jsonb_build_object('academic_remark', coalesce(v_remark,''));
    v_class_remarks := coalesce(v_old.class_remarks, '');
  end if;

  -- keep the historical report intact; mark it superseded before creating its replacement
  update public.report_cards set status = 'superseded', updated_at = now() where id = v_old.id;

  select * into v_ids from public._new_report_identifiers();
  insert into public.report_cards(
    report_id, verification_code, sheet_id, student_id, cohort_id, program_id, session_id, period_id,
    policy_id, version, status, policy_snapshot, student_snapshot, scores_snapshot, attendance_snapshot,
    remarks_snapshot, class_remarks, total_score, percentage, final_grade, academic_remark, result_status,
    branding_snapshot, supersedes_id, correction_reason
  ) values (
    v_ids.report_id, v_ids.verification_code, v_old.sheet_id, v_old.student_id, v_old.cohort_id,
    v_old.program_id, v_old.session_id, v_old.period_id, v_old.policy_id, v_old.version + 1,
    'pending_signatures', v_policy, v_old.student_snapshot, v_scores, v_old.attendance_snapshot,
    v_remarks, v_class_remarks, round(v_total,2), v_pct, coalesce(v_grade,''), coalesce(v_remark,''), v_status,
    v_old.branding_snapshot, v_old.id, btrim(p_reason)
  ) returning * into v_new;

  update public.report_cards set superseded_by_id = v_new.id, updated_at = now() where id = v_old.id;
  insert into public.report_card_signatures(report_card_id, role_key, role_label)
  values (v_new.id, 'cohort_sponsor', 'Cohort Sponsor'),
         (v_new.id, 'registrar', 'Registrar'),
         (v_new.id, 'doe_ceo', 'DOE/CEO');

  perform public._insert_report_event(v_old.id, 'superseded', btrim(p_reason), jsonb_build_object('superseded_by', v_new.id, 'new_report_id', v_new.report_id));
  perform public._insert_report_event(v_new.id, 'correction_created', btrim(p_reason), jsonb_build_object('supersedes', v_old.id, 'old_report_id', v_old.report_id, 'version', v_new.version));
  return public._report_card_bundle_internal(v_new.id, true);
end;
$$;

create or replace function public.get_my_report_cards()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  select coalesce(jsonb_agg(public._report_card_bundle_internal(rc.id, false) order by coalesce(rc.issue_date, rc.created_at::date) desc, rc.created_at desc), '[]'::jsonb)
  into v_result
  from public.report_cards rc
  where rc.student_id = auth.uid() and rc.status in ('issued','superseded');
  return coalesce(v_result, '[]'::jsonb);
end;
$$;

create or replace function public.list_report_cards()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  select coalesce(jsonb_agg(public._report_card_bundle_internal(rc.id, true) order by rc.updated_at desc), '[]'::jsonb)
  into v_result
  from public.report_cards rc
  where public._can_access_report_card(rc.id)
    and (public.is_grade_admin() or public.is_grade_signer());
  if v_result is null then v_result := '[]'::jsonb; end if;
  if jsonb_array_length(v_result) = 0
     and not (public.is_grade_admin() or public.is_grade_signer()) then
    select coalesce(jsonb_agg(public._report_card_bundle_internal(rc.id, true) order by rc.updated_at desc), '[]'::jsonb)
    into v_result
    from public.report_cards rc
    where rc.status in ('issued','superseded')
      and exists (
        select 1 from public.grade_sheets s
        where s.id = rc.sheet_id and (
          s.instructor_id = auth.uid() or public.is_cohort_teacher(s.cohort_id)
          or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = s.cohort_id and cf.staff_id = auth.uid())
        )
      );
  end if;
  return coalesce(v_result, '[]'::jsonb);
end;
$$;

create or replace function public.verify_public_report_card(p_report_id text, p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_rc public.report_cards;
  v_new public.report_cards;
  v_status text;
begin
  if p_report_id is null or p_code is null or length(btrim(p_report_id)) = 0 or length(btrim(p_code)) = 0 then
    return jsonb_build_object('valid', false, 'authentic', false, 'status', 'not_found');
  end if;
  select * into v_rc from public.report_cards
  where upper(report_id) = upper(btrim(p_report_id))
    and upper(verification_code) = upper(btrim(p_code));
  if v_rc.id is null then
    return jsonb_build_object('valid', false, 'authentic', false, 'status', 'not_found');
  end if;
  if v_rc.status = 'pending_signatures' then
    return jsonb_build_object('valid', false, 'authentic', false, 'status', 'not_issued');
  end if;
  if v_rc.status = 'superseded' and v_rc.superseded_by_id is not null then
    select * into v_new from public.report_cards where id = v_rc.superseded_by_id;
  end if;
  v_status := case v_rc.status
    when 'issued' then 'issued'
    when 'superseded' then 'superseded'
    when 'revoked' then 'revoked'
    else 'not_issued'
  end;
  return jsonb_build_object(
    'valid', v_rc.status = 'issued',
    'authentic', v_rc.status in ('issued','superseded'),
    'status', v_status,
    'report_id', v_rc.report_id,
    'issue_date', v_rc.issue_date,
    'programme_title', coalesce(v_rc.student_snapshot->>'programme_title',''),
    'session_name', coalesce(v_rc.student_snapshot->>'session_name',''),
    'period_name', coalesce(v_rc.student_snapshot->>'period_name',''),
    'version', v_rc.version,
    'superseded_by_report_id', case when v_new.id is not null then v_new.report_id else null end
  );
end;
$$;

-- --------------------------------------------------------------- RLS
alter table public.academic_sessions enable row level security;
alter table public.reporting_periods enable row level security;
alter table public.grading_policies enable row level security;
alter table public.grading_components enable row level security;
alter table public.grading_bands enable row level security;
alter table public.grade_sheets enable row level security;
alter table public.grade_sheet_records enable row level security;
alter table public.grade_sheet_scores enable row level security;
alter table public.grade_sheet_events enable row level security;
alter table public.report_cards enable row level security;
alter table public.report_card_signatures enable row level security;
alter table public.report_card_events enable row level security;

revoke all on table public.academic_sessions, public.reporting_periods, public.grading_policies,
  public.grading_components, public.grading_bands, public.grade_sheets, public.grade_sheet_records,
  public.grade_sheet_scores, public.grade_sheet_events, public.report_cards,
  public.report_card_signatures, public.report_card_events from public, anon, authenticated;

grant select on table public.academic_sessions, public.reporting_periods, public.grading_policies,
  public.grading_components, public.grading_bands, public.grade_sheets, public.grade_sheet_records,
  public.grade_sheet_scores, public.grade_sheet_events, public.report_cards,
  public.report_card_signatures, public.report_card_events to authenticated;
grant insert, update, delete on table public.academic_sessions, public.reporting_periods to authenticated;

drop policy if exists academic_sessions_staff_read on public.academic_sessions;
create policy academic_sessions_staff_read on public.academic_sessions for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'Active' and p.role <> 'Student'));
drop policy if exists academic_sessions_admin_write on public.academic_sessions;
create policy academic_sessions_admin_write on public.academic_sessions for all to authenticated
using (public.has_permission('grades.configure')) with check (public.has_permission('grades.configure'));

drop policy if exists reporting_periods_staff_read on public.reporting_periods;
create policy reporting_periods_staff_read on public.reporting_periods for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'Active' and p.role <> 'Student'));
drop policy if exists reporting_periods_admin_write on public.reporting_periods;
create policy reporting_periods_admin_write on public.reporting_periods for all to authenticated
using (public.has_permission('grades.configure')) with check (public.has_permission('grades.configure'));

drop policy if exists grading_policies_staff_read on public.grading_policies;
create policy grading_policies_staff_read on public.grading_policies for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'Active' and p.role <> 'Student'));
drop policy if exists grading_components_staff_read on public.grading_components;
create policy grading_components_staff_read on public.grading_components for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'Active' and p.role <> 'Student'));
drop policy if exists grading_bands_staff_read on public.grading_bands;
create policy grading_bands_staff_read on public.grading_bands for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'Active' and p.role <> 'Student'));

drop policy if exists grade_sheets_staff_read on public.grade_sheets;
create policy grade_sheets_staff_read on public.grade_sheets for select to authenticated
using (public._can_access_grade_sheet(id));
drop policy if exists grade_sheet_records_staff_read on public.grade_sheet_records;
create policy grade_sheet_records_staff_read on public.grade_sheet_records for select to authenticated
using (public._can_access_grade_sheet(sheet_id));
drop policy if exists grade_sheet_scores_staff_read on public.grade_sheet_scores;
create policy grade_sheet_scores_staff_read on public.grade_sheet_scores for select to authenticated
using (public._can_access_grade_sheet(sheet_id));
drop policy if exists grade_sheet_events_staff_read on public.grade_sheet_events;
create policy grade_sheet_events_staff_read on public.grade_sheet_events for select to authenticated
using (public._can_access_grade_sheet(sheet_id));

drop policy if exists report_cards_read on public.report_cards;
create policy report_cards_read on public.report_cards for select to authenticated
using (public._can_access_report_card(id));
drop policy if exists report_card_signatures_read on public.report_card_signatures;
create policy report_card_signatures_read on public.report_card_signatures for select to authenticated
using (public._can_access_report_card(report_card_id));
drop policy if exists report_card_events_read on public.report_card_events;
create policy report_card_events_read on public.report_card_events for select to authenticated
using (public.is_grade_admin() or public.is_grade_signer() or exists (
  select 1 from public.grade_sheets s join public.report_cards rc on rc.sheet_id = s.id
  where rc.id = report_card_events.report_card_id
    and (s.instructor_id = auth.uid() or public.is_cohort_teacher(s.cohort_id)
      or exists (select 1 from public.cohort_facilitators cf where cf.cohort_id = s.cohort_id and cf.staff_id = auth.uid()))
));

-- Function grants: helper functions stay private; workflow RPCs require a signed-in user.
do $$
declare
  f text;
begin
  for f in select unnest(array[
    'is_grade_admin()','is_grade_approver()','is_grade_signer()','_is_active_profile(uuid)','_can_access_grade_sheet(uuid)',
    '_can_access_report_card(uuid)','_build_policy_snapshot(uuid)','_validate_grading_policy(uuid)',
    '_get_policy_band(jsonb,numeric)','_insert_grade_event(uuid,text,text,jsonb)',
    '_insert_report_event(uuid,text,text,jsonb)','_notify_grade_recipient(uuid,text,text,text,text,text,text)',
    '_notify_grade_admins(text,text,text,text,text,text)','_recompute_grade_sheet_record(uuid)',
    '_grade_sheet_missing_count(uuid)','_grade_sheet_bundle_internal(uuid)',
    '_report_card_bundle_internal(uuid,boolean)','_new_report_identifiers()'
  ]) loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

revoke all on function public.save_grading_policy(uuid,text,text,numeric,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.set_grading_policy_status(uuid,text) from public, anon, authenticated;
revoke all on function public.ensure_grade_sheet(uuid,uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.get_grade_sheet_bundle(uuid) from public, anon, authenticated;
revoke all on function public.list_grade_sheets() from public, anon, authenticated;
revoke all on function public.save_grade_sheet_draft(uuid,jsonb,text,text) from public, anon, authenticated;
revoke all on function public.record_grade_sheet_exception(uuid,text) from public, anon, authenticated;
revoke all on function public.submit_grade_sheet(uuid,text) from public, anon, authenticated;
revoke all on function public.review_grade_sheet(uuid,text,text) from public, anon, authenticated;
revoke all on function public.admin_correct_grade(uuid,uuid,text,numeric,text) from public, anon, authenticated;
revoke all on function public.generate_report_cards_for_sheet(uuid) from public, anon, authenticated;
revoke all on function public.sign_report_card(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.issue_report_card(uuid,text) from public, anon, authenticated;
revoke all on function public.supersede_report_card(uuid,text,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.get_my_report_cards() from public, anon, authenticated;
revoke all on function public.list_report_cards() from public, anon, authenticated;
revoke all on function public.verify_public_report_card(text,text) from public, anon, authenticated;

grant execute on function public.save_grading_policy(uuid,text,text,numeric,jsonb,jsonb) to authenticated;
grant execute on function public.set_grading_policy_status(uuid,text) to authenticated;
grant execute on function public.ensure_grade_sheet(uuid,uuid,uuid,uuid) to authenticated;
grant execute on function public.get_grade_sheet_bundle(uuid) to authenticated;
grant execute on function public.list_grade_sheets() to authenticated;
grant execute on function public.save_grade_sheet_draft(uuid,jsonb,text,text) to authenticated;
grant execute on function public.record_grade_sheet_exception(uuid,text) to authenticated;
grant execute on function public.submit_grade_sheet(uuid,text) to authenticated;
grant execute on function public.review_grade_sheet(uuid,text,text) to authenticated;
grant execute on function public.admin_correct_grade(uuid,uuid,text,numeric,text) to authenticated;
grant execute on function public.generate_report_cards_for_sheet(uuid) to authenticated;
grant execute on function public.sign_report_card(uuid,text,text,text) to authenticated;
grant execute on function public.issue_report_card(uuid,text) to authenticated;
grant execute on function public.supersede_report_card(uuid,text,jsonb,jsonb) to authenticated;
grant execute on function public.get_my_report_cards() to authenticated;
grant execute on function public.list_report_cards() to authenticated;
grant execute on function public.verify_public_report_card(text,text) to anon, authenticated;
-- Helpers referenced inside RLS policies must be executable by the policy caller.
grant execute on function public.is_grade_admin() to authenticated;
grant execute on function public.is_grade_signer() to authenticated;
grant execute on function public._can_access_grade_sheet(uuid) to authenticated;
grant execute on function public._can_access_report_card(uuid) to authenticated;

-- Storage policies for official report-card PDFs in the existing private documents bucket.
do $$
begin
  execute 'drop policy if exists report_cards_storage_read on storage.objects';
  execute 'create policy report_cards_storage_read on storage.objects for select to authenticated using (bucket_id = ''documents'' and name like ''report-cards/%'' and public.is_grade_admin())';
  execute 'drop policy if exists report_cards_storage_insert on storage.objects';
  execute 'create policy report_cards_storage_insert on storage.objects for insert to authenticated with check (bucket_id = ''documents'' and name like ''report-cards/%'' and public.is_grade_admin())';
  execute 'drop policy if exists report_cards_storage_update on storage.objects';
  execute 'create policy report_cards_storage_update on storage.objects for update to authenticated using (bucket_id = ''documents'' and name like ''report-cards/%'' and public.is_grade_admin()) with check (bucket_id = ''documents'' and name like ''report-cards/%'' and public.is_grade_admin())';
exception when insufficient_privilege then
  raise notice 'storage.objects policies left unchanged: %', SQLERRM;
end $$;

-- ------------------------------------------------ permissions and default grants
insert into public.permissions(key, grp, label, description, sort) values
  ('grades.configure', 'Academics', 'Configure grading policies', 'Create and maintain grading policies, academic sessions, and reporting periods', 121),
  ('grades.approve', 'Academics', 'Review and approve grade sheets', 'Review, return, reject, approve grade sheets and record corrections or exceptions', 122),
  ('grades.issue', 'Academics', 'Issue official report cards', 'Generate and authorize official report cards after all signatures are complete', 123),
  ('grades.sign_cohort_sponsor', 'Academics', 'Sign as Cohort Sponsor', 'Sign the Cohort Sponsor area of a report card', 124),
  ('grades.sign_registrar', 'Academics', 'Sign as Registrar', 'Sign the Registrar area of a report card', 125),
  ('grades.sign_doe_ceo', 'Academics', 'Sign as DOE/CEO', 'Sign the DOE/CEO approval area of a report card', 126)
on conflict (key) do nothing;

insert into public.role_permissions(role, permission) values
  ('School Admin','grades.configure'), ('School Admin','grades.approve'), ('School Admin','grades.issue'),
  ('Registrar','grades.configure'), ('Registrar','grades.approve'), ('Registrar','grades.issue'), ('Registrar','grades.sign_registrar'),
  ('Director of Education','grades.configure'), ('Director of Education','grades.approve'), ('Director of Education','grades.issue'), ('Director of Education','grades.sign_doe_ceo'),
  ('CEO','grades.configure'), ('CEO','grades.approve'), ('CEO','grades.issue'), ('CEO','grades.sign_doe_ceo'),
  ('Founder','grades.configure'), ('Founder','grades.approve'), ('Founder','grades.issue'), ('Founder','grades.sign_doe_ceo'),
  ('Program Director','grades.sign_cohort_sponsor'),
  ('Coordinator','grades.sign_cohort_sponsor')
on conflict (role, permission) do nothing;

-- A proposed, inactive draft policy is seeded once. No session, period, grade
-- sheet, score, report card, or student record is created here.
do $$
declare
  v_policy uuid;
  v_name text := 'Official 100-Point Framework';
begin
  if not exists (select 1 from public.grading_policies) then
    insert into public.grading_policies(name, version, description, pass_mark, status)
    values (v_name, 1, 'Proposed starting grading policy. An administrator must review, approve, and activate it before it can be used.', 50, 'draft')
    returning id into v_policy;
    insert into public.grading_components(policy_id, component_key, name, max_points, sort_order) values
      (v_policy, 'attendance', 'Attendance', 5, 1),
      (v_policy, 'participation', 'Active Participation', 5, 2),
      (v_policy, 'assignments', 'Assignments', 10, 3),
      (v_policy, 'class_work', 'Class Work', 10, 4),
      (v_policy, 'presentation', 'Live Presentation', 10, 5),
      (v_policy, 'quiz', 'Quiz', 20, 6),
      (v_policy, 'final_exam', 'Final Exam', 30, 7),
      (v_policy, 'practical', 'Class Activity / Practical', 10, 8);
    insert into public.grading_bands(policy_id, grade, min_percent, max_percent, remark, sort_order) values
      (v_policy, 'F', 0, 39.99, 'Fail', 1),
      (v_policy, 'E', 40, 49.99, 'Needs Improvement', 2),
      (v_policy, 'D', 50, 59.99, 'Pass', 3),
      (v_policy, 'C', 60, 69.99, 'Satisfactory', 4),
      (v_policy, 'B', 70, 74.99, 'Good', 5),
      (v_policy, 'B+', 75, 79.99, 'Very Good', 6),
      (v_policy, 'A', 80, 89.99, 'Excellent', 7),
      (v_policy, 'A+', 90, 100, 'Outstanding', 8);
    update public.grading_policies set policy_snapshot = public._build_policy_snapshot(v_policy) where id = v_policy;
  end if;
end $$;


-- Official report cards get their own email with a PDF attachment. Keep the
-- generic notification email for all other notification kinds only.
create or replace function public._enqueue_notification_email()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_name text;
begin
  if new.kind in ('payment_confirmed', 'payment_rejected') or new.entity_type = 'report_card' then
    return new;
  end if;

  select u.email, coalesce(p.full_name, p.name, '')
    into v_email, v_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = new.recipient_id;

  if v_email is not null and length(btrim(v_email)) > 0 then
    perform public.enqueue_email(
      v_email, v_name, 'notification', new.title,
      jsonb_build_object('title', new.title, 'body', new.body, 'entity_type', new.entity_type, 'entity_id', new.entity_id),
      new.recipient_id,
      'notification:' || new.id::text
    );
  end if;
  return new;
end;
$$;
