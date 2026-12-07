-- =====================================================================
-- 18 · Supervisors' feedback on their PGTs, and the weekly attendance
--      review by each department's focal person — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Supervisors' feedback (rounds in the collection 'sfb'; link ?sfb=<round>):
--   dme_sf_round   public: the round's title, questions and whether it is open
--   dme_sf_list    public: supervisors with PGTs now (names only), to pick from
--   dme_sf_who     public: checks the supervisor's mobile number or CNIC on record;
--                  gives their current PGTs and which ones they have already done
--   dme_submit_sf  public: saves the feedback on one PGT (sent again, it replaces it)
-- Weekly attendance review (records in the collection 'biorev'; link ?brev=<id>.<key>):
--   dme_brev_get     public with the link's key: the week's attendance of the department
--   dme_brev_submit  public with the link's key: the focal person's clarifications
-- Needs dme_mob (04_status_form.sql, already run).
-- =====================================================================
create or replace function public.dme_sf_isopen(r jsonb) returns boolean
language sql stable as $$
  select coalesce((r ->> 'open')::boolean, false)
     and coalesce(r ->> 'from', '') <= to_char((now() at time zone 'Asia/Karachi')::date, 'YYYY-MM-DD')
     and (coalesce(r ->> 'to', '') = '' or r ->> 'to' >= to_char((now() at time zone 'Asia/Karachi')::date, 'YYYY-MM-DD')) $$;

-- PGTs in training now (verified; last status Active, Frozen or Maternity Leave)
create or replace function public.dme_sf_pgt_ok(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dme_records p where p.coll = 'pgts' and p.id = p_id and not p.deleted and p.data ->> 'reg' = 'Verified'
     and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                   order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')) $$;

-- a supervisor's current PGTs
create or replace function public.dme_sf_pgts(p_fid text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'n', p.data ->> 'name', 's', p.data ->> 'spec', 'g', p.data ->> 'program', 'c', p.data ->> 'code')
                            order by p.data ->> 'name'), '[]'::jsonb)
    from dme_records s join dme_records p on p.coll = 'pgts' and p.id = s.data ->> 'pid'
   where s.coll = 'sups' and not s.deleted and s.data ->> 'fid' = p_fid and coalesce(s.data ->> 'to', '') = '' and dme_sf_pgt_ok(p.id) $$;

create or replace function public.dme_sf_round(p_round text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  select data into r from dme_records where coll = 'sfb' and id = p_round and not deleted;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'title', r -> 'title', 'msg', r -> 'msg', 'q', coalesce(r -> 'q', '[]'::jsonb),
    'to', r -> 'to', 'open', dme_sf_isopen(r));
end $$;

create or replace function public.dme_sf_list(p_round text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from dme_records where coll = 'sfb' and id = p_round and not deleted and dme_sf_isopen(data)) then
    return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'n', trim(coalesce(f.data ->> 'title', '') || ' ' || coalesce(f.data ->> 'name', '')),
      's', f.data ->> 'spec') order by f.data ->> 'name')
    from dme_records f where f.coll = 'faculty' and not f.deleted and jsonb_array_length(dme_sf_pgts(f.id)) > 0), '[]'::jsonb));
end $$;

create or replace function public.dme_sf_find(p_fid text, p_key text) returns text
language sql stable security definer set search_path = public as $$
  select id from dme_records
   where coll = 'faculty' and not deleted and id = p_fid and length(regexp_replace(coalesce(p_key, ''), '\D', '', 'g')) >= 10
     and (dme_mob(p_key) in (dme_mob(data ->> 'mobile'), dme_mob(data ->> 'mobile2'))
          or (length(regexp_replace(p_key, '\D', '', 'g')) = 13
              and regexp_replace(p_key, '\D', '', 'g') = regexp_replace(coalesce(data ->> 'cnic', ''), '\D', '', 'g')))
   limit 1 $$;

create or replace function public.dme_sf_who(p_round text, p_fid text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; fid text; f jsonb;
begin
  select data into r from dme_records where coll = 'sfb' and id = p_round and not deleted;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  if not dme_sf_isopen(r) then return jsonb_build_object('error', 'closed'); end if;
  fid := dme_sf_find(p_fid, p_key);
  if fid is null then return jsonb_build_object('error', 'not_found'); end if;
  select data into f from dme_records where coll = 'faculty' and id = fid;
  return jsonb_build_object('ok', true, 'name', trim(coalesce(f ->> 'title', '') || ' ' || coalesce(f ->> 'name', '')), 'pgts', dme_sf_pgts(fid),
    'done', coalesce((select jsonb_agg(x -> 'pid') from jsonb_array_elements(case when jsonb_typeof(r -> 'resp') = 'array' then r -> 'resp' else '[]'::jsonb end) x
                      where x ->> 'fid' = fid), '[]'::jsonb));
end $$;

create or replace function public.dme_submit_sf(p_round text, p_fid text, p_key text, p_pid text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; fid text; f jsonb; p jsonb; a jsonb; resp jsonb;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from dme_records where coll = 'sfb' and id = p_round and not deleted for update;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  if not dme_sf_isopen(r) then return jsonb_build_object('error', 'closed'); end if;
  fid := dme_sf_find(p_fid, p_key);
  if fid is null then return jsonb_build_object('error', 'not_found'); end if;
  if not exists (select 1 from jsonb_array_elements(dme_sf_pgts(fid)) x where x ->> 'id' = p_pid) then return jsonb_build_object('error', 'not_yours'); end if;
  select data into f from dme_records where coll = 'faculty' and id = fid;
  select data into p from dme_records where coll = 'pgts' and id = p_pid;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into a from jsonb_each(p_answers) e
   where e.key in (select q ->> 'k' from jsonb_array_elements(case when jsonb_typeof(r -> 'q') = 'array' then r -> 'q' else '[]'::jsonb end) q);
  select coalesce(jsonb_agg(x), '[]'::jsonb) into resp from jsonb_array_elements(case when jsonb_typeof(r -> 'resp') = 'array' then r -> 'resp' else '[]'::jsonb end) x
   where not (x ->> 'fid' = fid and x ->> 'pid' = p_pid);
  resp := resp || jsonb_build_array(jsonb_build_object('id', fid || '-' || p_pid, 'fid', fid, 'pid', p_pid,
    'sup', trim(coalesce(f ->> 'title', '') || ' ' || coalesce(f ->> 'name', '')), 'pgt', p ->> 'name', 'spec', p ->> 'spec',
    'at', to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD"T"HH24:MI:SS'), 'a', a));
  update dme_records set data = r || jsonb_build_object('resp', resp) where coll = 'sfb' and id = p_round;
  return jsonb_build_object('ok', true);
end $$;

-- weekly attendance review: the link carries the record id and its key
create or replace function public.dme_brev_get(p_id text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  select data into r from dme_records where coll = 'biorev' and id = p_id and not deleted;
  if r is null or coalesce(r ->> 'key', '') = '' or r ->> 'key' <> coalesce(p_key, '') then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'r', r - 'key' - 'log');
end $$;

create or replace function public.dme_brev_submit(p_id text, p_key text, p_by text, p_ans jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if p_ans is null or jsonb_typeof(p_ans) <> 'object' or length(p_ans::text) > 60000 then return jsonb_build_object('error', 'invalid'); end if;
  if length(trim(coalesce(p_by, ''))) < 3 or length(p_by) > 120 then return jsonb_build_object('error', 'name'); end if;
  select data into r from dme_records where coll = 'biorev' and id = p_id and not deleted for update;
  if r is null or coalesce(r ->> 'key', '') = '' or r ->> 'key' <> coalesce(p_key, '') then return jsonb_build_object('error', 'not_found'); end if;
  if coalesce((r ->> 'closed')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  update dme_records set data = r || jsonb_build_object('ans', p_ans, 'ansBy', trim(p_by),
      'ansAt', to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD"T"HH24:MI:SS'))
   where coll = 'biorev' and id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.dme_sf_isopen(jsonb) from public;
revoke all on function public.dme_sf_pgt_ok(text) from public, anon, authenticated;
revoke all on function public.dme_sf_pgts(text) from public, anon, authenticated;
revoke all on function public.dme_sf_find(text, text) from public, anon, authenticated;
revoke all on function public.dme_sf_round(text) from public;
revoke all on function public.dme_sf_list(text) from public;
revoke all on function public.dme_sf_who(text, text, text) from public;
revoke all on function public.dme_submit_sf(text, text, text, text, jsonb) from public;
revoke all on function public.dme_brev_get(text, text) from public;
revoke all on function public.dme_brev_submit(text, text, text, jsonb) from public;
grant execute on function public.dme_sf_round(text), public.dme_sf_list(text), public.dme_sf_who(text, text, text),
  public.dme_submit_sf(text, text, text, text, jsonb), public.dme_brev_get(text, text), public.dme_brev_submit(text, text, text, jsonb)
  to anon, authenticated;
