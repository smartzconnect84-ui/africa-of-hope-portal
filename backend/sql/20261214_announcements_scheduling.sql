-- Announcement categories and scheduling for the portal bulletin board.
-- The live table was missing `category`, so every create or edit failed with
-- "schema cache / column" and the portal showed the migration hint instead.
begin;

alter table public.announcements
  add column if not exists category text not null default 'Academic';

alter table public.announcements
  add column if not exists scheduled_at timestamp with time zone,
  add column if not exists expires_at timestamp with time zone,
  add column if not exists published_at timestamp with time zone,
  add column if not exists published_date date not null default current_date;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.announcements'::regclass
      and conname = 'announcements_category_check'
  ) then
    alter table public.announcements
      add constraint announcements_category_check
      check (category in ('Urgent', 'Academic', 'Financial'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.announcements'::regclass
      and conname = 'announcements_schedule_window_check'
  ) then
    alter table public.announcements
      add constraint announcements_schedule_window_check
      check (expires_at is null or scheduled_at is null or expires_at > scheduled_at);
  end if;
end $$;

create index if not exists announcements_visibility_idx
  on public.announcements (status, scheduled_at, expires_at);

commit;
