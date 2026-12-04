-- =====================================================================
-- 14 · Fingerprint machine: staff and others, and who has punched — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql and 13_bio_names.sql first.
--   dme_bio_roster   as before, plus people who are not PGTs (DME&T staff and others) on the numbers kept
--                    free for them (Settings → Biometric attendance → Staff and others), "Name TAG".
--   dme_bio_seen     staff: each machine number's first and last punch (since the last start-over),
--                    to list PGTs who have a number but have not enrolled yet.
-- =====================================================================
create or replace function public.dme_bio_roster(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tags jsonb; ppl jsonb;
begin
  if not exists (select 1 from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked) then
    return jsonb_build_object('error', 'bad_key'); end if;
  select coalesce(data -> 'bio' -> 'tags', '{}'::jsonb), coalesce(data -> 'bio' -> 'people', '[]'::jsonb) into tags, ppl
    from dme_records where coll = 'meta' and id = 'settings' and not deleted;
  tags := coalesce(tags, '{}'::jsonb);
  ppl := case when jsonb_typeof(ppl) = 'array' then ppl else '[]'::jsonb end;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('u', y.u, 'n', y.n) order by y.u::bigint) from (
    -- PGTs: name + specialty tag
    select trim(p.data ->> 'bioNo') as u,
           trim(case when t.tag = '' then left(nm, 24) else left(nm, greatest(1, 23 - length(t.tag))) || ' ' || t.tag end) as n
    from dme_records p
    cross join lateral (select trim(regexp_replace(regexp_replace(regexp_replace(coalesce(p.data ->> 'name', ''), '^(dr\.?\s*)+', '', 'i'), '[^ -~]', '', 'g'), '\s+', ' ', 'g')) as nm) a
    cross join lateral (select upper(left(regexp_replace(coalesce(tags ->> (p.data ->> 'spec'), dme_bio_tag(p.data ->> 'spec')), '[^A-Za-z0-9]', '', 'g'), 6)) as tag) t
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified'
      and coalesce(p.data ->> 'bioNo', '') ~ '^\d{1,9}$'
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')
    union all
    -- staff and others: name + their own tag
    select trim(e ->> 'no') as u,
           trim(case when t2.tag = '' then left(nm2, 24) else left(nm2, greatest(1, 23 - length(t2.tag))) || ' ' || t2.tag end) as n
    from jsonb_array_elements(ppl) e
    cross join lateral (select trim(regexp_replace(regexp_replace(coalesce(e ->> 'name', ''), '[^ -~]', '', 'g'), '\s+', ' ', 'g')) as nm2) a2
    cross join lateral (select upper(left(regexp_replace(coalesce(e ->> 'tag', ''), '[^A-Za-z0-9]', '', 'g'), 6)) as tag) t2
    where jsonb_typeof(e) = 'object' and coalesce(e ->> 'no', '') ~ '^\d{1,9}$' and nm2 <> '' and not coalesce((e ->> 'off')::boolean, false)) y), '[]'::jsonb));
end $$;
revoke all on function public.dme_bio_roster(text) from public;
grant execute on function public.dme_bio_roster(text) to anon, authenticated;

create or replace function public.dme_bio_seen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('u', g.uid, 'first', g.f, 'last', g.l, 'n', g.n))
    from (select uid, to_char(min(ts), 'YYYY-MM-DD') as f, to_char(max(ts), 'YYYY-MM-DD') as l, count(*) as n from dme_bio_punch group by uid) g), '[]'::jsonb));
end $$;
revoke all on function public.dme_bio_seen() from public;
grant execute on function public.dme_bio_seen() to authenticated;
