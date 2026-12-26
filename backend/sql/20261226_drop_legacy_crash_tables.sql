-- Remove the legacy crash-course tables.
-- The live Crashed Course feature stores its programmes in public.programs
-- with category = 'Crashed Course' (see 20261219_crashed_course_and_blog_link.sql).
-- These five tables were empty and had no references from the app, RPCs or views.

begin;

drop table if exists public.crash_course_attempts cascade;
drop table if exists public.crash_course_enrollments cascade;
drop table if exists public.crash_course_lessons cascade;
drop table if exists public.crash_courses cascade;
drop table if exists public.crash_programs cascade;

commit;
