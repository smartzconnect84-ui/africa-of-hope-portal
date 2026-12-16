-- RLS policies on public.certificates allow managers to write, but the
-- authenticated role had only SELECT table privilege. Direct deletes
-- (for example removing revoked certificates) failed with
-- "permission denied for table certificates".
-- RLS policies still require has_permission('certificates.manage').
grant select, insert, update, delete on table public.certificates to authenticated;
