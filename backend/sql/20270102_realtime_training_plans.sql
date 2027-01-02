-- AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES
-- Publish training_plans changes so signed-in views and the student plan gate
-- react when an administrator approves or cancels a plan. Without this table
-- in supabase_realtime, the whole portal-live channel and student-plan-gate
-- channel reject their subscriptions.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'training_plans'
  ) then
    alter publication supabase_realtime add table public.training_plans;
  end if;
end $$;
