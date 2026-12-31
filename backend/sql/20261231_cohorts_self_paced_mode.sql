-- Allow self_paced cohorts so the cohort badges can show "Self-Paced Learning"
-- from cohorts.learning_mode. Replaces the earlier three-mode check.
do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'cohorts_learning_mode_check'
  ) then
    alter table public.cohorts drop constraint cohorts_learning_mode_check;
  end if;
  alter table public.cohorts
    add constraint cohorts_learning_mode_check
    check (learning_mode is null or learning_mode in ('online', 'blended', 'onsite', 'self_paced'));
end $$;
