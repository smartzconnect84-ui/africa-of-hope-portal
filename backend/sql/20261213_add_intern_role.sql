-- 2026-12-13 — Add the Intern staff position.
-- Read-only starting point: directory, training materials, chat and AOH AI.
-- No finance, staff-account, website, publishing or settings permissions.

insert into public.roles (name, label, description, sort, is_system)
values (
  'Intern',
  'Intern',
  'Supervised intern: reads the directory, helps with training materials, uses portal chat and AOH AI. No finance, staff, website or settings access.',
  115,
  true
)
on conflict (name) do nothing;

insert into public.role_permissions (role, permission)
select 'Intern', permission
from unnest(array[
  'assistant.admin_help',
  'assistant.use',
  'chat.use',
  'library.manage',
  'materials.manage',
  'people.view'
]) as permission
on conflict (role, permission) do nothing;
