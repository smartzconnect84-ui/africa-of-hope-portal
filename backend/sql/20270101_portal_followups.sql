-- Portal follow-ups — 2027-01-01
-- Additive and idempotent. Existing data is not modified.
--
-- Contents:
--   1. activity_log            real staff activity log (feed by triggers + RPC)
--   2. backup_runs             backup / restore-test status shown to admins
--   3. Parent/Guardian role    read-only linked guardian access
--   4. parent_links            guardian -> student links (staff managed)
--   5. parent_children_summary read-only summary RPC for the linked guardian
--   6. has_permission          requires aal2 when the user has a verified TOTP factor

begin;

-- ---------------------------------------------------------------------------
-- 1. Activity log
-- ---------------------------------------------------------------------------
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null default '',
  entity_type text not null default '',
  entity_id text not null default '',
  summary text not null default '',
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_entity_idx on public.activity_log (entity_type, created_at desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_id, created_at desc);

alter table public.activity_log enable row level security;

revoke all on table public.activity_log from anon, authenticated;
grant select on table public.activity_log to authenticated;
grant all on table public.activity_log to service_role;

drop policy if exists activity_log_select_staff on public.activity_log;
create policy activity_log_select_staff on public.activity_log
  for select to authenticated
  using (
    public.has_permission('settings.manage')
    or public.has_permission('operations.manage')
  );

-- Generic row-change logger. Security definer so the insert always works
-- even though authenticated users have no direct INSERT grant.
create or replace function public._activity_log_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rec jsonb;
  v_actor uuid := auth.uid();
  v_name text := '';
  v_role text := '';
  v_entity_id text := '';
  v_label text := '';
  v_summary text := '';
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  if tg_table_name = 'role_permissions' then
    v_entity_id := concat_ws(':', rec->>'role', rec->>'permission');
  elsif tg_table_name = 'profiles' then
    v_entity_id := coalesce(rec->>'id', '');
  else
    v_entity_id := coalesce(rec->>'id', rec->>'key', rec->>'name', '');
  end if;

  if v_actor is not null then
    select
      coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), p.email, ''),
      coalesce(p.role, '')
    into v_name, v_role
    from public.profiles p
    where p.id = v_actor;
  end if;

  v_label := coalesce(
    nullif(btrim(rec->>'title'), ''),
    nullif(btrim(rec->>'label'), ''),
    nullif(btrim(rec->>'name'), ''),
    nullif(btrim(rec->>'full_name'), ''),
    nullif(btrim(rec->>'serial'), ''),
    nullif(btrim(rec->>'email'), ''),
    nullif(btrim(rec->>'category'), ''),
    nullif(btrim(rec->>'kind'), ''),
    ''
  );

  v_summary := tg_table_name || ' ' || lower(tg_op)
    || case when v_label <> '' then ': ' || left(v_label, 140) else '' end;

  insert into public.activity_log (
    actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, metadata
  ) values (
    v_actor,
    coalesce(v_name, ''),
    coalesce(v_role, ''),
    lower(tg_op),
    tg_table_name,
    coalesce(v_entity_id, ''),
    v_summary,
    case
      when tg_table_name = 'role_permissions' then
        jsonb_build_object('role', rec->>'role', 'permission', rec->>'permission')
      when tg_table_name = 'profiles' and tg_op = 'UPDATE' then
        jsonb_build_object(
          'fromRole', coalesce(to_jsonb(old)->>'role', ''),
          'toRole', coalesce(to_jsonb(new)->>'role', ''),
          'fromStatus', coalesce(to_jsonb(old)->>'status', ''),
          'toStatus', coalesce(to_jsonb(new)->>'status', '')
        )
      else '{}'::jsonb
    end
  );

  return coalesce(new, old);
end;
$$;

-- Attach the logger to the operational tables. Idempotent: recreate triggers.
do $$
declare
  t text;
  tables text[] := array[
    'programs',
    'cohorts',
    'certificates',
    'announcements',
    'fee_transactions',
    'role_permissions',
    'support_pledges',
    'website_enquiries',
    'study_plans',
    'institutional_profile_versions'
  ];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists %I on public.%I', t || '_activity_log', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public._activity_log_trigger()',
      t || '_activity_log', t
    );
  end loop;

  drop trigger if exists profiles_activity_log on public.profiles;
  create trigger profiles_activity_log
    after insert or delete or update of role, status on public.profiles
    for each row execute function public._activity_log_trigger();
end $$;

-- Explicit event logger for sign-in, sign-out, MFA and similar client events.
create or replace function public.record_activity(
  p_action text,
  p_entity_type text,
  p_entity_id text default '',
  p_summary text default '',
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := '';
  v_role text := '';
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select
    coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), p.email, ''),
    coalesce(p.role, '')
  into v_name, v_role
  from public.profiles p
  where p.id = v_actor;

  if v_name is null then
    raise exception 'Active profile required' using errcode = '42501';
  end if;

  insert into public.activity_log (
    actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, metadata
  ) values (
    v_actor,
    v_name,
    v_role,
    left(coalesce(nullif(btrim(p_action), ''), 'event'), 80),
    left(coalesce(nullif(btrim(p_entity_type), ''), 'portal'), 80),
    left(coalesce(p_entity_id, ''), 160),
    left(coalesce(p_summary, ''), 400),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_activity(text, text, text, text, jsonb) from public;
revoke all on function public.record_activity(text, text, text, text, jsonb) from anon;
grant execute on function public.record_activity(text, text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Backup run status (written by scripts/backup-portal.mjs and restore test)
-- ---------------------------------------------------------------------------
create table if not exists public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null default 'manual' check (kind in ('manual', 'scheduled', 'restore_test')),
  status text not null default 'success' check (status in ('success', 'failed')),
  table_counts jsonb not null default '{}'::jsonb,
  file_bytes bigint not null default 0,
  file_name text not null default '',
  note text not null default ''
);

create index if not exists backup_runs_created_idx on public.backup_runs (created_at desc);

alter table public.backup_runs enable row level security;

revoke all on table public.backup_runs from anon, authenticated;
grant select on table public.backup_runs to authenticated;
grant all on table public.backup_runs to service_role;

drop policy if exists backup_runs_select_staff on public.backup_runs;
create policy backup_runs_select_staff on public.backup_runs
  for select to authenticated
  using (
    public.has_permission('settings.manage')
    or public.has_permission('operations.manage')
  );

-- ---------------------------------------------------------------------------
-- 3. Parent/Guardian role (read-only linked student view; no staff permissions)
-- ---------------------------------------------------------------------------
insert into public.roles (name, label, description, sort, is_system)
values (
  'Parent/Guardian',
  'Parent/Guardian',
  'Read-only linked guardian view: attendance summary, programmes, certificates and recorded payments for linked students. No staff permissions.',
  118,
  true
)
on conflict (name) do update
  set label = excluded.label,
      description = excluded.description;

-- ---------------------------------------------------------------------------
-- 4. Parent links
-- ---------------------------------------------------------------------------
create table if not exists public.parent_links (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  relationship text not null default 'Guardian',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (parent_id, student_id),
  check (parent_id <> student_id)
);

create index if not exists parent_links_parent_idx on public.parent_links (parent_id);
create index if not exists parent_links_student_idx on public.parent_links (student_id);

alter table public.parent_links enable row level security;

revoke all on table public.parent_links from anon, authenticated;
grant select, insert, update, delete on table public.parent_links to authenticated;
grant all on table public.parent_links to service_role;

drop policy if exists parent_links_select on public.parent_links;
create policy parent_links_select on public.parent_links
  for select to authenticated
  using (
    parent_id = auth.uid()
    or public.has_permission('students.manage')
    or public.has_permission('staff.manage')
  );

drop policy if exists parent_links_insert on public.parent_links;
create policy parent_links_insert on public.parent_links
  for insert to authenticated
  with check (
    (public.has_permission('students.manage') or public.has_permission('staff.manage'))
    and exists (
      select 1 from public.profiles p
      where p.id = parent_id and p.role = 'Parent/Guardian'
    )
    and exists (
      select 1 from public.profiles s
      where s.id = student_id and s.role = 'Student'
    )
  );

drop policy if exists parent_links_update on public.parent_links;
create policy parent_links_update on public.parent_links
  for update to authenticated
  using (public.has_permission('students.manage') or public.has_permission('staff.manage'))
  with check (
    (public.has_permission('students.manage') or public.has_permission('staff.manage'))
    and exists (
      select 1 from public.profiles p
      where p.id = parent_id and p.role = 'Parent/Guardian'
    )
    and exists (
      select 1 from public.profiles s
      where s.id = student_id and s.role = 'Student'
    )
  );

drop policy if exists parent_links_delete on public.parent_links;
create policy parent_links_delete on public.parent_links
  for delete to authenticated
  using (public.has_permission('students.manage') or public.has_permission('staff.manage'));

-- ---------------------------------------------------------------------------
-- 5. Read-only summary for the signed-in Parent/Guardian
-- ---------------------------------------------------------------------------
create or replace function public.parent_children_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p
    where p.id = v_uid and p.role = 'Parent/Guardian' and p.status = 'Active'
  ) then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(item order by item->>'name'), '[]'::jsonb)
  into v_result
  from (
    select jsonb_build_object(
      'id', s.id,
      'name', coalesce(nullif(btrim(s.full_name), ''), nullif(btrim(s.name), ''), 'Student'),
      'status', s.status,
      'relationship', pl.relationship,
      'programmes', coalesce((
        select jsonb_agg(pg.title order by pg.title)
        from public.programs pg
        where pg.id = any(coalesce(s.program_ids, array[]::uuid[]))
           or exists (
             select 1 from public.cohort_students cs
             join public.cohorts c on c.id = cs.cohort_id
             where cs.student_id = s.id and c.program_id = pg.id
           )
      ), '[]'::jsonb),
      'cohorts', coalesce((
        select jsonb_agg(c.name order by c.name)
        from public.cohort_students cs
        join public.cohorts c on c.id = cs.cohort_id
        where cs.student_id = s.id
      ), '[]'::jsonb),
      'attendance', jsonb_build_object(
        'present', (select count(*)::int from public.attendance a where a.student_id = s.id and a.status = 'Present'),
        'late', (select count(*)::int from public.attendance a where a.student_id = s.id and a.status = 'Late'),
        'absent', (select count(*)::int from public.attendance a where a.student_id = s.id and a.status = 'Absent'),
        'total', (select count(*)::int from public.attendance a where a.student_id = s.id)
      ),
      'payments', jsonb_build_object(
        'recorded', coalesce((select sum(f.amount) from public.fee_transactions f where f.student_id = s.id), 0),
        'count', (select count(*)::int from public.fee_transactions f where f.student_id = s.id),
        'recent', coalesce((
          select jsonb_agg(jsonb_build_object('category', f.category, 'amount', f.amount, 'date', f.transaction_date) order by f.transaction_date desc)
          from (
            select * from public.fee_transactions
            where student_id = s.id
            order by transaction_date desc
            limit 5
          ) f
        ), '[]'::jsonb)
      ),
      'certificates', coalesce((
        select jsonb_agg(jsonb_build_object(
          'serial', c.serial,
          'status', c.status,
          'issueDate', c.issue_date,
          'type', c.certificate_type
        ) order by c.issue_date desc)
        from public.certificates c
        where c.student_id = s.id
      ), '[]'::jsonb)
    ) as item
    from public.parent_links pl
    join public.profiles s on s.id = pl.student_id
    where pl.parent_id = v_uid
  ) x;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

revoke all on function public.parent_children_summary() from public;
revoke all on function public.parent_children_summary() from anon;
grant execute on function public.parent_children_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Permission checks require aal2 once a staff member has enrolled TOTP
-- ---------------------------------------------------------------------------
create or replace function public.has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.status = 'Active'
      and (
        coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
        or not exists (
          select 1 from auth.mfa_factors f
          where f.user_id = auth.uid()
            and f.status = 'verified'
            and f.factor_type = 'totp'
        )
      )
      and (
        p.role = 'Super Admin'
        or exists (
          select 1 from public.role_permissions rp
          where rp.role = p.role and rp.permission = perm
        )
      )
  );
$function$;

commit;
