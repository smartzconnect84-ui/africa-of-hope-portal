-- Assign an official, unique programme code to every programme.
-- The code uses the immutable course number, e.g. AOH-CRS-000054.
-- Existing codes are replaced and new programmes get their code from the trigger.

create or replace function public.programs_ensure_code()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.course_number is null then
    new.code := coalesce(
      nullif(btrim(new.code), ''),
      'AOH-CRS-' || upper(substr(replace(new.id::text, '-', ''), 1, 6))
    );
  else
    new.code := 'AOH-CRS-' || lpad(new.course_number::text, 6, '0');
  end if;
  return new;
end;
$function$;

update public.programs
set code = 'AOH-CRS-' || lpad(course_number::text, 6, '0');
