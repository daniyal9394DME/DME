-- =====================================================================
-- 10 · Phone notifications (web push)
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Settings → Notifications in the app walks through the rest of the set-up
-- (keys, the sending function, the one-minute schedule).
--   dme_push_subs   one row per phone/computer that turned notifications on
--   dme_push_sent   what each device has already been sent (so nothing is sent twice)
--   dme_push_queue  one-off messages (the "Send me a test" button)
--   dme_push_save / dme_push_kinds / dme_push_remove / dme_push_test   for signed-in DME&T staff
--   dme_push_pending / dme_push_done   for the sending function only (service role)
-- What is new is worked out from the records themselves: tasks (new for you,
-- update requested, reply, due today), online observership, PGT and rotation
-- applications, workshop registrations, and problems recorded (Admins).
-- =====================================================================
create table if not exists public.dme_push_subs (
  endpoint text primary key,
  email    text not null,
  sub      jsonb not null,
  kinds    text[] not null default '{}',
  ua       text,
  created  timestamptz not null default now(),
  last_ok  timestamptz,
  fails    int not null default 0
);
create table if not exists public.dme_push_sent (
  endpoint text not null,
  nid      text not null,
  at       timestamptz not null default now(),
  primary key (endpoint, nid)
);
create table if not exists public.dme_push_queue (
  id      bigserial primary key,
  email   text not null,
  nid     text not null,
  title   text not null,
  body    text,
  url     text,
  created timestamptz not null default now()
);
alter table public.dme_push_subs enable row level security;
alter table public.dme_push_sent enable row level security;
alter table public.dme_push_queue enable row level security;
-- no policies: only the functions below (and the service role) touch these tables

create or replace function public.dme_push_save(p_sub jsonb, p_kinds text[], p_ua text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  if p_sub is null or coalesce(p_sub ->> 'endpoint', '') !~ '^https://' then return jsonb_build_object('error', 'invalid'); end if;
  insert into dme_push_subs (endpoint, email, sub, kinds, ua)
  values (p_sub ->> 'endpoint', public.dme_email(), p_sub, coalesce(p_kinds, '{}'), left(p_ua, 200))
  on conflict (endpoint) do update set email = excluded.email, sub = excluded.sub, kinds = excluded.kinds, ua = excluded.ua, fails = 0;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_push_kinds(p_kinds text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  update dme_push_subs set kinds = coalesce(p_kinds, '{}') where email = public.dme_email();
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'devices', n);
end $$;

create or replace function public.dme_push_remove(p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  delete from dme_push_subs where endpoint = p_endpoint and email = public.dme_email();
  delete from dme_push_sent where endpoint = p_endpoint;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_push_test() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  select count(*) into n from dme_push_subs where email = public.dme_email();
  if n = 0 then return jsonb_build_object('error', 'no_device'); end if;
  insert into dme_push_queue (email, nid, title, body, url)
  values (public.dme_email(), 'test:' || extract(epoch from clock_timestamp())::bigint, 'DME&T Office', 'Notifications are working on this device.', './#overview');
  return jsonb_build_object('ok', true, 'devices', n);
end $$;

-- everything waiting to be sent, one row per device and notification
create or replace function public.dme_push_pending() returns jsonb
language sql stable security definer set search_path = public as $$
with staff as (
  select lower(s ->> 'email') as email, s ->> 'name' as name, coalesce(s ->> 'role', 'Viewer') as role,
         coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(s -> 'sections', '[]'::jsonb)) x), '{}') as sections
  from dme_records r, jsonb_array_elements(case when jsonb_typeof(r.data) = 'array' then r.data else '[]'::jsonb end) s
  where r.coll = 'meta' and r.id = 'staff' and not r.deleted and coalesce(s ->> 'email', '') <> ''
),
tasks as (select id, data d from dme_records where coll = 'tasks' and not deleted),
ev as (
  -- a task given to someone by someone else
  select 'task_new:' || t.id as nid, 'task_new' as kind, 'New task for you' as title, t.d ->> 'title' as body, './#task-' || t.id as url,
         coalesce((t.d -> 'notes' -> 0 ->> 'at')::timestamptz, (t.d ->> 'created')::timestamptz) as at, t.d ->> 'assignee' as to_name, null::text as section
  from tasks t where coalesce(t.d ->> 'status', '') <> 'Done' and coalesce(t.d ->> 'by', '') <> coalesce(t.d ->> 'assignee', '')
  union all
  -- an update asked for and not yet given
  select 'task_ask:' || t.id || ':' || (t.d -> 'asked' ->> 'at'), 'task_ask', 'Update requested by ' || coalesce(t.d -> 'asked' ->> 'by', ''), t.d ->> 'title', './#task-' || t.id,
         (t.d -> 'asked' ->> 'at')::timestamptz, t.d ->> 'assignee', null
  from tasks t where t.d -> 'asked' ->> 'at' is not null and coalesce(t.d ->> 'status', '') <> 'Done'
    and not exists (select 1 from jsonb_array_elements(coalesce(t.d -> 'notes', '[]'::jsonb)) n
                    where not coalesce((n ->> 'sys')::boolean, false) and n ->> 'by' = t.d ->> 'assignee' and n ->> 'at' > t.d -> 'asked' ->> 'at')
  union all
  -- the assignee's update, for whoever asked (or set the task)
  select 'task_reply:' || t.id || ':' || (n ->> 'at'), 'task_reply', 'Update from ' || (n ->> 'by'), (t.d ->> 'title') || ': ' || left(n ->> 'text', 120), './#task-' || t.id,
         (n ->> 'at')::timestamptz, coalesce(t.d -> 'asked' ->> 'by', t.d ->> 'by'), null
  from tasks t, jsonb_array_elements(coalesce(t.d -> 'notes', '[]'::jsonb)) n
  where not coalesce((n ->> 'sys')::boolean, false) and n ->> 'by' = t.d ->> 'assignee' and coalesce(t.d -> 'asked' ->> 'by', t.d ->> 'by') <> (t.d ->> 'assignee')
  union all
  -- due today (sent from 8 am, Pakistan time)
  select 'task_due:' || t.id || ':' || (t.d ->> 'due'), 'task_due', 'Task due today', t.d ->> 'title', './#task-' || t.id,
         ((t.d ->> 'due') || ' 08:00')::timestamp at time zone 'Asia/Karachi', t.d ->> 'assignee', null
  from tasks t where t.d ->> 'due' = to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD') and coalesce(t.d ->> 'status', '') <> 'Done'
    and (now() at time zone 'Asia/Karachi')::time >= '08:00'
  union all
  -- online observership applications
  select 'obs_new:' || v.id, 'obs_new', 'New observership application', coalesce(v.data ->> 'name', '') || coalesce(' · ' || (v.data ->> 'unit'), ''), './#obs-' || v.id,
         (v.data ->> 'regAt')::timestamptz, null, 'pgts'
  from dme_records v where v.coll = 'visitors' and not v.deleted and v.data ->> 'kind' = 'obs' and v.data ->> 'regAt' is not null
  union all
  -- rotation registrations from the form
  select 'rot_new:' || v.id, 'rot_new', 'New rotation registration', coalesce(v.data ->> 'name', '') || coalesce(' · ' || (v.data ->> 'inst'), ''), './#rot-' || v.id,
         (v.data ->> 'regAt')::timestamptz, null, 'pgts'
  from dme_records v where v.coll = 'visitors' and not v.deleted and coalesce(v.data ->> 'kind', '') <> 'obs' and v.data ->> 'src' = 'form' and v.data ->> 'regAt' is not null
  union all
  -- PGT registrations waiting to be verified
  select 'pgt_new:' || p.id, 'pgt_new', 'New PGT registration', 'Dr. ' || coalesce(p.data ->> 'name', '') || coalesce(' · ' || (p.data ->> 'spec'), ''), './#pgt-' || p.id,
         coalesce((p.data ->> 'regAt')::timestamptz, (p.data ->> 'submitted')::timestamptz), null, 'verify'
  from dme_records p where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Pending'
  union all
  -- workshop registrations
  select 'ws_reg:' || w.id || ':' || (g ->> 'id'), 'ws_reg', 'New workshop registration', coalesce(g -> 'a' ->> 'name', 'Participant') || ' · ' || coalesce(w.data ->> 'title', ''), './#ws-' || w.id,
         (g ->> 'at')::timestamptz, null, 'workshops'
  from dme_records w, jsonb_array_elements(coalesce(w.data -> 'regs', '[]'::jsonb)) g
  where w.coll = 'workshops' and not w.deleted and g ->> 'at' is not null
  union all
  -- problems recorded in the app (Admins)
  select 'problem:' || e.id || ':' || coalesce(e.data ->> 'last', ''), 'problem', 'Problem recorded in the app', left(e.data ->> 'why', 140), './#settings',
         (e.data ->> 'last')::timestamptz, null, '__admin'
  from dme_records e where e.coll = 'errs' and not e.deleted and e.data ->> 'fixed' is null and e.data ->> 'last' is not null
),
due as (
  select s.endpoint, s.sub, ev.nid, ev.title, ev.body, ev.url
  from dme_push_subs s join staff st on st.email = lower(s.email), ev
  where ev.kind = any (s.kinds) and ev.at > s.created and ev.at > now() - interval '3 days'
    and (case when ev.to_name is not null then ev.to_name = st.name
              when ev.section = '__admin' then st.role = 'Admin'
              else st.role = 'Admin' or ev.section = any (st.sections) end)
    and not exists (select 1 from dme_push_sent x where x.endpoint = s.endpoint and x.nid = ev.nid)
  union all
  select s.endpoint, s.sub, q.nid, q.title, q.body, q.url
  from dme_push_queue q join dme_push_subs s on lower(s.email) = lower(q.email)
  where not exists (select 1 from dme_push_sent x where x.endpoint = s.endpoint and x.nid = q.nid)
)
select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'sub', sub, 'nid', nid, 'title', title, 'body', body, 'url', url)), '[]'::jsonb)
from (select * from due limit 100) d $$;

-- what was sent; devices that no longer exist are removed
create or replace function public.dme_push_done(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    if coalesce((r ->> 'gone')::boolean, false) then
      delete from dme_push_subs where endpoint = r ->> 'endpoint';
      delete from dme_push_sent where endpoint = r ->> 'endpoint';
    else
      insert into dme_push_sent (endpoint, nid) values (r ->> 'endpoint', r ->> 'nid') on conflict do nothing;
      update dme_push_subs set last_ok = case when coalesce((r ->> 'ok')::boolean, false) then now() else last_ok end,
             fails = case when coalesce((r ->> 'ok')::boolean, false) then 0 else fails + 1 end
       where endpoint = r ->> 'endpoint';
    end if;
  end loop;
  delete from dme_push_sent where at < now() - interval '30 days';
  delete from dme_push_queue where created < now() - interval '2 days';
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.dme_push_save(jsonb, text[], text), public.dme_push_kinds(text[]), public.dme_push_remove(text),
  public.dme_push_test(), public.dme_push_pending(), public.dme_push_done(jsonb) from public, anon, authenticated;
grant execute on function public.dme_push_save(jsonb, text[], text), public.dme_push_kinds(text[]), public.dme_push_remove(text),
  public.dme_push_test() to authenticated;
grant execute on function public.dme_push_pending(), public.dme_push_done(jsonb) to service_role;
