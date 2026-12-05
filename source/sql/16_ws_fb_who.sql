-- =====================================================================
-- 16 · Workshop feedback: who has sent it (answers stay anonymous) — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
--   dme_fb_track     public: does this workshop have registrations with a mobile number? (then the feedback
--                    form asks for the number the participant registered with)
--   dme_submit_fb2   public: the feedback, plus that mobile number. The matching registration gets a tick
--                    (fbDone, no time); the answers are saved without the number or the name, with the date only,
--                    so they cannot be matched to a person afterwards. One response per registered number.
--                    A number not on the list is refused unless the participant sends anyway (p_force).
--   dme_submit_fb    unchanged (older screens still use it).
-- =====================================================================
create or replace function public.dme_fb_norm(p text) returns text
language sql immutable as $$
  select case when d ~ '^03\d{9}$' then d
              when d ~ '^923\d{9}$' then '0' || substr(d, 3)
              when d ~ '^00923\d{9}$' then '0' || substr(d, 5)
              when d ~ '^3\d{9}$' then '0' || d
              else '' end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x $$;

create or replace function public.dme_fb_track(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dme_records w, jsonb_array_elements(case when jsonb_typeof(w.data -> 'regs') = 'array' then w.data -> 'regs' else '[]'::jsonb end) r
                 where w.coll = 'workshops' and w.id = p_id and not w.deleted
                   and coalesce(r ->> 'status', '') <> 'Cancelled' and dme_fb_norm(r #>> '{a,mobile}') <> '') $$;
revoke all on function public.dme_fb_track(text) from public;
grant execute on function public.dme_fb_track(text) to anon, authenticated;

create or replace function public.dme_submit_fb2(p_id text, p_answers jsonb, p_mobile text, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; m text := dme_fb_norm(p_mobile); i int;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'fbOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  if m = '' and not coalesce(p_force, false) then return jsonb_build_object('error', 'bad_mobile'); end if;
  if m <> '' and jsonb_typeof(w -> 'regs') = 'array' then
    select (o - 1)::int into i from jsonb_array_elements(w -> 'regs') with ordinality r(x, o)
      where coalesce(x ->> 'status', '') <> 'Cancelled' and dme_fb_norm(x #>> '{a,mobile}') = m order by o limit 1;
  end if;
  if i is not null and coalesce((w #>> array['regs', i::text, 'fbDone'])::boolean, false) then return jsonb_build_object('error', 'already'); end if;
  if i is null and not coalesce(p_force, false) then return jsonb_build_object('error', 'not_listed'); end if;
  if i is not null then w := jsonb_set(w, array['regs', i::text, 'fbDone'], 'true'::jsonb); end if;
  w := jsonb_set(w, '{fbResp}', coalesce(w -> 'fbResp', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'at', to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD'), 'a', p_answers)));
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  return jsonb_build_object('ok', true, 'listed', i is not null);
end $$;
revoke all on function public.dme_submit_fb2(text, jsonb, text, boolean) from public;
grant execute on function public.dme_submit_fb2(text, jsonb, text, boolean) to anon, authenticated;
