-- Keep one system_settings row.
--
-- The live table holds three rows: the published row (with the full
-- website_settings document) and two older rows from 2026-10-18 with an empty
-- website_settings object. The app now reads and writes the newest row, but the
-- extra rows still make a plain `select ... limit 1` non-deterministic and let a
-- save land on a stale row. This migration keeps the row that carries the
-- published website settings and deletes the rest.
--
-- Safe to run more than once.

begin;

with ranked as (
  select
    id,
    row_number() over (
      order by
        case
          when jsonb_typeof(website_settings) = 'object'
            and website_settings <> '{}'::jsonb
          then 0
          else 1
        end,
        updated_at desc nulls last,
        created_at desc nulls last
    ) as position
  from public.system_settings
)
delete from public.system_settings s
using ranked r
where s.id = r.id
  and r.position > 1;

-- Block a second row from being inserted again.
create or replace function public.system_settings_single_row()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (select 1 from public.system_settings where id <> new.id) then
    raise exception 'system_settings holds a single row; update the existing row instead';
  end if;
  return new;
end;
$$;

drop trigger if exists system_settings_single_row on public.system_settings;
create trigger system_settings_single_row
  before insert on public.system_settings
  for each row execute function public.system_settings_single_row();

commit;
