-- Publish tables that live student views read directly, when they can show stale content.
-- Existing AppContext tables and realtime channels already cover the rest.
do $$
declare
  t text;
begin
  foreach t in array array[
    'assignment_group_members',
    'assignment_groups',
    'assignment_rubrics',
    'cohort_settings',
    'learning_memory',
    'peer_reviews',
    'portal_kv',
    'quiz_questions',
    'self_paced_resources',
    'student_learning_progress',
    'study_materials',
    'term_report_comments',
    'training_sites'
  ] loop
    if to_regclass(format('public.%I', t)) is not null
      and not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
