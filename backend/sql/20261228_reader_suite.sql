-- AFRICA OF HOPE digital reader suite: self-paced reading positions and private
-- storage access for self-paced uploaded materials. Additive and idempotent.

-- 1. Last reading position / resource state for self-paced weekly progress.
alter table public.self_paced_progress
  add column if not exists reader_state jsonb not null default '{}'::jsonb;

comment on column public.self_paced_progress.reader_state is
  'Self-paced reader positions: active programme/week/resource and per-resource PDF page, EPUB CFI, slide, video position and bookmarks.';

-- 2. Allow the canonical MIME types accepted by the upload validator.
update storage.buckets
set allowed_mime_types = array[
  'application/epub+zip',
  'application/msword',
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/x-zip-compressed',
  'application/zip',
  'audio/aac',
  'audio/flac',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/opus',
  'audio/wav',
  'audio/webm',
  'audio/x-m4a',
  'image/avif',
  'image/gif',
  'image/heic',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
  'text/csv',
  'text/plain',
  'text/vtt',
  'video/mp4',
  'video/ogg',
  'video/quicktime',
  'video/webm',
  'video/x-m4v'
]
where id = 'training-materials';

-- 3. A signed-in student may read a private self-paced file only when its resource
--    and week are published and the student has an active self-paced participation.
--    Staff can read previews; this mirrors the existing cohort training-material policy.
create or replace function public.can_read_self_paced_material(p_name text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.is_staff() or exists (
    select 1
    from public.self_paced_resources r
    join public.self_paced_weeks w on w.id = r.week_id
    where r.url = p_name
      and r.published = true
      and w.published = true
      and public.has_active_self_paced(w.program_id)
  );
$function$;

revoke all on function public.can_read_self_paced_material(text) from public;
grant execute on function public.can_read_self_paced_material(text) to authenticated;

drop policy if exists "training_materials_self_paced_read" on storage.objects;
create policy "training_materials_self_paced_read"
on storage.objects for select
to authenticated
using (
  bucket_id = 'training-materials'
  and public.can_read_self_paced_material(name)
);

-- 4. Instructors upload self-paced files under their week UUID folder (the same
--    path layout as cohort materials, scoped to a week instead of a cohort).
drop policy if exists "training_materials_self_paced_insert" on storage.objects;
create policy "training_materials_self_paced_insert"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'training-materials'
  and public.is_staff()
  and exists (
    select 1 from public.self_paced_weeks w
    where w.id::text = (storage.foldername(name))[1]
  )
);

drop policy if exists "training_materials_self_paced_delete" on storage.objects;
create policy "training_materials_self_paced_delete"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'training-materials'
  and public.is_staff()
  and exists (
    select 1 from public.self_paced_resources r
    where r.url = objects.name
  )
);

drop policy if exists "training_materials_self_paced_update" on storage.objects;
create policy "training_materials_self_paced_update"
on storage.objects for update
to authenticated
using (
  bucket_id = 'training-materials'
  and public.is_staff()
  and exists (
    select 1 from public.self_paced_resources r
    where r.url = objects.name
  )
)
with check (
  bucket_id = 'training-materials'
  and public.is_staff()
);
