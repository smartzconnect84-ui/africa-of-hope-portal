-- Accept Backblaze B2 paths in database checks for private uploads.
--
-- Classwork attachments and transparency PDFs can now be saved as
-- "b2:<bucket>/<key>". These checks still expected a Supabase Storage row, so
-- valid B2 uploads were rejected when the user submitted or published them.
-- Keep the old Supabase Storage check for legacy paths.

CREATE OR REPLACE FUNCTION public.submit_classwork(p_assignment_id uuid, p_response_text text, p_attachment_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_assignment public.assignments%rowtype;
  v_sub public.submissions%rowtype;
  v_response text;
  v_attachment text;
  v_is_late boolean;
  v_cohort_teacher uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  select * into v_assignment from public.assignments where id = p_assignment_id;
  if v_assignment.id is null then raise exception 'assignment_not_found' using errcode = 'P0002'; end if;
  -- Re-check cohort membership at submit time too, in case the student was
  -- removed from the cohort between starting and submitting the classwork.
  if not public.is_cohort_member(v_assignment.cohort_id) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select * into v_sub from public.submissions
  where assignment_id = p_assignment_id and student_id = auth.uid() for update;
  if v_sub.id is null or v_sub.started_at is null then
    raise exception 'classwork_not_started' using errcode = 'P0001';
  end if;
  if v_sub.status in ('Submitted', 'Graded') then
    raise exception 'classwork_already_submitted' using errcode = 'P0001';
  end if;

  v_response := coalesce(p_response_text, '');
  v_attachment := nullif(btrim(coalesce(p_attachment_path, '')), '');

  if v_attachment is not null then
    if v_attachment like 'b2:classwork-submissions/%' then
      if substr(v_attachment, length('b2:classwork-submissions/') + 1)
         not like (p_assignment_id::text || '/' || auth.uid()::text || '/%') then
        raise exception 'invalid_attachment_path' using errcode = 'P0001';
      end if;
    else
      if v_attachment not like (p_assignment_id::text || '/' || auth.uid()::text || '/%') then
        raise exception 'invalid_attachment_path' using errcode = 'P0001';
      end if;
      if not exists (select 1 from storage.objects where bucket_id = 'classwork-submissions' and name = v_attachment) then
        raise exception 'attachment_not_found' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if length(btrim(v_response)) = 0 and v_attachment is null then
    raise exception 'classwork_empty' using errcode = 'P0001';
  end if;

  v_is_late := (
    v_assignment.time_limit_minutes is not null
    and now() > v_sub.started_at + (v_assignment.time_limit_minutes || ' minutes')::interval + interval '2 minutes'
  ) or (v_assignment.due_date is not null and now()::date > v_assignment.due_date);

  update public.submissions
  set status = 'Submitted',
      submitted_at = now(),
      response_text = v_response,
      attachment_path = v_attachment,
      time_spent_seconds = greatest(0, extract(epoch from (now() - v_sub.started_at))::integer),
      is_late = v_is_late
  where id = v_sub.id
  returning * into v_sub;

  select teacher_id into v_cohort_teacher from public.cohorts where id = v_assignment.cohort_id;
  if v_cohort_teacher is not null then
    insert into public.notifications (recipient_id, kind, title, body, entity_type, entity_id)
    values (
      v_cohort_teacher, 'classwork_submitted', 'Classwork submitted',
      coalesce((select full_name from public.profiles where id = auth.uid()), 'A student')
        || ' submitted "' || v_assignment.title || '"' || case when v_is_late then ' (late).' else '.' end,
      'submission', v_sub.id
    );
  end if;

  return jsonb_build_object(
    'submission_id', v_sub.id, 'status', v_sub.status, 'is_late', v_sub.is_late, 'submitted_at', v_sub.submitted_at
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_transparency_file()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.published
     and coalesce(new.file_path, '') not like 'b2:transparency-reports/%'
     and not exists (
       select 1 from storage.objects
       where bucket_id = 'transparency-reports' and name = new.file_path
     ) then
    raise exception 'Upload the official PDF before publishing';
  end if;
  return new;
end;
$function$;
