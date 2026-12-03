-- =====================================================================
-- 12 · Biometric attendance (ZKTeco machine) — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
--   The machine is read on the office network by the small "bridge" program
--   (dme-bridge.py) on an always-on office computer. It sends new punches here
--   with a bridge key made in the app (Settings → Biometric attendance).
--   Only a hash of each key is kept; a key can be switched off at any time.
--   Fingerprints never leave the machine: only machine number + time.
--   dme_bio_punch   one row per punch (machine serial no., machine user no., time)
--   dme_bio_user    names typed on the machine, to help link numbers to PGTs
--   dme_bio_key     bridge keys (hash only), when each last sent punches
--   dme_bio_push                      for the bridge (with its key)
--   dme_bio_key_new / dme_bio_key_off for Admins
--   dme_bio_get / dme_bio_status / dme_bio_import   for signed-in DME&T staff
-- =====================================================================
create table if not exists public.dme_bio_punch (
  sn    text not null default '',
  uid   text not null,
  ts    timestamp not null,          -- the machine's own clock (Pakistan time)
  st    int,
  vf    int,
  src   text not null default 'bridge',
  added timestamptz not null default now(),
  primary key (sn, uid, ts)
);
create index if not exists dme_bio_punch_ts on public.dme_bio_punch (ts);
create table if not exists public.dme_bio_user (
  sn   text not null default '',
  uid  text not null,
  name text,
  seen timestamptz not null default now(),
  primary key (sn, uid)
);
create table if not exists public.dme_bio_key (
  id         bigserial primary key,
  label      text,
  hash       text not null unique,
  created    timestamptz not null default now(),
  created_by text,
  last_seen  timestamptz,
  last_sn    text,
  last_info  jsonb,
  last_added int,
  revoked    boolean not null default false
);
alter table public.dme_bio_punch enable row level security;
alter table public.dme_bio_user enable row level security;
alter table public.dme_bio_key enable row level security;
-- no policies: only the functions below touch these tables

create or replace function public.dme_bio_hash(p text) returns text
language sql immutable as $$ select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex') $$;

-- punches from a list [{u, t:"YYYY-MM-DD HH:MM[:SS]", s, v}] (shared by the bridge and the USB upload)
create or replace function public.dme_bio_add(p_sn text, p_rows jsonb, p_src text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into dme_bio_punch (sn, uid, ts, st, vf, src)
  select left(coalesce(p_sn, ''), 40), trim(r ->> 'u'), (r ->> 't')::timestamp,
         case when coalesce(r ->> 's', '') ~ '^\d{1,3}$' then (r ->> 's')::int end,
         case when coalesce(r ->> 'v', '') ~ '^\d{1,3}$' then (r ->> 'v')::int end, p_src
  from jsonb_array_elements(p_rows) r
  where jsonb_typeof(r) = 'object'
    and coalesce(trim(r ->> 'u'), '') ~ '^[0-9A-Za-z]{1,24}$'
    and coalesce(r ->> 't', '') ~ '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$'
    and (r ->> 't')::timestamp between timestamp '2020-01-01' and (now() at time zone 'Asia/Karachi') + interval '2 days'
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.dme_bio_add(text, jsonb, text) from public, anon, authenticated;

-- the bridge: new punches (and, now and then, the names on the machine)
create or replace function public.dme_bio_push(p_key text, p_sn text, p_rows jsonb, p_users jsonb default null, p_info jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k dme_bio_key; n int := 0;
begin
  select * into k from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked;
  if k.id is null then return jsonb_build_object('error', 'bad_key'); end if;
  if p_rows is not null and (jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000) then
    return jsonb_build_object('error', 'too_many'); end if;
  if p_rows is not null then n := dme_bio_add(p_sn, p_rows, 'bridge'); end if;
  if p_users is not null and jsonb_typeof(p_users) = 'array' and jsonb_array_length(p_users) <= 5000 then
    insert into dme_bio_user (sn, uid, name)
    select left(coalesce(p_sn, ''), 40), trim(u ->> 'u'), left(coalesce(u ->> 'n', ''), 60) from jsonb_array_elements(p_users) u
    where coalesce(trim(u ->> 'u'), '') ~ '^[0-9A-Za-z]{1,24}$'
    on conflict (sn, uid) do update set name = excluded.name, seen = now();
  end if;
  update dme_bio_key set last_seen = now(), last_sn = left(coalesce(p_sn, ''), 40), last_added = n,
    last_info = case when p_info is not null and length(p_info::text) < 2000 then p_info else last_info end where id = k.id;
  return jsonb_build_object('ok', true, 'added', n);
end $$;
revoke all on function public.dme_bio_push(text, text, jsonb, jsonb, jsonb) from public;
grant execute on function public.dme_bio_push(text, text, jsonb, jsonb, jsonb) to anon, authenticated;

-- Admins: make a bridge key (shown once), switch one off
create or replace function public.dme_bio_key_new(p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); i bigint;
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  insert into dme_bio_key (label, hash, created_by) values (left(coalesce(nullif(trim(p_label), ''), 'Office computer'), 60), dme_bio_hash(k), public.dme_email()) returning id into i;
  return jsonb_build_object('ok', true, 'id', i, 'key', k);
end $$;
create or replace function public.dme_bio_key_off(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  update dme_bio_key set revoked = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.dme_bio_key_new(text) from public;
revoke all on function public.dme_bio_key_off(bigint) from public;
grant execute on function public.dme_bio_key_new(text) to authenticated;
grant execute on function public.dme_bio_key_off(bigint) to authenticated;

-- staff: punches between two dates (machine days run 05:00 to 05:00, so one day more is sent)
create or replace function public.dme_bio_get(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  if p_to < p_from or p_to - p_from > 62 then return jsonb_build_object('error', 'range'); end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 't', to_char(ts, 'YYYY-MM-DD HH24:MI:SS'), 'sn', sn, 's', st) order by ts)
                      from dme_bio_punch where ts >= p_from and ts < p_to + 2), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 'n', name, 'sn', sn)) from dme_bio_user), '[]'::jsonb));
end $$;
-- staff: is the bridge sending?
create or replace function public.dme_bio_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'keys', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'created', created, 'by', created_by, 'seen', last_seen, 'sn', last_sn, 'info', last_info, 'added', last_added, 'off', revoked) order by id) from dme_bio_key), '[]'::jsonb),
    'total', (select count(*) from dme_bio_punch),
    'last', (select to_char(max(ts), 'YYYY-MM-DD HH24:MI:SS') from dme_bio_punch),
    'today', (select count(*) from dme_bio_punch where ts >= (now() at time zone 'Asia/Karachi')::date));
end $$;
-- staff (not viewers): punches from a file copied off the machine with a USB stick
create or replace function public.dme_bio_import(p_sn text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if public.dme_role() is null or public.dme_role() = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  n := dme_bio_add(p_sn, p_rows, 'usb');
  return jsonb_build_object('ok', true, 'added', n);
end $$;
revoke all on function public.dme_bio_get(date, date) from public;
revoke all on function public.dme_bio_status() from public;
revoke all on function public.dme_bio_import(text, jsonb) from public;
grant execute on function public.dme_bio_get(date, date) to authenticated;
grant execute on function public.dme_bio_status() to authenticated;
grant execute on function public.dme_bio_import(text, jsonb) to authenticated;
