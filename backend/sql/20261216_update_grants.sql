-- RLS policies allowed signed-in users to update notifications and
-- transparency reports, but the authenticated role lacked UPDATE privilege.
-- Marking notifications as read and editing reports failed with
-- "permission denied".
grant update on table public.notifications to authenticated;
grant update on table public.transparency_reports to authenticated;
