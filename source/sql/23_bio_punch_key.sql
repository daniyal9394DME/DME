-- =====================================================================
-- 23 · PGT attendance: the check-in / check-out key with each punch — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first.
-- The machine records which key a PGT pressed (check-in or check-out) when they use them; the office computer
-- already sends it and the database keeps it (dme_bio_punch.vf). This gives it to the app with each punch, so
-- "duty from punches" (Cardiology) can use it as an extra clue. Without this script the app works the same,
-- only without that clue.
-- =====================================================================
create or replace function public.dme_bio_get(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  if p_to < p_from or p_to - p_from > 62 then return jsonb_build_object('error', 'range'); end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 't', to_char(ts, 'YYYY-MM-DD HH24:MI:SS'), 'sn', sn, 's', st, 'v', vf) order by ts)
                      from dme_bio_punch where ts >= p_from and ts < p_to + 2), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 'n', name, 'sn', sn)) from dme_bio_user), '[]'::jsonb));
end $$;
revoke all on function public.dme_bio_get(date, date) from public;
grant execute on function public.dme_bio_get(date, date) to authenticated;
