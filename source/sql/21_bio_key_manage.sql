-- =====================================================================
-- 21 · Fingerprint machine: office computers — delete, settings file again — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first (and 20 for "last asked").
-- The app keeps only a scrambled copy of each office computer's key, so a lost settings file cannot be rebuilt.
-- "Settings file again" makes a new key for the same computer; the old key keeps working until the office computer
-- first uses the new one, then it is switched off by itself (so nothing stops in between).
--   dme_bio_key.replaces   the computer (key) a new settings file replaces
--   dme_bio_key.conf       the settings in the file, without the key {ip, port, minutes, clock}
--   dme_bio_keys           Admins: each computer's settings, what it replaces, when it last asked
--   dme_bio_key_conf       Admins: keep the settings written in a settings file
--   dme_bio_key_again      Admins: a new key for the same computer (shown once)
--   dme_bio_key_del        Admins: delete a computer that is switched off (punches it sent stay)
-- =====================================================================
alter table public.dme_bio_key add column if not exists replaces bigint;
alter table public.dme_bio_key add column if not exists conf jsonb;
alter table public.dme_bio_key add column if not exists last_ask timestamptz;
alter table public.dme_bio_key add column if not exists last_ver text;

-- when a new key is first used, the key it replaces is switched off
create or replace function public.dme_bio_key_swap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.replaces is not null and not new.revoked and (new.last_seen is not null or new.last_ask is not null) then
    update dme_bio_key set revoked = true where id = new.replaces and not revoked;
  end if;
  return new;
end $$;
drop trigger if exists dme_bio_key_swap on public.dme_bio_key;
create trigger dme_bio_key_swap after update of last_seen, last_ask on public.dme_bio_key
  for each row execute function public.dme_bio_key_swap();

create or replace function public.dme_bio_keys() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object('keys', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'replaces', replaces,
    'conf', case when public.dme_role() = 'Admin' then conf end, 'ask', last_ask, 'ver', last_ver, 'seen', last_seen, 'off', revoked,
    'created', created, 'by', created_by) order by id) from dme_bio_key), '[]'::jsonb));
end $$;

create or replace function public.dme_bio_key_conf(p_id bigint, p_conf jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  update dme_bio_key set conf = jsonb_build_object(
      'ip', left(coalesce(p_conf ->> 'ip', ''), 40),
      'port', coalesce((p_conf ->> 'port')::int, 4370),
      'minutes', coalesce((p_conf ->> 'minutes')::int, 5),
      'clock', coalesce((p_conf ->> 'clock')::boolean, true),
      'at', now(), 'by', public.dme_email())
    where id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_bio_key_again(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o dme_bio_key; k text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); i bigint;
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  select * into o from dme_bio_key where id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  -- an earlier new file for this computer that was never used is dropped (only the latest one counts)
  delete from dme_bio_key where replaces = p_id and last_seen is null and last_ask is null;
  insert into dme_bio_key (label, hash, created_by, replaces, conf)
    values (o.label, dme_bio_hash(k), public.dme_email(), case when o.revoked then null else o.id end, o.conf)
    returning id into i;
  return jsonb_build_object('ok', true, 'id', i, 'key', k, 'label', o.label, 'conf', o.conf);
end $$;

create or replace function public.dme_bio_key_del(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  if not exists (select 1 from dme_bio_key where id = p_id) then return jsonb_build_object('error', 'not_found'); end if;
  if exists (select 1 from dme_bio_key where id = p_id and not revoked) then return jsonb_build_object('error', 'switch_off_first'); end if;
  update dme_bio_key set replaces = null where replaces = p_id;
  delete from dme_bio_key where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.dme_bio_keys() from public;
revoke all on function public.dme_bio_key_conf(bigint, jsonb) from public;
revoke all on function public.dme_bio_key_again(bigint) from public;
revoke all on function public.dme_bio_key_del(bigint) from public;
grant execute on function public.dme_bio_keys() to authenticated;
grant execute on function public.dme_bio_key_conf(bigint, jsonb) to authenticated;
grant execute on function public.dme_bio_key_again(bigint) to authenticated;
grant execute on function public.dme_bio_key_del(bigint) to authenticated;
