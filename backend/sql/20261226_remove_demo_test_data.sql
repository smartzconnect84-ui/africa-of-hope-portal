-- Remove confirmed test/demo records from production.
-- Keeps all real student, staff, programme and financial records.

-- Test support pledges submitted by the administrator with placeholder text.
delete from public.support_pledges
where email = 'shedrickknungehn@gmail.com'
  and (
    message ilike '%jfjr%'
    or message ilike '%i''m shd%'
    or name ilike '%jfjr%'
  );

-- Duplicate submitted copy of an already approved training material
-- (same title, same creator, same external URL).
delete from public.training_materials tm
where tm.status = 'submitted'
  and tm.created_by = 'b618ede0-e065-4c75-a0f1-fcb3990ca561'
  and exists (
    select 1 from public.training_materials approved
    where approved.status = 'approved'
      and approved.program_id = tm.program_id
      and approved.title = tm.title
      and approved.external_url is not distinct from tm.external_url
  );
