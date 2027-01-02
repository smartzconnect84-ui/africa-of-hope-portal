-- Academic standardization: central programme record, awards, cohort intakes and academic calendar.
-- Safe to run more than once. Existing programme IDs, durations, awards and registration amounts are preserved.

-- 1. Programmes: central fields requested by the academic office -----------------
alter table public.programs add column if not exists programme_category text;
alter table public.programs add column if not exists course_objectives text not null default '';
alter table public.programs add column if not exists learning_outcomes text not null default '';
alter table public.programs add column if not exists total_learning_hours integer;
alter table public.programs add column if not exists registration_fee numeric;
alter table public.programs add column if not exists tuition_sponsored boolean not null default true;
alter table public.programs add column if not exists tuition_note text not null default '';
alter table public.programs add column if not exists payment_arrangements text not null default '';
alter table public.programs add column if not exists assessment_requirements text not null default '';
alter table public.programs add column if not exists award_type text;
alter table public.programs add column if not exists instructor_id uuid references public.profiles(id) on delete set null;

update public.programs
set programme_category = case
  when coalesce(duration_days, 0) between 3 and 7 or lower(coalesce(category, '')) in ('crashed course', 'intensive short courses')
    then 'Intensive Short Courses'
  when coalesce(duration_weeks, 0) >= 26
    then 'Extended Professional Programmes'
  else 'Short Certificate Programmes'
end
where programme_category is null or btrim(programme_category) = '';

-- Rename the legacy public category and replace its old constraint.
update public.programs
set category = 'Intensive Short Courses'
where lower(btrim(coalesce(category, ''))) = 'crashed course';

alter table public.programs drop constraint if exists programs_crashed_course_duration_days_check;
alter table public.programs drop constraint if exists programs_intensive_short_duration_check;
alter table public.programs add constraint programs_intensive_short_duration_check
  check (
    lower(btrim(coalesce(category, ''))) <> 'intensive short courses'
    or (duration_days is not null and duration_days between 3 and 7)
  );
alter table public.programs drop constraint if exists programs_programme_category_check;
alter table public.programs add constraint programs_programme_category_check
  check (programme_category in ('Intensive Short Courses', 'Short Certificate Programmes', 'Extended Professional Programmes'));
-- Keep the legacy category column aligned with the standard organisational category.
update public.programs set category = programme_category where category is distinct from programme_category;

-- Preserve the approved registration packages in the dedicated column. Tuition is sponsored.
update public.programs
set registration_fee = coalesce(registration_fee, tuition, 0);
update public.programs set tuition = 0 where tuition is not null and tuition <> 0;
alter table public.programs alter column registration_fee set default 0;
alter table public.programs alter column registration_fee set not null;

update public.programs
set total_learning_hours = case
  when duration_days is not null and duration_days > 0 then duration_days * 6
  when duration_weeks is not null and duration_weeks > 0 then duration_weeks * 4
  else null
end
where total_learning_hours is null;

update public.programs
set course_objectives = 'Equip learners with practical, job-ready skills in ' || title || ' through guided lessons, applied practice and assessment.'
where btrim(coalesce(course_objectives, '')) = '';

update public.programs
set learning_outcomes = 'On completion, learners can explain the core concepts of ' || title || ', complete practical tasks to the required standard, and apply the skills in professional and community settings.'
where btrim(coalesce(learning_outcomes, '')) = '';

update public.programs
set tuition_note = 'Tuition is sponsored by AFRICA OF HOPE. Students pay only the registration package shown for their programme.'
where btrim(coalesce(tuition_note, '')) = '';

update public.programs
set payment_arrangements = 'Reserve your seat with 50% of the registration package and pay the balance before classes begin. Every payment is receipted in the student portal.'
where btrim(coalesce(payment_arrangements, '')) = '';

update public.programs
set assessment_requirements = case
  when coalesce(duration_days, 0) between 3 and 7
    then 'Attend the scheduled training days, complete the practical tasks and pass the final assessment.'
  else 'Complete all weekly modules, assignments, self-assessments and the final assessment. Attendance is required where applicable.'
end
where btrim(coalesce(assessment_requirements, '')) = '';

update public.programs
set award_type = case
  when lower(coalesce(certification, '')) like 'diploma%' then 'Diploma'
  when lower(coalesce(certification, '')) = 'certificate of completion' then 'Certificate of Completion'
  when lower(coalesce(certification, '')) = 'certificate of achievement' then 'Certificate of Achievement'
  else 'Certificate'
end
where btrim(coalesce(award_type, '')) = '';

-- 2. Study plans: keep cohort choice and the central programme award ------------
alter table public.study_plans add column if not exists cohort_id uuid references public.cohorts(id) on delete set null;
alter table public.study_plans add column if not exists programme_category text;
alter table public.study_plans add column if not exists award_title text;

-- 3. Cohorts: intake details, schedule, deadline and overlapping intakes --------
alter table public.cohorts add column if not exists intake_name text;
alter table public.cohorts add column if not exists intake_number text;
alter table public.cohorts add column if not exists session_schedule text;
alter table public.cohorts add column if not exists registration_deadline date;
alter table public.cohorts drop constraint if exists cohorts_session_schedule_check;
alter table public.cohorts add constraint cohorts_session_schedule_check
  check (session_schedule is null or session_schedule in ('morning', 'afternoon', 'evening', 'full_day', 'flexible'));
-- Overlapping cohorts (for example January, February and March intakes) are allowed.
drop index if exists public.cohorts_mode_unique;
create index if not exists cohorts_program_start_idx on public.cohorts (program_id, start_date);

-- 4. Central academic calendar ---------------------------------------------------
create table if not exists public.academic_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'event' check (kind in ('intake', 'term', 'cohort', 'deadline', 'exam', 'holiday', 'event', 'opening', 'intake')),
  start_date date not null,
  end_date date not null,
  note text not null default '',
  audience text not null default 'public' check (audience in ('public', 'students', 'staff', 'all')),
  published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
alter table public.academic_calendar_events drop constraint if exists academic_calendar_events_kind_check;
alter table public.academic_calendar_events add constraint academic_calendar_events_kind_check
  check (kind in ('intake', 'term', 'cohort', 'deadline', 'exam', 'holiday', 'event', 'opening'));

create index if not exists academic_calendar_events_start_idx on public.academic_calendar_events (start_date, sort_order);
alter table public.academic_calendar_events enable row level security;

drop policy if exists academic_calendar_events_public_read on public.academic_calendar_events;
create policy academic_calendar_events_public_read on public.academic_calendar_events
  for select to anon, authenticated using (published = true);
drop policy if exists academic_calendar_events_admin_read on public.academic_calendar_events;
create policy academic_calendar_events_admin_read on public.academic_calendar_events
  for select to authenticated using (
    public.has_permission('programs.manage') or public.has_permission('cohorts.manage')
    or public.has_permission('academic_plans.manage') or public.has_permission('settings.manage')
  );
drop policy if exists academic_calendar_events_admin_write on public.academic_calendar_events;
create policy academic_calendar_events_admin_write on public.academic_calendar_events
  for all to authenticated using (
    public.has_permission('programs.manage') or public.has_permission('cohorts.manage')
    or public.has_permission('academic_plans.manage') or public.has_permission('settings.manage')
  ) with check (
    public.has_permission('programs.manage') or public.has_permission('cohorts.manage')
    or public.has_permission('academic_plans.manage') or public.has_permission('settings.manage')
  );

grant select on public.academic_calendar_events to anon, authenticated;
grant insert, update, delete on public.academic_calendar_events to authenticated;

insert into public.academic_calendar_events (title, kind, start_date, end_date, note, audience, published, sort_order)
select v.title, v.kind, v.start_date, v.end_date, v.note, 'public', true, v.sort_order
from (values
  ('Official school opening — Cohort-3', 'opening', date '2027-01-15', date '2027-01-15',
   'Cohort-based and blended learning open for every course. Self-paced learning starts after training-plan approval.', 10),
  ('Second semester', 'term', date '2027-01-18', date '2027-05-14',
   'Second semester teaching period for scheduled cohort programmes.', 20),
  ('Mid-year intake', 'intake', date '2027-06-07', date '2027-06-07',
   'Mid-year intake opens for cohort-based programmes. Self-paced students follow their approved individual plan.', 30)
) as v(title, kind, start_date, end_date, note, sort_order)
where not exists (select 1 from public.academic_calendar_events);

-- 5. Realtime for the public calendar -------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'academic_calendar_events'
  ) then
    alter publication supabase_realtime add table public.academic_calendar_events;
  end if;
end $$;
