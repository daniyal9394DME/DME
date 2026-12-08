-- =====================================================================
-- 19 · Workshops: registrants confirm their attendance themselves, and
--      workshop posters — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Confirm attendance (link ?wsc=<workshop>.<registration>.<key>, sent on WhatsApp):
--   dme_wsc_get   public with the link's key: the workshop, the registrant's name and
--                 their answer so far
--   dme_wsc_set   public with the link's key: "yes" (will attend), "maybe" (not sure yet)
--                 or "no" (cannot attend), with an optional note; saved on the
--                 registration as rsvp {v, at, n} and in the workshop's history.
--                 The registration's status is not changed: the office decides.
-- Posters (a picture of each workshop's poster, kept apart so the app loads quickly):
--   dme_ws_poster      table: one picture per workshop (data URL, JPEG or PNG)
--   dme_ws_poster_get  public: the poster of one workshop (shown on the forms)
--   dme_ws_poster_set  staff (not viewers): put, replace or remove a poster
-- =====================================================================

create table if not exists public.dme_ws_poster (
  wid        text primary key,
  img        text not null,
  by_email   text,
  updated_at timestamptz not null default now());
alter table public.dme_ws_poster enable row level security;
revoke all on table public.dme_ws_poster from anon, authenticated;

create or replace function public.dme_ws_poster_get(p_wid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare x record;
begin
  select img, updated_at into x from dme_ws_poster where wid = p_wid;
  if not found then return jsonb_build_object('ok', true, 'img', null); end if;
  return jsonb_build_object('ok', true, 'img', x.img, 'at', to_char(x.updated_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
end $$;

create or replace function public.dme_ws_poster_set(p_wid text, p_img text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.dme_role(), 'Viewer') = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  if not exists (select 1 from dme_records where coll = 'workshops' and id = p_wid and not deleted) then
    return jsonb_build_object('error', 'not_found'); end if;
  if coalesce(p_img, '') = '' then
    delete from dme_ws_poster where wid = p_wid;
    return jsonb_build_object('ok', true, 'removed', true);
  end if;
  if p_img !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then return jsonb_build_object('error', 'not_a_picture'); end if;
  if length(p_img) > 3000000 then return jsonb_build_object('error', 'too_big'); end if;
  insert into dme_ws_poster (wid, img, by_email, updated_at) values (p_wid, p_img, public.dme_email(), now())
    on conflict (wid) do update set img = excluded.img, by_email = excluded.by_email, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_wsc_get(p_wid text, p_rid text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; r jsonb;
begin
  if length(coalesce(p_key, '')) < 8 then return jsonb_build_object('error', 'not_found'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_wid and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select x into r from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) x where x ->> 'id' = p_rid and x ->> 'ck' = p_key;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true,
    'w', jsonb_build_object('id', w -> 'id', 'title', w -> 'title', 'date', w -> 'date', 'venue', w -> 'venue', 'dept', w -> 'dept',
                            'focal', w -> 'focal',
                            'past', coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date),
    'r', jsonb_build_object('name', regexp_replace(coalesce(r -> 'a' ->> 'name', ''), '^Other:?\s*', ''), 'status', r -> 'status', 'rsvp', r -> 'rsvp'));
end $$;

create or replace function public.dme_wsc_set(p_wid text, p_rid text, p_key text, p_v text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; r jsonb; i int; nm text; what text;
begin
  if length(coalesce(p_key, '')) < 8 then return jsonb_build_object('error', 'not_found'); end if;
  if coalesce(p_v, '') not in ('yes', 'maybe', 'no') then return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_wid and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select x, (n - 1)::int into r, i from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) with ordinality e(x, n)
    where x ->> 'id' = p_rid and x ->> 'ck' = p_key;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  if r ->> 'status' = 'Cancelled' then return jsonb_build_object('error', 'cancelled'); end if;
  if coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date then
    return jsonb_build_object('error', 'past'); end if;
  w := jsonb_set(w, array['regs', i::text, 'rsvp'],
                 jsonb_build_object('v', p_v, 'at', dme_now(), 'n', left(coalesce(trim(p_note), ''), 300)), true);
  nm := coalesce(nullif(regexp_replace(coalesce(r -> 'a' ->> 'name', ''), '^Other:?\s*', ''), ''), 'Participant');
  what := case p_v when 'yes' then 'will attend' when 'maybe' then 'not sure yet' else 'cannot attend' end;
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Attendance link: ' || what)));
  update dme_records set data = w where coll = 'workshops' and id = p_wid;
  return jsonb_build_object('ok', true, 'v', p_v);
end $$;

revoke all on function public.dme_ws_poster_get(text) from public;
revoke all on function public.dme_ws_poster_set(text, text) from public;
revoke all on function public.dme_wsc_get(text, text, text) from public;
revoke all on function public.dme_wsc_set(text, text, text, text, text) from public;
grant execute on function public.dme_ws_poster_get(text), public.dme_wsc_get(text, text, text),
  public.dme_wsc_set(text, text, text, text, text) to anon, authenticated;
grant execute on function public.dme_ws_poster_set(text, text) to authenticated;
