-- Cover photo for every user account (all roles). Users upload their own
-- cover through the existing avatars storage bucket and save the public URL here.
alter table public.profiles add column if not exists cover_url text;
