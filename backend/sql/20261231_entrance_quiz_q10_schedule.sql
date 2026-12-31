-- Update entrance aptitude question 10 so it matches the four learning
-- arrangements: a weekly cohort meets 2 days a week, 2 hours per session.
update public.quiz_questions
set prompt = 'Training is 2 days a week, 2 hours per session. Which shows commitment?',
    options = '[{"id":"a","text":"Attend only when free"},{"id":"b","text":"Attend both weekly sessions on time and arrive early"},{"id":"c","text":"Send a friend in your place"},{"id":"d","text":"Skip practicals"}]'::jsonb,
    correct = '["b"]'::jsonb
where position = 10
  and quiz_id in (select id from public.quizzes where is_entrance = true);
