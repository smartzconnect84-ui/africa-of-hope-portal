-- Crashed Course category: special short courses that run for 3 to 7 days.
-- Also repoint blog-program and application links to the live programmes table
-- (the old crash_programs table is unused and empty).

begin;

alter table public.programs
  add column if not exists duration_days integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.programs'::regclass
      and conname = 'programs_crashed_course_duration_days_check'
  ) then
    alter table public.programs
      add constraint programs_crashed_course_duration_days_check
      check (
        lower(btrim(coalesce(category, ''))) <> 'crashed course'
        or (duration_days is not null and duration_days between 3 and 7)
      );
  end if;
end $$;

-- Blog posts link to live programmes so the Apply button resolves a Crashed Course.
alter table public.blog_posts
  drop constraint if exists blog_posts_program_id_fkey;
alter table public.blog_posts
  add constraint blog_posts_program_id_fkey
  foreign key (program_id) references public.programs(id) on delete set null;

-- Programme applications use the same live programme ids.
alter table public.program_applications
  drop constraint if exists program_applications_program_id_fkey;
alter table public.program_applications
  add constraint program_applications_program_id_fkey
  foreign key (program_id) references public.programs(id) on delete set null;

-- Portal display title for the teaching role.
update public.roles
  set label = 'Instructor'
  where name = 'Teacher-Instructor';

commit;
