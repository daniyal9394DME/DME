-- =====================================================================
-- 22 · Fingerprint machine: which numbers have a fingerprint; settings files kept working — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql and 21_bio_key_manage.sql first.
-- Fingerprints themselves never leave the machine: the office computer (bridge 1.5) sends only how many
-- fingers each machine number has, and only when the machine's number of fingerprints has changed.
--   dme_bio_user.fp, fp_at   number of fingers on the machine for each number, and when it was read
--   dme_bio_fp               the bridge (with its key): the count for every number on the machine
--   dme_bio_fp_get           staff: the counts
-- Settings files made again (21): every file made for a computer now keeps working until one of them is used;
-- then the old one is switched off and the other unused ones are removed.
-- =====================================================================
alter table public.dme_bio_user add column if not exists fp int;
alter table public.dme_bio_user add column if not exists fp_at timestamptz;

create or replace function public.dme_bio_fp(p_key text, p_sn text, p_list jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s text := left(coalesce(p_sn, ''), 40); n int := 0;
begin
  if not exists (select 1 from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked) then
    return jsonb_build_object('error', 'bad_key'); end if;
  if p_list is null or jsonb_typeof(p_list) <> 'array' or jsonb_array_length(p_list) > 5000 then
    return jsonb_build_object('error', 'bad_list'); end if;
  insert into dme_bio_user (sn, uid, name, fp, fp_at)
  select s, trim(x ->> 'u'), null, greatest(0, least(10, coalesce((x ->> 'f')::int, 0))), now()
  from jsonb_array_elements(p_list) x
  where coalesce(trim(x ->> 'u'), '') ~ '^[0-9A-Za-z]{1,24}$'
  on conflict (sn, uid) do update set fp = excluded.fp, fp_at = now();
  get diagnostics n = row_count;
  -- numbers on this machine that were not in the list have no fingerprint
  update dme_bio_user set fp = 0, fp_at = now()
   where sn = s and uid not in (select trim(x ->> 'u') from jsonb_array_elements(p_list) x where x ->> 'u' is not null);
  return jsonb_build_object('ok', true, 'n', n);
end $$;
revoke all on function public.dme_bio_fp(text, text, jsonb) from public;
grant execute on function public.dme_bio_fp(text, text, jsonb) to anon, authenticated;

create or replace function public.dme_bio_fp_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 'sn', sn, 'f', fp, 'at', fp_at))
    from dme_bio_user where fp is not null), '[]'::jsonb),
    'at', (select max(fp_at) from dme_bio_user));
end $$;
revoke all on function public.dme_bio_fp_get() from public;
grant execute on function public.dme_bio_fp_get() to authenticated;

-- settings files made again: all keep working until one of them is used
create or replace function public.dme_bio_key_again(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o dme_bio_key; k text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); i bigint;
begin
  if public.dme_role() is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  select * into o from dme_bio_key where id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  insert into dme_bio_key (label, hash, created_by, replaces, conf)
    values (o.label, dme_bio_hash(k), public.dme_email(),
            case when o.revoked then null
                 when o.replaces is not null and o.last_seen is null and o.last_ask is null then o.replaces  -- made from a file not used yet
                 else o.id end, o.conf)
    returning id into i;
  return jsonb_build_object('ok', true, 'id', i, 'key', k, 'label', o.label, 'conf', o.conf);
end $$;

create or replace function public.dme_bio_key_swap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.replaces is not null and not new.revoked and (new.last_seen is not null or new.last_ask is not null) then
    update dme_bio_key set revoked = true where id = new.replaces and not revoked;
    delete from dme_bio_key where replaces = new.replaces and id <> new.id and last_seen is null and last_ask is null;
  end if;
  return new;
end $$;
drop trigger if exists dme_bio_key_swap on public.dme_bio_key;
create trigger dme_bio_key_swap after update of last_seen, last_ask on public.dme_bio_key
  for each row execute function public.dme_bio_key_swap();
