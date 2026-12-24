-- Fix transparency report uploads. The old policy regex had a double-escaped
-- dot ("\\.pdf"), so no UUID.pdf object name could match it. Every staff upload
-- failed with "new row violates row-level security policy". Use [.] for a
-- literal dot so the policy accepts bare UUID.pdf names as intended.
drop policy if exists "transparency_file_upload" on storage.objects;
create policy "transparency_file_upload" on storage.objects for insert to "authenticated"
  with check (
    (bucket_id = 'transparency-reports'::text)
    and has_permission('cms.manage'::text)
    and (name ~ '^[0-9a-f-]{36}[.]pdf$'::text)
  );
