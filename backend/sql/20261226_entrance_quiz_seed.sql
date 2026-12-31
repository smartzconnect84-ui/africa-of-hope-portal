-- Move the built-in entrance aptitude questions into the production
-- quizzes / quiz_questions tables so the test is database-driven.
-- Safe to run more than once.

begin;

-- Entrance quizzes are institution-wide, so they do not need a programme or
-- cohort scope. Ordinary quizzes still require one.
alter table public.quizzes drop constraint if exists quizzes_scope;
alter table public.quizzes
  add constraint quizzes_scope
  check (program_id is not null or cohort_id is not null or is_entrance = true);

-- Public visitors and signed-in applicants can read the published entrance
-- quiz and its questions. Other quizzes keep their existing access rules.
drop policy if exists entrance_quizzes_select on public.quizzes;
create policy entrance_quizzes_select on public.quizzes
  for select to anon, authenticated
  using (is_entrance = true and status = 'published');

drop policy if exists entrance_quiz_questions_select on public.quiz_questions;
create policy entrance_quiz_questions_select on public.quiz_questions
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.is_entrance = true
        and q.status = 'published'
    )
  );

-- Applicants who are not signed in can still have their entrance result saved.
-- They cannot attach an applicant profile id.
drop policy if exists entrance_results_insert_public on public.entrance_test_results;
create policy entrance_results_insert_public on public.entrance_test_results
  for insert to anon
  with check (
    applicant_id is null
    and length(name) between 1 and 200
    and percent >= 0 and percent <= 100
  );

grant select on public.quizzes to anon, authenticated;
grant select on public.quiz_questions to anon, authenticated;
grant insert on public.entrance_test_results to anon;

create extension if not exists pgcrypto;

do $$
declare
  quiz_uuid uuid := 'a0a00000-0000-4000-8000-000000000001';
  admin_uuid uuid := 'b618ede0-e065-4c75-a0f1-fcb3990ca561';
  quiz_title text := 'Africa of Hope Entrance Aptitude Test';
begin
  insert into public.quizzes (
    id, title, description, created_by, status, time_limit_minutes,
    max_attempts, pass_mark, shuffle_questions, shuffle_options,
    show_answers, is_entrance, question_count, total_points
  )
  select
    quiz_uuid,
    quiz_title,
    'Standard entrance aptitude test for new applicants: English, numeracy, customer care, digital skills, bookkeeping and professionalism.',
    admin_uuid,
    'published',
    15,
    3,
    50,
    false,
    false,
    'after_submit',
    true,
    12,
    12
  where not exists (
    select 1 from public.quizzes where is_entrance = true and title = quiz_title
  );

  if not exists (select 1 from public.quiz_questions where quiz_id = quiz_uuid) then
    insert into public.quiz_questions (quiz_id, position, type, prompt, options, correct, points, explanation)
    select quiz_uuid, v.position, 'single', v.prompt, v.options::jsonb, v.correct::jsonb, 1, ''
    from (values
      (1, 'Choose the correctly spelt word.', '[{"id":"a","text":"Recieve"},{"id":"b","text":"Receive"},{"id":"c","text":"Receeve"},{"id":"d","text":"Receave"}]', '["b"]'),
      (2, 'What is 15% of 40,000?', '[{"id":"a","text":"4,000"},{"id":"b","text":"5,000"},{"id":"c","text":"6,000"},{"id":"d","text":"7,500"}]', '["c"]'),
      (3, 'A class starts at 8:30 AM and runs 2 hours 45 minutes. When does it end?', '[{"id":"a","text":"11:15 AM"},{"id":"b","text":"10:45 AM"},{"id":"c","text":"11:30 AM"},{"id":"d","text":"11:00 AM"}]', '["a"]'),
      (4, 'Which sentence is most professional for a customer?', '[{"id":"a","text":"Come back later, I am busy."},{"id":"b","text":"Good morning, how may I help you?"},{"id":"c","text":"What do you want again?"},{"id":"d","text":"Hurry up and talk."}]', '["b"]'),
      (5, 'Find the next number: 3, 6, 12, 24, …', '[{"id":"a","text":"36"},{"id":"b","text":"30"},{"id":"c","text":"48"},{"id":"d","text":"44"}]', '["c"]'),
      (6, 'You sell goods for L$12,000 that cost L$9,000. What is the profit?', '[{"id":"a","text":"L$2,000"},{"id":"b","text":"L$3,000"},{"id":"c","text":"L$9,000"},{"id":"d","text":"L$21,000"}]', '["b"]'),
      (7, 'A patient refuses medicine. What do you do first?', '[{"id":"a","text":"Force them to take it"},{"id":"b","text":"Walk away and ignore them"},{"id":"c","text":"Listen calmly and call the nurse in charge"},{"id":"d","text":"Give double dose later"}]', '["c"]'),
      (8, 'A computer freezes before you save. What do you try first?', '[{"id":"a","text":"Unplug everything at once"},{"id":"b","text":"Wait, then try Ctrl+S and restart calmly"},{"id":"c","text":"Hit the screen"},{"id":"d","text":"Delete all files"}]', '["b"]'),
      (9, 'Which is a correct record for a small business?', '[{"id":"a","text":"Money in and money out, written daily"},{"id":"b","text":"Only big sales, from memory"},{"id":"c","text":"No records needed"},{"id":"d","text":"Records once a year"}]', '["a"]'),
      (10, 'Training is 2 days a week, 2 hours per session. Which shows commitment?', '[{"id":"a","text":"Attend only when free"},{"id":"b","text":"Attend both weekly sessions on time and arrive early"},{"id":"c","text":"Send a friend in your place"},{"id":"d","text":"Skip practicals"}]', '["b"]'),
      (11, 'Read: “Fees may be paid in instalments.” What does it mean?', '[{"id":"a","text":"Pay everything only at graduation"},{"id":"b","text":"Pay in parts over time"},{"id":"c","text":"No fees at all"},{"id":"d","text":"Fees double every month"}]', '["b"]'),
      (12, 'You disagree with a classmate during group work. Best response?', '[{"id":"a","text":"Shout until they agree"},{"id":"b","text":"Listen, explain your view calmly, agree on a plan"},{"id":"c","text":"Leave the group silently"},{"id":"d","text":"Report them before talking"}]', '["b"]')
    ) as v(position, prompt, options, correct);
  end if;

  update public.quizzes
  set question_count = (select count(*) from public.quiz_questions where quiz_id = quiz_uuid),
      total_points = coalesce((select sum(points) from public.quiz_questions where quiz_id = quiz_uuid), 0)
  where id = quiz_uuid;
end $$;

commit;
