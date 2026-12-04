-- =====================================================================
-- 15 · Fix for "Start over" (fingerprint attendance) — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Supabase refuses DELETE without a WHERE clause ("DELETE requires a WHERE clause"), which stopped
-- dme_bio_reset from 13_bio_names.sql. This replaces it with one that says WHERE true. Nothing else changes.
-- =====================================================================
-- Admins: start over (punches received so far are deleted; older punches still on the machine are ignored)
create or replace function public.dme_bio_reset() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int; cut text := to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD HH24:MI:SS');
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  delete from dme_bio_punch where true;   -- Supabase refuses a delete without WHERE
  get diagnostics n = row_count;
  delete from dme_bio_user where true;
  insert into dme_bio_conf (k, v) values ('cut', cut) on conflict (k) do update set v = excluded.v;
  return jsonb_build_object('ok', true, 'deleted', n, 'cut', cut);
end $$;
revoke all on function public.dme_bio_reset() from public;
grant execute on function public.dme_bio_reset() to authenticated;
