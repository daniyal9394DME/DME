-- =====================================================================
-- 09 · Storage usage for Settings → Data and backup
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- dme_usage() tells signed-in DME&T staff how much space the app uses:
--   * db_bytes       the whole database (the free plan allows 500 MB)
--   * records_bytes  the app's records table, with its indexes
--   * files_bytes / files   uploaded documents in the dme-uploads bucket (free plan: 1 GB)
--   * by_folder      uploaded bytes per top folder (pgt, receipts, rotating, obs, accr, ...)
-- It reads sizes only; it returns no names, documents or records.
-- =====================================================================
create or replace function public.dme_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'records_bytes', pg_total_relation_size('public.dme_records'),
    'files_bytes', coalesce((select sum(coalesce((metadata ->> 'size')::bigint, 0)) from storage.objects where bucket_id = 'dme-uploads'), 0),
    'files', (select count(*) from storage.objects where bucket_id = 'dme-uploads'),
    'by_folder', coalesce((select jsonb_object_agg(f, b) from (
        select split_part(name, '/', 1) as f, sum(coalesce((metadata ->> 'size')::bigint, 0)) as b
        from storage.objects where bucket_id = 'dme-uploads' group by 1) t), '{}'::jsonb),
    'at', dme_now());
end $$;
revoke all on function public.dme_usage() from public;
grant execute on function public.dme_usage() to authenticated;
