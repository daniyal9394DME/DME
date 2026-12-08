-- =====================================================================
-- 20 · Fingerprint machine: requests from the app to the office computer — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first.
-- The app cannot reach the machine; the office computer's bridge (1.4) asks here every 15 seconds
-- for requests (this does not touch the machine), carries them out and reports back.
--   dme_bio_cmd         table: one row per request {kind, arg, by, status wait/run/done/fail, result}
--   dme_bio_cmd_add     staff (not viewers): "check" (read punches and names now) and "info";
--                       Admins also: "remove" {no}, "admin" {no, on}, "restart", "time", "clear", "enrol" {no, finger}
--   dme_bio_cmd_list    staff: the latest requests, and when each office computer last asked
--   dme_bio_cmd_cancel  staff: cancel a request not yet picked up
--   dme_bio_cmd_next    the bridge (with its key): the waiting requests (older than an hour are dropped)
--   dme_bio_cmd_done    the bridge (with its key): the result
--   dme_bio_user_keep   the bridge (with its key): forgets numbers no longer on the machine
-- =====================================================================
create table if not exists public.dme_bio_cmd (
  id        bigserial primary key,
  kind      text not null,
  arg       jsonb not null default '{}'::jsonb,
  by_email  text,
  at        timestamptz not null default now(),
  status    text not null default 'wait',
  key_id    bigint,
  picked    timestamptz,
  done_at   timestamptz,
  result    jsonb);
create index if not exists dme_bio_cmd_status on public.dme_bio_cmd (status, at);
alter table public.dme_bio_cmd enable row level security;
revoke all on table public.dme_bio_cmd from anon, authenticated;
alter table public.dme_bio_key add column if not exists last_ask timestamptz;
alter table public.dme_bio_key add column if not exists last_ver text;

create or replace function public.dme_bio_cmd_add(p_kind text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.dme_role(); a jsonb := coalesce(p_arg, '{}'::jsonb); x bigint;
begin
  if r is null or r = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  if p_kind not in ('check', 'info', 'remove', 'admin', 'restart', 'time', 'clear', 'enrol') then
    return jsonb_build_object('error', 'bad_kind'); end if;
  if p_kind not in ('check', 'info') and r is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  if jsonb_typeof(a) <> 'object' or length(a::text) > 500 then return jsonb_build_object('error', 'bad_arg'); end if;
  if p_kind in ('remove', 'admin', 'enrol') and coalesce(a ->> 'no', '') !~ '^\d{1,9}$' then
    return jsonb_build_object('error', 'bad_no'); end if;
  -- the same request already waiting: not added twice
  select id into x from dme_bio_cmd where status = 'wait' and kind = p_kind and arg = a limit 1;
  if x is not null then return jsonb_build_object('ok', true, 'id', x, 'again', true); end if;
  if (select count(*) from dme_bio_cmd where status = 'wait') >= 20 then return jsonb_build_object('error', 'too_many'); end if;
  insert into dme_bio_cmd (kind, arg, by_email) values (p_kind, a, public.dme_email()) returning id into x;
  delete from dme_bio_cmd where at < now() - interval '90 days';
  return jsonb_build_object('ok', true, 'id', x);
end $$;

create or replace function public.dme_bio_cmd_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'arg', c.arg, 'by', c.by_email, 'at', c.at, 'status', c.status,
              'picked', c.picked, 'done', c.done_at, 'result', c.result) order by c.id desc)
              from (select * from dme_bio_cmd order by id desc limit 40) c), '[]'::jsonb),
    'info', (select jsonb_build_object('at', done_at, 'result', result) from dme_bio_cmd where kind = 'info' and status = 'done' order by id desc limit 1),
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'ask', last_ask, 'ver', last_ver)) from dme_bio_key where not revoked and last_ask is not null), '[]'::jsonb));
end $$;

create or replace function public.dme_bio_cmd_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.dme_role();
begin
  if r is null or r = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'cancelled')
    where id = p_id and status = 'wait' and (r = 'Admin' or by_email = public.dme_email());
  if not found then return jsonb_build_object('error', 'not_waiting'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_bio_cmd_next(p_key text, p_ver text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k record; l jsonb;
begin
  select id into k from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked;
  if k.id is null then return jsonb_build_object('error', 'bad_key'); end if;
  update dme_bio_key set last_ask = now(), last_ver = left(coalesce(p_ver, ''), 10) where id = k.id;
  -- a request nobody picked up within an hour is dropped (so a restart is never done hours later)
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'not picked up within an hour')
    where status = 'wait' and at < now() - interval '1 hour';
  -- a request picked up but not answered within 15 minutes failed
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'no answer from the office computer')
    where status = 'run' and picked < now() - interval '15 minutes';
  with w as (select id from dme_bio_cmd where status = 'wait' order by id limit 10 for update skip locked)
  update dme_bio_cmd c set status = 'run', picked = now(), key_id = k.id from w where c.id = w.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'arg', arg) order by id), '[]'::jsonb) into l
    from dme_bio_cmd where status = 'run' and key_id = k.id and picked > now() - interval '15 minutes';
  return jsonb_build_object('ok', true, 'list', l);
end $$;

create or replace function public.dme_bio_cmd_done(p_key text, p_id bigint, p_ok boolean, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select id into k from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked;
  if k.id is null then return jsonb_build_object('error', 'bad_key'); end if;
  update dme_bio_cmd set status = case when p_ok then 'done' else 'fail' end, done_at = now(),
    result = case when p_result is not null and length(p_result::text) < 20000 then p_result else jsonb_build_object('why', 'result too long') end
    where id = p_id and key_id = k.id and status = 'run';
  return jsonb_build_object('ok', found);
end $$;

revoke all on function public.dme_bio_cmd_add(text, jsonb) from public;
revoke all on function public.dme_bio_cmd_list() from public;
revoke all on function public.dme_bio_cmd_cancel(bigint) from public;
revoke all on function public.dme_bio_cmd_next(text, text) from public;
revoke all on function public.dme_bio_cmd_done(text, bigint, boolean, jsonb) from public;
grant execute on function public.dme_bio_cmd_add(text, jsonb) to authenticated;
grant execute on function public.dme_bio_cmd_list() to authenticated;
grant execute on function public.dme_bio_cmd_cancel(bigint) to authenticated;
grant execute on function public.dme_bio_cmd_next(text, text) to anon, authenticated;
grant execute on function public.dme_bio_cmd_done(text, bigint, boolean, jsonb) to anon, authenticated;

-- the bridge (with its key): the numbers on the machine now; numbers no longer there are forgotten
-- (so a person removed from the machine no longer shows as on it)
create or replace function public.dme_bio_user_keep(p_key text, p_sn text, p_uids jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked) then
    return jsonb_build_object('error', 'bad_key'); end if;
  if p_uids is null or jsonb_typeof(p_uids) <> 'array' or jsonb_array_length(p_uids) > 5000 then
    return jsonb_build_object('error', 'bad_list'); end if;
  delete from dme_bio_user where (sn = left(coalesce(p_sn, ''), 40) or sn = '')
    and uid not in (select trim(x) from jsonb_array_elements_text(p_uids) x);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n);
end $$;
revoke all on function public.dme_bio_user_keep(text, text, jsonb) from public;
grant execute on function public.dme_bio_user_keep(text, text, jsonb) to anon, authenticated;
