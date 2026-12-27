-- Africa of Hope — Professional Multimedia LMS extension
-- Extends the existing learning_units, training_materials, learning_memory,
-- storage bucket and approval workflow. No duplicate course/lesson tables.
-- Safe to re-run.

begin;

-- 1. Lesson hierarchy and multimedia metadata --------------------------------

alter table public.learning_units
  add column if not exists parent_id uuid references public.learning_units(id) on delete set null,
  add column if not exists learning_objectives text[] not null default '{}'::text[],
  add column if not exists lesson_type text not null default 'mixed',
  add column if not exists content_body text not null default '',
  add column if not exists estimated_minutes integer,
  add column if not exists archived_at timestamp with time zone,
  add column if not exists published_at timestamp with time zone;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'learning_units_lesson_type_check') then
    alter table public.learning_units
      add constraint learning_units_lesson_type_check
      check (lesson_type in ('mixed', 'video', 'image', 'document', 'flipbook', 'audio', 'text'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'learning_units_estimated_minutes_check') then
    alter table public.learning_units
      add constraint learning_units_estimated_minutes_check
      check (estimated_minutes is null or (estimated_minutes >= 0 and estimated_minutes <= 100000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'learning_units_parent_not_self') then
    alter table public.learning_units
      add constraint learning_units_parent_not_self check (parent_id is null or parent_id <> id);
  end if;
end $$;

create index if not exists learning_units_parent_idx on public.learning_units (parent_id);
create index if not exists learning_units_archived_idx on public.learning_units (cohort_id, archived_at);

-- 2. Training materials (multimedia attachments) ------------------------------

alter table public.training_materials
  add column if not exists file_name text,
  add column if not exists file_size bigint,
  add column if not exists sort_order integer not null default 0,
  add column if not exists captions_url text,
  add column if not exists archived_at timestamp with time zone,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'training_materials_captions_url_check') then
    alter table public.training_materials
      add constraint training_materials_captions_url_check
      check (captions_url is null or captions_url ~* '^https://');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'training_materials_file_size_check') then
    alter table public.training_materials
      add constraint training_materials_file_size_check
      check (file_size is null or file_size >= 0);
  end if;
end $$;

create index if not exists training_materials_unit_order_idx
  on public.training_materials (learning_unit_id, sort_order, created_at);

-- 3. Learning memory: resume positions, flipbook page and bookmarks ------------

alter table public.learning_memory
  add column if not exists viewer_state jsonb not null default '{}'::jsonb;

-- 4. Approval validation: assessments stay compulsory when linked, but --------
-- multimedia lessons/modules/chapters can be published without a quiz. Existing
-- lessons that carry a quiz/classwork are still fully validated.

create or replace function public._validate_learning_unit_approval()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  assignment_cohort uuid;
  assignment_weight numeric;
  quiz_found uuid;
  quiz_cohort uuid;
  quiz_program uuid;
  quiz_weight numeric;
  quiz_status text;
begin
  if new.status <> 'approved' then
    return new;
  end if;

  if new.cohort_id is null then
    raise exception 'approved_learning_unit_requires_cohort' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.cohorts c where c.id = new.cohort_id and c.program_id = new.program_id
  ) then
    raise exception 'learning_unit_cohort_program_mismatch' using errcode = 'P0001';
  end if;

  -- Multimedia lessons may be content-only. When an assessment is linked,
  -- both quiz and classwork must still be present and valid.
  if new.quiz_id is null and new.classwork_assignment_id is null then
    return new;
  end if;
  if new.quiz_id is null or new.classwork_assignment_id is null then
    raise exception 'approved_learning_unit_requires_quiz_and_classwork' using errcode = 'P0001';
  end if;

  select cohort_id, grade_weight into assignment_cohort, assignment_weight
  from public.assignments where id = new.classwork_assignment_id;
  select id, cohort_id, program_id, grade_weight, status into quiz_found, quiz_cohort, quiz_program, quiz_weight, quiz_status
  from public.quizzes where id = new.quiz_id;

  if assignment_cohort is null or quiz_found is null then
    raise exception 'approved_learning_unit_components_not_found' using errcode = 'P0002';
  end if;
  if assignment_weight <= 0 or quiz_weight <= 0 then
    raise exception 'approved_learning_unit_components_require_grade_weight' using errcode = 'P0001';
  end if;
  if quiz_status <> 'published' then
    raise exception 'approved_learning_unit_requires_published_quiz' using errcode = 'P0001';
  end if;
  if assignment_cohort <> new.cohort_id then
    raise exception 'learning_unit_assignment_cohort_mismatch' using errcode = 'P0001';
  end if;
  if quiz_cohort is not null and quiz_cohort <> new.cohort_id then
    raise exception 'learning_unit_quiz_cohort_mismatch' using errcode = 'P0001';
  end if;
  if quiz_cohort is null and quiz_program <> new.program_id then
    raise exception 'learning_unit_quiz_program_mismatch' using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

-- 5. Row-level security: hide archived content and let assigned instructors
-- and administrators edit published lessons/materials without changing status.

drop policy if exists learning_units_read on public.learning_units;
create policy learning_units_read on public.learning_units for select to authenticated
  using (
    (
      archived_at is null
      and status = 'approved'
      and cohort_id is not null
      and is_cohort_member(cohort_id)
    )
    or can_manage_learning_unit(id)
    or is_academic_reviewer()
    or (
      archived_at is null
      and has_permission('lessons.manage')
      and cohort_id is not null
      and is_cohort_teacher(cohort_id)
    )
    or (
      archived_at is not null
      and (
        is_academic_reviewer()
        or (has_permission('lessons.manage') and cohort_id is not null and is_cohort_teacher(cohort_id))
        or created_by = auth.uid()
      )
    )
  );

drop policy if exists training_materials_read on public.training_materials;
create policy training_materials_read on public.training_materials for select to authenticated
  using (
    (
      archived_at is null
      and status = 'approved'
      and (
        (cohort_id is not null and is_cohort_member(cohort_id))
        or (cohort_id is null and program_id is not null and is_program_student(program_id))
      )
    )
    or created_by = auth.uid()
    or (cohort_id is not null and is_cohort_teacher(cohort_id) and (has_permission('materials.manage') or has_permission('materials.approve')))
    or has_permission('materials.approve')
  );

drop policy if exists learning_units_edit_published on public.learning_units;
create policy learning_units_edit_published on public.learning_units for update to authenticated
  using (
    status = 'approved' and (
      is_academic_reviewer()
      or (has_permission('lessons.manage') and cohort_id is not null and is_cohort_teacher(cohort_id))
    )
  )
  with check (
    status = 'approved' and (
      is_academic_reviewer()
      or (has_permission('lessons.manage') and cohort_id is not null and is_cohort_teacher(cohort_id))
    )
  );

drop policy if exists training_materials_edit_published on public.training_materials;
create policy training_materials_edit_published on public.training_materials for update to authenticated
  using (
    status = 'approved' and (
      has_permission('materials.approve')
      or (has_permission('materials.manage') and cohort_id is not null and is_cohort_teacher(cohort_id))
    )
  )
  with check (
    status = 'approved' and (
      has_permission('materials.approve')
      or (has_permission('materials.manage') and cohort_id is not null and is_cohort_teacher(cohort_id))
    )
  );

-- Private storage: archived materials are no longer readable by students.
drop policy if exists training_materials_private_read on storage.objects;
create policy training_materials_private_read on storage.objects for select to authenticated
  using (
    bucket_id = 'training-materials' and exists (
      select 1 from training_materials m
      where m.file_path = objects.name
        and (
          (m.status = 'approved' and m.archived_at is null and is_cohort_member(m.cohort_id))
          or (has_permission('materials.manage') and m.cohort_id is not null and is_cohort_teacher(m.cohort_id))
          or has_permission('materials.approve')
        )
    )
  );

-- 6. Secure RPCs for publishing, archiving and duplicating --------------------

create or replace function public.publish_learning_unit(p_unit_id uuid, p_publish boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not public.has_permission('academic_plans.approve') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  update public.learning_units
    set status = case when p_publish then 'approved' else 'draft' end,
        published_at = case when p_publish then now() else null end,
        reviewed_at = case when p_publish then now() else reviewed_at end,
        reviewed_by = case when p_publish then auth.uid() else reviewed_by end,
        revision_note = case when p_publish then null else revision_note end
    where id = p_unit_id and archived_at is null
    returning jsonb_build_object('entity_type', 'learning_unit', 'entity_id', id, 'status', status, 'published', status = 'approved')
    into result;

  if result is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return result;
end;
$function$;

create or replace function public.publish_training_material(p_material_id uuid, p_publish boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not (public.has_permission('materials.approve') or public.has_permission('academic_plans.approve')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  update public.training_materials
    set status = case when p_publish then 'approved' else 'draft' end,
        approved_at = case when p_publish then now() else null end,
        reviewed_at = case when p_publish then now() else reviewed_at end,
        reviewed_by = case when p_publish then auth.uid() else reviewed_by end,
        revision_note = case when p_publish then null else revision_note end
    where id = p_material_id and archived_at is null
    returning jsonb_build_object('entity_type', 'training_material', 'entity_id', id, 'status', status, 'published', status = 'approved')
    into result;

  if result is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return result;
end;
$function$;

create or replace function public.archive_lms_item(p_entity_type text, p_entity_id uuid, p_archive boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result jsonb;
  allowed boolean := false;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  if p_entity_type = 'learning_unit' then
    if public.is_academic_reviewer() or public.can_manage_learning_unit(p_entity_id) then
      allowed := true;
    end if;
    if not allowed then raise exception 'forbidden' using errcode = 'P0001'; end if;
    update public.learning_units
      set archived_at = case when p_archive then now() else null end
      where id = p_entity_id
      returning jsonb_build_object('entity_type', p_entity_type, 'entity_id', id, 'archived', archived_at is not null)
      into result;
  elsif p_entity_type = 'training_material' then
    select exists (
      select 1 from public.training_materials m
      where m.id = p_entity_id and (
        m.created_by = auth.uid()
        or public.has_permission('materials.approve')
        or (public.has_permission('materials.manage') and m.cohort_id is not null and public.is_cohort_teacher(m.cohort_id))
      )
    ) into allowed;
    if not allowed then raise exception 'forbidden' using errcode = 'P0001'; end if;
    update public.training_materials
      set archived_at = case when p_archive then now() else null end
      where id = p_entity_id
      returning jsonb_build_object('entity_type', p_entity_type, 'entity_id', id, 'archived', archived_at is not null)
      into result;
  else
    raise exception 'unsupported_entity_type' using errcode = 'P0001';
  end if;

  if result is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return result;
end;
$function$;

create or replace function public.duplicate_learning_unit(p_unit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  src public.learning_units%rowtype;
  new_unit public.learning_units%rowtype;
  next_position integer;
  copied_materials integer := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into src from public.learning_units where id = p_unit_id;
  if src.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not (
    public.is_academic_reviewer()
    or (public.has_permission('lessons.manage') and src.cohort_id is not null and public.is_cohort_teacher(src.cohort_id))
    or src.created_by = auth.uid()
  ) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select coalesce(max(position), 0) + 1 into next_position
  from public.learning_units
  where cohort_id is not distinct from src.cohort_id
    and program_id = src.program_id
    and parent_id is not distinct from src.parent_id;

  insert into public.learning_units (
    program_id, cohort_id, course_plan_id, parent_id, title, summary, unit_type,
    position, available_from, due_at, quiz_id, classwork_assignment_id, status,
    created_by, learning_objectives, lesson_type, content_body, estimated_minutes
  ) values (
    src.program_id, src.cohort_id, src.course_plan_id, src.parent_id,
    left(btrim(src.title) || ' (copy)', 250), src.summary, src.unit_type,
    next_position, null, src.due_at, null, null, 'draft',
    auth.uid(), src.learning_objectives, src.lesson_type, src.content_body, src.estimated_minutes
  )
  returning * into new_unit;

  insert into public.training_materials (
    program_id, cohort_id, learning_unit_id, created_by, title, description,
    material_type, file_path, external_url, mime_type, status, file_name, file_size,
    sort_order, captions_url, metadata
  )
  select
    m.program_id, m.cohort_id, new_unit.id, auth.uid(), m.title, m.description,
    m.material_type, m.file_path, m.external_url, m.mime_type, 'draft', m.file_name, m.file_size,
    m.sort_order, m.captions_url, m.metadata
  from public.training_materials m
  where m.learning_unit_id = src.id and m.archived_at is null;
  get diagnostics copied_materials = row_count;

  return jsonb_build_object(
    'entity_type', 'learning_unit',
    'entity_id', new_unit.id,
    'status', new_unit.status,
    'copied_materials', copied_materials
  );
end;
$function$;

revoke all on function public.publish_learning_unit(uuid, boolean) from public, anon;
revoke all on function public.publish_training_material(uuid, boolean) from public, anon;
revoke all on function public.archive_lms_item(text, uuid, boolean) from public, anon;
revoke all on function public.duplicate_learning_unit(uuid) from public, anon;
grant execute on function public.publish_learning_unit(uuid, boolean) to authenticated, service_role;
grant execute on function public.publish_training_material(uuid, boolean) to authenticated, service_role;
grant execute on function public.archive_lms_item(text, uuid, boolean) to authenticated, service_role;
grant execute on function public.duplicate_learning_unit(uuid) to authenticated, service_role;

-- 7. Storage bucket: larger uploads and formats used by multimedia lessons ----

update storage.buckets
  set file_size_limit = 104857600,
      allowed_mime_types = array[
        'application/pdf', 'text/plain', 'text/csv', 'text/vtt', 'application/zip',
        'application/x-zip-compressed', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'image/svg+xml', 'image/heic', 'video/mp4', 'video/webm', 'video/quicktime',
        'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/webm',
        'application/msword', 'application/vnd.ms-powerpoint', 'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ]
  where id = 'training-materials';

-- 8. Nested chapters/modules: auto-complete parents and count leaf lessons for
-- course completion, so multimedia containers do not block student progress.

create index if not exists learning_units_cohort_parent_idx
  on public.learning_units (cohort_id, parent_id, position);

create or replace function public.record_learning_progress(p_unit_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cohort uuid;
  v_parent uuid;
  v_parent_next uuid;
  v_children integer;
  v_unfinished integer;
  v_enrollment public.course_enrollments%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if p_status not in ('in_progress', 'completed') then
    raise exception 'invalid_progress_status' using errcode = 'P0001';
  end if;

  select cohort_id, parent_id into v_cohort, v_parent
  from public.learning_units where id = p_unit_id and archived_at is null;
  if v_cohort is null then raise exception 'learning_unit_not_found' using errcode = 'P0002'; end if;

  if not (public.has_permission('academic_plans.approve') or public.is_cohort_teacher(v_cohort))
     and not public.is_cohort_member(v_cohort) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  insert into public.student_learning_progress (student_id, cohort_id, learning_unit_id, status, progress_percent, completed_at)
  values (auth.uid(), v_cohort, p_unit_id, p_status, case when p_status = 'completed' then 100 else 50 end,
    case when p_status = 'completed' then now() else null end)
  on conflict (student_id, cohort_id, learning_unit_id) do update
    set status = excluded.status,
        progress_percent = greatest(public.student_learning_progress.progress_percent, excluded.progress_percent),
        completed_at = case when excluded.status = 'completed' then coalesce(public.student_learning_progress.completed_at, now()) else public.student_learning_progress.completed_at end;

  -- When every approved child lesson of a chapter/module is complete, complete
  -- the parent as well, and continue up the hierarchy.
  if p_status = 'completed' and v_parent is not null then
    loop
      select count(*) into v_children
      from public.learning_units c
      where c.parent_id = v_parent and c.status = 'approved' and c.archived_at is null;

      select count(*) into v_unfinished
      from public.learning_units c
      where c.parent_id = v_parent and c.status = 'approved' and c.archived_at is null
        and not exists (
          select 1 from public.student_learning_progress sp
          where sp.student_id = auth.uid() and sp.cohort_id = v_cohort
            and sp.learning_unit_id = c.id and sp.status = 'completed'
        );

      exit when v_children = 0 or v_unfinished > 0;

      insert into public.student_learning_progress (student_id, cohort_id, learning_unit_id, status, progress_percent, completed_at)
      values (auth.uid(), v_cohort, v_parent, 'completed', 100, now())
      on conflict (student_id, cohort_id, learning_unit_id) do update
        set status = 'completed',
            progress_percent = 100,
            completed_at = coalesce(public.student_learning_progress.completed_at, now());

      select parent_id into v_parent_next from public.learning_units where id = v_parent;
      exit when v_parent_next is null or v_parent_next = v_parent;
      v_parent := v_parent_next;
    end loop;
  end if;

  select * into v_enrollment from public.course_enrollments where cohort_id = v_cohort and student_id = auth.uid();

  return jsonb_build_object(
    'unit_id', p_unit_id, 'status', p_status,
    'progress_percent', v_enrollment.progress_percent,
    'completion_status', v_enrollment.completion_status
  );
end;
$function$;

create or replace function public._recompute_enrollment_progress(p_enrollment_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_enrollment public.course_enrollments%rowtype;
  v_total integer;
  v_completed integer;
  v_pct numeric;
  v_status text;
  v_closed boolean;
begin
  select * into v_enrollment from public.course_enrollments where id = p_enrollment_id for update;
  if v_enrollment.id is null then
    return;
  end if;

  select count(*) into v_total
  from public.learning_units u
  where u.cohort_id = v_enrollment.cohort_id and u.status = 'approved' and u.archived_at is null
    and not exists (
      select 1 from public.learning_units ch
      where ch.parent_id = u.id and ch.status = 'approved' and ch.archived_at is null
    );

  select count(*) into v_completed
  from public.student_learning_progress p
  join public.learning_units u on u.id = p.learning_unit_id
  where p.student_id = v_enrollment.student_id and p.cohort_id = v_enrollment.cohort_id
    and p.status = 'completed' and u.status = 'approved' and u.archived_at is null
    and not exists (
      select 1 from public.learning_units ch
      where ch.parent_id = u.id and ch.status = 'approved' and ch.archived_at is null
    );

  v_pct := case when v_total = 0 then 0 else round(v_completed::numeric / v_total * 100, 2) end;
  v_status := case
    when v_total > 0 and v_completed >= v_total then 'completed_pending_review'
    when v_completed > 0 then 'in_progress'
    else 'not_started'
  end;

  v_closed := exists (
    select 1 from public.notifications n
    where n.recipient_id = v_enrollment.student_id and n.kind = 'course_window_closed'
      and n.entity_type = 'enrollment' and n.entity_id = v_enrollment.id
  );

  if v_closed or v_enrollment.completion_status in ('completed', 'incomplete', 'withdrawn', 'cancelled') then
    v_status := v_enrollment.completion_status;
  end if;

  if v_enrollment.progress_percent is distinct from v_pct
     or v_enrollment.completion_status is distinct from v_status then
    update public.course_enrollments
    set progress_percent = v_pct, completion_status = v_status
    where id = v_enrollment.id;
  end if;
end;
$function$;

create or replace function public.my_course_status()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result jsonb := '[]'::jsonb;
  e record;
  entry jsonb;
  v_standing jsonb;
  v_units_total integer;
  v_units_completed integer;
  v_next_unit jsonb;
  v_overdue jsonb;
  v_deadlines jsonb;
  v_grade jsonb;
  v_window text;
  v_days_remaining integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  for e in
    select ce.id as enrollment_id, ce.cohort_id, ce.progress_percent, ce.completion_status,
           c.name as cohort_name, c.program_id, c.start_date, c.end_date,
           p.title as program_title, p.required_attendance_percent, p.completion_pass_mark
    from public.course_enrollments ce
    join public.cohorts c on c.id = ce.cohort_id
    join public.programs p on p.id = c.program_id
    where ce.student_id = auth.uid() and ce.status in ('approved', 'active', 'completed')
    order by c.start_date desc
  loop
    v_window := case
      when e.start_date > current_date then 'upcoming'
      when e.end_date < current_date then 'ended'
      else 'active'
    end;
    v_days_remaining := e.end_date - current_date;
    v_standing := public._attendance_standing(auth.uid(), e.cohort_id);

    select count(*) into v_units_total
    from public.learning_units u
    where u.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
      and not exists (
        select 1 from public.learning_units ch
        where ch.parent_id = u.id and ch.status = 'approved' and ch.archived_at is null
      );

    select count(*) into v_units_completed
    from public.student_learning_progress sp
    join public.learning_units u on u.id = sp.learning_unit_id
    where sp.student_id = auth.uid() and sp.cohort_id = e.cohort_id
      and sp.status = 'completed' and u.status = 'approved' and u.archived_at is null
      and not exists (
        select 1 from public.learning_units ch
        where ch.parent_id = u.id and ch.status = 'approved' and ch.archived_at is null
      );

    select jsonb_build_object('id', u.id, 'title', u.title, 'unit_type', u.unit_type, 'position', u.position, 'available_from', u.available_from, 'due_at', u.due_at)
    into v_next_unit
    from public.learning_units u
    where u.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
      and not exists (
        select 1 from public.learning_units ch
        where ch.parent_id = u.id and ch.status = 'approved' and ch.archived_at is null
      )
      and (u.available_from is null or u.available_from <= now())
      and not exists (
        select 1 from public.student_learning_progress sp
        where sp.learning_unit_id = u.id and sp.student_id = auth.uid() and sp.status = 'completed'
      )
    order by u.position asc
    limit 1;

    select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'title', u.title, 'due_at', u.due_at) order by u.due_at asc), '[]'::jsonb)
    into v_overdue
    from public.learning_units u
    where u.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
      and u.due_at is not null and u.due_at < now()
      and not exists (
        select 1 from public.student_learning_progress sp
        where sp.learning_unit_id = u.id and sp.student_id = auth.uid() and sp.status = 'completed'
      );

    select coalesce(jsonb_agg(d order by (d ->> 'due_at')::timestamptz asc), '[]'::jsonb) into v_deadlines
    from (
      select jsonb_build_object('kind', 'classwork', 'id', a.id, 'title', a.title, 'due_at', a.due_date::timestamptz) as d
      from public.assignments a
      join public.learning_units u on u.classwork_assignment_id = a.id
      where a.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
        and a.due_date between current_date and current_date + 14
      union all
      select jsonb_build_object('kind', 'quiz', 'id', q.id, 'title', q.title, 'due_at', u.due_at)
      from public.quizzes q
      join public.learning_units u on u.quiz_id = q.id
      where u.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
        and u.due_at between now() and now() + interval '14 days'
      union all
      select jsonb_build_object('kind', 'unit', 'id', u.id, 'title', u.title, 'due_at', u.due_at)
      from public.learning_units u
      where u.cohort_id = e.cohort_id and u.status = 'approved' and u.archived_at is null
        and u.due_at is not null and u.due_at between now() and now() + interval '14 days'
    ) merged(d);

    select public.course_grade_summary(auth.uid(), e.cohort_id) into v_grade;

    entry := jsonb_build_object(
      'cohort_id', e.cohort_id, 'cohort_name', e.cohort_name, 'program_id', e.program_id, 'program_title', e.program_title,
      'start_date', e.start_date, 'end_date', e.end_date, 'days_remaining', v_days_remaining, 'window', v_window,
      'required_attendance_percent', e.required_attendance_percent, 'completion_pass_mark', e.completion_pass_mark,
      'sessions_held', v_standing -> 'sessions_held', 'sessions_attended', v_standing -> 'sessions_attended',
      'sessions_missed', v_standing -> 'sessions_missed', 'attendance_percent', v_standing -> 'attendance_percent',
      'attendance_ok', (v_standing ->> 'attendance_percent') is null or (v_standing ->> 'attendance_percent')::numeric >= e.required_attendance_percent,
      'missed', v_standing -> 'missed',
      'units_total', v_units_total, 'units_completed', v_units_completed,
      'progress_percent', e.progress_percent, 'completion_status', e.completion_status,
      'next_unit', v_next_unit, 'overdue_units', v_overdue, 'upcoming_deadlines', v_deadlines, 'grade', v_grade
    );
    result := result || jsonb_build_array(entry);
  end loop;

  return result;
end;
$function$;

-- 9. Guard publication state: assigned instructors can edit published content
-- in place, but only reviewers may change published <-> draft status.

create or replace function public._guard_lms_publication_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  allowed boolean;
begin
  -- Service-role / maintenance writes have no end-user JWT.
  if auth.uid() is null then
    return new;
  end if;
  -- Only publication transitions (to/from approved) are restricted here.
  -- Draft → submitted → review → revision/rejected stays with the existing
  -- approval workflow and its RPC checks.
  if new.status is distinct from old.status and (old.status = 'approved' or new.status = 'approved') then
    if tg_table_name = 'learning_units' then
      allowed := public.is_academic_reviewer();
    else
      allowed := public.has_permission('materials.approve') or public.has_permission('academic_plans.approve');
    end if;
    if not allowed then
      raise exception 'forbidden_status_change' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists learning_units_guard_publication on public.learning_units;
create trigger learning_units_guard_publication
  before update of status on public.learning_units
  for each row execute function public._guard_lms_publication_change();

drop trigger if exists training_materials_guard_publication on public.training_materials;
create trigger training_materials_guard_publication
  before update of status on public.training_materials
  for each row execute function public._guard_lms_publication_change();

-- 10. Duplicated lessons may point at the same immutable stored file. Replace
-- the single-reference unique index with a lookup index; frontend cleanup only
-- deletes a stored object when no remaining material row references it.

drop index if exists public.training_materials_file_path_key;
create index if not exists training_materials_file_path_idx
  on public.training_materials (file_path) where file_path is not null;

commit;
