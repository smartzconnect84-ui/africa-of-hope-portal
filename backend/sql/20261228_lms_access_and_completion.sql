-- Africa of Hope — LMS access and completion hardening
-- Scope: self-paced content visibility, submission scope, participation
-- eligibility and server-side weekly completion. No table or data deletion.
-- Safe to re-run.

begin;

-- 1. Active self-paced participation helper -----------------------------------
-- Staff keep their existing access. A student can read published self-paced
-- content only for a programme where their participation is active.

create or replace function public.has_active_self_paced(p_program uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.self_paced_participations sp
    join public.profiles p on p.id = sp.user_id and p.status = 'Active'
    where sp.user_id = auth.uid()
      and sp.program_id = p_program
      and sp.status = 'active'
      and (
        p_program = any(coalesce(p.program_ids, array[]::uuid[]))
        or exists (
          select 1
          from public.cohort_students cs
          join public.cohorts c on c.id = cs.cohort_id
          where cs.student_id = auth.uid()
            and coalesce(cs.active, true)
            and c.program_id = p_program
        )
      )
  );
$function$;

revoke all on function public.has_active_self_paced(uuid) from public, anon;
grant execute on function public.has_active_self_paced(uuid) to authenticated, service_role;

-- 2. Self-paced content: published rows require active participation ----------

drop policy if exists sp_weeks_read on public.self_paced_weeks;
create policy sp_weeks_read on public.self_paced_weeks for select to authenticated
  using (
    public.is_staff()
    or (
      published = true
      and public.has_active_self_paced(program_id)
    )
  );

drop policy if exists sp_lessons_read on public.self_paced_lessons;
create policy sp_lessons_read on public.self_paced_lessons for select to authenticated
  using (
    public.is_staff()
    or (
      published = true
      and exists (
        select 1
        from public.self_paced_weeks w
        where w.id = self_paced_lessons.week_id
          and w.published = true
          and public.has_active_self_paced(w.program_id)
      )
    )
  );

drop policy if exists sp_activities_read on public.self_paced_activities;
create policy sp_activities_read on public.self_paced_activities for select to authenticated
  using (
    public.is_staff()
    or (
      published = true
      and exists (
        select 1
        from public.self_paced_weeks w
        where w.id = self_paced_activities.week_id
          and w.published = true
          and public.has_active_self_paced(w.program_id)
      )
    )
  );

drop policy if exists sp_resources_read on public.self_paced_resources;
create policy sp_resources_read on public.self_paced_resources for select to authenticated
  using (
    public.is_staff()
    or (
      published = true
      and exists (
        select 1
        from public.self_paced_weeks w
        where w.id = self_paced_resources.week_id
          and w.published = true
          and public.has_active_self_paced(w.program_id)
      )
    )
  );

-- 3. Submissions: only for a published activity in the student's active
--    self-paced programme. Staff keep their existing marking access.

drop policy if exists sp_submissions_own_write on public.self_paced_submissions;
create policy sp_submissions_own_write on public.self_paced_submissions for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.self_paced_activities a
      join public.self_paced_weeks w on w.id = a.week_id
      where a.id = activity_id
        and a.published = true
        and w.published = true
        and public.has_active_self_paced(w.program_id)
    )
  );

drop policy if exists sp_submissions_own_update on public.self_paced_submissions;
create policy sp_submissions_own_update on public.self_paced_submissions for update to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from public.self_paced_activities a
      join public.self_paced_weeks w on w.id = a.week_id
      where a.id = activity_id
        and a.published = true
        and w.published = true
        and public.has_active_self_paced(w.program_id)
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.self_paced_activities a
      join public.self_paced_weeks w on w.id = a.week_id
      where a.id = activity_id
        and a.published = true
        and w.published = true
        and public.has_active_self_paced(w.program_id)
    )
  );

-- 4. New student participation: course must have self-paced enabled and the
--    student must be enrolled by programme or an active cohort membership.
--    Existing participations are not changed.

create or replace function public.protect_self_paced_participation_fields()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_requires boolean;
  v_enabled boolean;
  v_program_ids uuid[];
begin
  if auth.uid() is null then return new; end if;

  select p.role, p.program_ids into v_role, v_program_ids
  from public.profiles p
  where p.id = auth.uid() and p.status = 'Active';

  if v_role = 'Student' then
    select coalesce(pr.self_paced_requires_approval, false), coalesce(pr.self_paced_enabled, false)
    into v_requires, v_enabled
    from public.programs pr
    where pr.id = new.program_id;

    if tg_op = 'INSERT' then
      if not coalesce(v_enabled, false) then
        raise exception 'self_paced_not_enabled' using errcode = 'P0001';
      end if;

      if not (
        new.program_id = any(coalesce(v_program_ids, array[]::uuid[]))
        or exists (
          select 1
          from public.cohort_students cs
          join public.cohorts c on c.id = cs.cohort_id
          where cs.student_id = auth.uid()
            and coalesce(cs.active, true)
            and c.program_id = new.program_id
        )
      ) then
        raise exception 'program_enrollment_required' using errcode = 'P0001';
      end if;

      new.approved_by := null;
      new.approved_at := null;
      new.requires_approval := coalesce(v_requires, false);
      new.status := case when coalesce(v_requires, false) then 'pending_approval' else 'active' end;
    elsif tg_op = 'UPDATE' then
      if new.user_id is distinct from old.user_id or new.program_id is distinct from old.program_id then
        raise exception 'Participation identity cannot be changed' using errcode = 'P0001';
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

-- 5. Weekly completion is checked on the server. A student cannot write
--    "completed" without an active participation and the required graded work.
--    A completed week cannot be changed back by the student.

create or replace function public.protect_self_paced_progress_fields()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_program uuid;
  v_required integer;
  v_total integer;
  v_graded integer;
  v_percent integer := 0;
begin
  if auth.uid() is null then return new; end if;

  select p.role into v_role
  from public.profiles p
  where p.id = auth.uid() and p.status = 'Active';

  if v_role = 'Student' then
    if new.user_id is distinct from auth.uid() then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;

    if tg_op = 'UPDATE' and old.status = 'completed' then
      new.status := old.status;
      new.completed_at := old.completed_at;
      new.score := old.score;
      return new;
    end if;

    if new.status = 'completed' then
      select w.program_id, coalesce(w.completion_requires_percent, 80)
      into v_program, v_required
      from public.self_paced_weeks w
      where w.id = new.week_id;

      if v_program is null then
        raise exception 'week_not_found' using errcode = 'P0002';
      end if;

      if not public.has_active_self_paced(v_program) then
        raise exception 'self_paced_participation_required' using errcode = 'P0001';
      end if;

      select count(*) into v_total
      from public.self_paced_activities a
      where a.week_id = new.week_id and a.published = true;

      if v_total > 0 then
        select count(*) into v_graded
        from public.self_paced_activities a
        join public.self_paced_submissions s
          on s.activity_id = a.id and s.user_id = auth.uid() and s.status = 'graded'
        where a.week_id = new.week_id and a.published = true;

        v_percent := round(v_graded::numeric / v_total * 100);
        if v_percent < v_required then
          raise exception 'self_paced_requirements_not_met' using errcode = 'P0001';
        end if;
      else
        v_percent := 100;
      end if;

      new.score := v_percent;
      new.completed_at := coalesce(new.completed_at, now());
    else
      new.score := null;
      new.completed_at := null;
    end if;
  end if;

  return new;
end $function$;

drop trigger if exists protect_self_paced_progress_fields on public.self_paced_progress;
create trigger protect_self_paced_progress_fields
  before insert or update on public.self_paced_progress
  for each row execute function public.protect_self_paced_progress_fields();

-- 6. Storage: approved programme-level materials (no cohort) can be opened by
--    enrolled programme students, matching the training_materials read policy.

drop policy if exists training_materials_private_read on storage.objects;
create policy training_materials_private_read on storage.objects for select to authenticated
  using (
    bucket_id = 'training-materials'
    and exists (
      select 1
      from public.training_materials m
      where m.file_path = objects.name
        and (
          (
            m.status = 'approved'
            and m.archived_at is null
            and (
              (m.cohort_id is not null and public.is_cohort_member(m.cohort_id))
              or (m.cohort_id is null and m.program_id is not null and public.is_program_student(m.program_id))
            )
          )
          or (
            public.has_permission('materials.manage')
            and m.cohort_id is not null
            and public.is_cohort_teacher(m.cohort_id)
          )
          or public.has_permission('materials.approve')
        )
    )
  );

commit;
