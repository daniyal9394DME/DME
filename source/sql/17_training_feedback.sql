-- =====================================================================
-- 17 · Anonymous feedback on training — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- The DME&T office opens a round (one record in the collection 'tfb').
-- PGTs open the link (?tfb=<round>), find their name, and prove who they
-- are with the mobile number or CNIC on record (as on the training status
-- form). Then they rate their supervisor, their department, the teaching
-- programme, and their wellbeing and the DME&T office.
--   dme_tf_round   public: the round's title, questions and whether it is open
--   dme_tf_list    public: names to pick from (PGTs in training; no contact details)
--   dme_tf_who     public: checks the PGT; says whether they have already responded
--   dme_submit_tf  public: saves the answers. The PGT gets a tick in 'done' (no time).
--                  The answers are saved with the supervisor's name and the
--                  department only: no PGT name, number, code or time, and the
--                  list of answers is shuffled, so no answer can be traced to a PGT.
--                  One response per PGT per round.
-- Needs dme_sur_find and dme_mob (04_status_form.sql, already run).
-- =====================================================================
create or replace function public.dme_tf_isopen(r jsonb) returns boolean
language sql stable as $$
  select coalesce((r ->> 'open')::boolean, false)
     and coalesce(r ->> 'from', '') <= to_char((now() at time zone 'Asia/Karachi')::date, 'YYYY-MM-DD')
     and (coalesce(r ->> 'to', '') = '' or r ->> 'to' >= to_char((now() at time zone 'Asia/Karachi')::date, 'YYYY-MM-DD')) $$;

create or replace function public.dme_tf_round(p_round text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  select data into r from dme_records where coll = 'tfb' and id = p_round and not deleted;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'title', r -> 'title', 'msg', r -> 'msg', 'q', coalesce(r -> 'q', '[]'::jsonb),
    'to', r -> 'to', 'open', dme_tf_isopen(r));
end $$;

create or replace function public.dme_tf_list(p_round text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from dme_records where coll = 'tfb' and id = p_round and not deleted and dme_tf_isopen(data)) then
    return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('n', p.data ->> 'name', 's', p.data ->> 'spec', 'c', p.data ->> 'code') order by p.data ->> 'name')
    from dme_records p
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified' and coalesce(p.data ->> 'code', '') <> ''
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')), '[]'::jsonb));
end $$;

-- the PGT's current supervisor (title and name), or '' when none is on record
create or replace function public.dme_tf_sup(p_pid text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select trim(coalesce(f.data ->> 'title', '') || ' ' || coalesce(f.data ->> 'name', ''))
    from dme_records s join dme_records f on f.coll = 'faculty' and f.id = s.data ->> 'fid' and not f.deleted
    where s.coll = 'sups' and not s.deleted and s.data ->> 'pid' = p_pid and coalesce(s.data ->> 'to', '') = ''
    order by s.data ->> 'from' desc nulls last limit 1), '') $$;

create or replace function public.dme_tf_who(p_round text, p_code text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; rid text; d jsonb;
begin
  select data into r from dme_records where coll = 'tfb' and id = p_round and not deleted;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  if not dme_tf_isopen(r) then return jsonb_build_object('error', 'closed'); end if;
  rid := dme_sur_find(p_code, p_key);
  if rid is null then return jsonb_build_object('error', 'not_found'); end if;
  select data into d from dme_records where coll = 'pgts' and id = rid;
  return jsonb_build_object('ok', true, 'name', d -> 'name', 'spec', d -> 'spec', 'code', d -> 'code', 'sup', dme_tf_sup(rid),
    'done', coalesce((r #>> array['done', rid])::boolean, false));
end $$;

create or replace function public.dme_submit_tf(p_round text, p_code text, p_key text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; rid text; d jsonb; a jsonb; resp jsonb;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from dme_records where coll = 'tfb' and id = p_round and not deleted for update;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  if not dme_tf_isopen(r) then return jsonb_build_object('error', 'closed'); end if;
  rid := dme_sur_find(p_code, p_key);
  if rid is null then return jsonb_build_object('error', 'not_found'); end if;
  if coalesce((r #>> array['done', rid])::boolean, false) then return jsonb_build_object('error', 'already'); end if;
  select data into d from dme_records where coll = 'pgts' and id = rid;
  -- keep only answers to this round's questions
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into a from jsonb_each(p_answers) e
   where e.key in (select q ->> 'k' from jsonb_array_elements(case when jsonb_typeof(r -> 'q') = 'array' then r -> 'q' else '[]'::jsonb end) q);
  -- the new answer goes in with the others, and the whole list is shuffled
  select jsonb_agg(x order by random()) into resp from jsonb_array_elements(
    (case when jsonb_typeof(r -> 'resp') = 'array' then r -> 'resp' else '[]'::jsonb end)
    || jsonb_build_array(jsonb_build_object('id', 'R' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
         'sup', dme_tf_sup(rid), 'unit', coalesce(d ->> 'spec', ''), 'a', a))) x;
  r := r || jsonb_build_object('resp', resp,
         'done', (case when jsonb_typeof(r -> 'done') = 'object' then r -> 'done' else '{}'::jsonb end) || jsonb_build_object(rid, true));
  update dme_records set data = r where coll = 'tfb' and id = p_round;
  return jsonb_build_object('ok', true, 'name', d ->> 'name');
end $$;

revoke all on function public.dme_tf_isopen(jsonb) from public;
revoke all on function public.dme_tf_sup(text) from public, anon, authenticated;
revoke all on function public.dme_tf_round(text) from public;
revoke all on function public.dme_tf_list(text) from public;
revoke all on function public.dme_tf_who(text, text, text) from public;
revoke all on function public.dme_submit_tf(text, text, text, jsonb) from public;
grant execute on function public.dme_tf_round(text), public.dme_tf_list(text), public.dme_tf_who(text, text, text),
  public.dme_submit_tf(text, text, text, jsonb) to anon, authenticated;
