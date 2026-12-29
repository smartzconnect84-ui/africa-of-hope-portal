-- Programme close / expiry controls for the Program Builder and blog-program posts.
alter table public.programs add column if not exists closed boolean not null default false;
alter table public.programs add column if not exists expires_at timestamptz;
comment on column public.programs.closed is 'Admin closed applications for this programme.';
comment on column public.programs.expires_at is 'Applications close automatically after this timestamp.';
