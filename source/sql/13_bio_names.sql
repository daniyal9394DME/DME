-- =====================================================================
-- 13 · Fingerprint machine: names from the app, and starting over — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first.
--   dme_bio_roster   for the bridge (with its key): each PGT's machine number and the name to show on the
--                    machine ("Ahmed Raza GC": name + specialty tag, up to 24 letters). The bridge adds missing
--                    numbers to the machine and corrects names; it never deletes anyone or touches fingerprints.
--   dme_bio_reset    Admins: start over. Deletes the punches received so far and ignores punches older than
--                    now that are still stored on the machine (dme_bio_conf 'cut').
--   dme_bio_add      as before, but skips punches from before the last start-over.
--   dme_bio_status   as before, plus the start-over time.
-- =====================================================================
create table if not exists public.dme_bio_conf (
  k text primary key,
  v text
);
alter table public.dme_bio_conf enable row level security;

-- the short specialty tag when none is set in the app: initials of two or more words, else the first 4 letters
create or replace function public.dme_bio_tag(p_spec text) returns text
language sql immutable as $$
  select case when array_length(regexp_split_to_array(trim(coalesce(p_spec, '')), '\s+'), 1) > 1
              then upper(array_to_string(array(select left(w, 1) from unnest(regexp_split_to_array(trim(p_spec), '\s+')) w where w ~ '^[A-Za-z]'), ''))
              else upper(left(regexp_replace(coalesce(p_spec, ''), '[^A-Za-z]', '', 'g'), 4)) end $$;

create or replace function public.dme_bio_add(p_sn text, p_rows jsonb, p_src text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; cut timestamp;
begin
  select v::timestamp into cut from dme_bio_conf where k = 'cut' and v ~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$';
  insert into dme_bio_punch (sn, uid, ts, st, vf, src)
  select left(coalesce(p_sn, ''), 40), trim(r ->> 'u'), (r ->> 't')::timestamp,
         case when coalesce(r ->> 's', '') ~ '^\d{1,3}$' then (r ->> 's')::int end,
         case when coalesce(r ->> 'v', '') ~ '^\d{1,3}$' then (r ->> 'v')::int end, p_src
  from jsonb_array_elements(p_rows) r
  where jsonb_typeof(r) = 'object'
    and coalesce(trim(r ->> 'u'), '') ~ '^[0-9A-Za-z]{1,24}$'
    and coalesce(r ->> 't', '') ~ '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$'
    and (r ->> 't')::timestamp between greatest(timestamp '2020-01-01', coalesce(cut, timestamp '2020-01-01')) and (now() at time zone 'Asia/Karachi') + interval '2 days'
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.dme_bio_add(text, jsonb, text) from public, anon, authenticated;

-- the bridge: who should be on the machine, with the name to show
create or replace function public.dme_bio_roster(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tags jsonb;
begin
  if not exists (select 1 from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked) then
    return jsonb_build_object('error', 'bad_key'); end if;
  select coalesce(data -> 'bio' -> 'tags', '{}'::jsonb) into tags from dme_records where coll = 'meta' and id = 'settings' and not deleted;
  tags := coalesce(tags, '{}'::jsonb);
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('u', x.u, 'n', x.n) order by x.u::bigint) from (
    select trim(p.data ->> 'bioNo') as u,
           trim(case when t.tag = '' then left(nm, 24) else left(nm, greatest(1, 23 - length(t.tag))) || ' ' || t.tag end) as n
    from dme_records p
    cross join lateral (select trim(regexp_replace(regexp_replace(regexp_replace(coalesce(p.data ->> 'name', ''), '^(dr\.?\s*)+', '', 'i'), '[^ -~]', '', 'g'), '\s+', ' ', 'g')) as nm) a
    cross join lateral (select upper(left(regexp_replace(coalesce(tags ->> (p.data ->> 'spec'), dme_bio_tag(p.data ->> 'spec')), '[^A-Za-z0-9]', '', 'g'), 6)) as tag) t
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified'
      and coalesce(p.data ->> 'bioNo', '') ~ '^\d{1,9}$'
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')) x), '[]'::jsonb));
end $$;
revoke all on function public.dme_bio_roster(text) from public;
grant execute on function public.dme_bio_roster(text) to anon, authenticated;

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

create or replace function public.dme_bio_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'keys', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'created', created, 'by', created_by, 'seen', last_seen, 'sn', last_sn, 'info', last_info, 'added', last_added, 'off', revoked) order by id) from dme_bio_key), '[]'::jsonb),
    'total', (select count(*) from dme_bio_punch),
    'last', (select to_char(max(ts), 'YYYY-MM-DD HH24:MI:SS') from dme_bio_punch),
    'today', (select count(*) from dme_bio_punch where ts >= (now() at time zone 'Asia/Karachi')::date),
    'cut', (select v from dme_bio_conf where k = 'cut'));
end $$;
revoke all on function public.dme_bio_status() from public;
grant execute on function public.dme_bio_status() to authenticated;
