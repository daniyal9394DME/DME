-- =====================================================================
-- RIC DME Office · pilot database setup for Supabase
-- Run once in Supabase: SQL Editor → New query → paste all → Run.
-- Safe to run again: it only creates what is missing and replaces functions.
--
-- What it creates
--   dme_records   one row per record (PGT, faculty member, workshop, exam, task…)
--   dme_staff     who may sign in, with their role (filled from Settings → DME team)
--   dme_public_form / dme_submit_*   the only doors the public forms can use
--   storage bucket "dme-uploads" for PGT documents and payment receipts
-- =====================================================================

create table if not exists public.dme_records (
  coll        text        not null,            -- pgts, faculty, workshops, exams, tasks, meta …
  id          text        not null,
  ord         integer     not null default 0,  -- position in the list
  data        jsonb,
  deleted     boolean     not null default false,
  updated_at  timestamptz not null default clock_timestamp(),
  updated_by  text,
  primary key (coll, id)
);
create index if not exists dme_records_updated_at on public.dme_records (updated_at);

create table if not exists public.dme_staff (
  email    text primary key,
  name     text,
  role     text    not null default 'Viewer' check (role in ('Admin','Editor','Viewer')),
  conduct  boolean not null default false,     -- may see conduct / disciplinary records
  owner    boolean not null default false,     -- the Director; never removed by the app
  active   boolean not null default true
);
-- each person claims their place once with the invite code the Director gives them
alter table public.dme_staff add column if not exists invite text;
alter table public.dme_staff add column if not exists uid uuid;

-- The Director's sign-in email. Change it here if the Director will sign in with another address.
insert into public.dme_staff (email, name, role, conduct, owner, active)
values ('daniyal9394@gmail.com', 'Dr. Daniyal Ahmad Kamal', 'Admin', true, true, true)
on conflict (email) do update set role = 'Admin', owner = true, active = true, conduct = true;

-- ---------- helpers ----------
create or replace function public.dme_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.dme_role() returns text
language sql stable security definer set search_path = public as $$
  select role from dme_staff where email = public.dme_email() and active and uid = auth.uid() $$;

create or replace function public.dme_can_conduct() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select conduct or role = 'Admin' from dme_staff where email = public.dme_email() and active and uid = auth.uid()), false) $$;

create or replace function public.dme_now() returns text
language sql stable as $$ select to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

create or replace function public.dme_uid(p text) returns text
language sql volatile as $$ select p || substr(md5(random()::text || clock_timestamp()::text), 1, 8) $$;

-- every write gets the server time and the writer's email
create or replace function public.dme_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := coalesce(nullif(public.dme_email(), ''), 'public form');
  return new;
end $$;
drop trigger if exists dme_touch on public.dme_records;
create trigger dme_touch before insert or update on public.dme_records
for each row execute function public.dme_touch();

-- the team list in the app (Settings → DME team) decides who can sign in
create or replace function public.dme_staff_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if new.coll = 'meta' and new.id = 'staff' and not new.deleted and jsonb_typeof(new.data) = 'array' then
    update dme_staff set active = false where not owner;
    for s in select * from jsonb_array_elements(new.data) loop
      if coalesce(s ->> 'email', '') like '%@%' then
        insert into dme_staff (email, name, role, conduct, active, invite)
        values (lower(trim(s ->> 'email')), s ->> 'name',
                case when s ->> 'role' in ('Admin','Editor','Viewer') then s ->> 'role' else 'Viewer' end,
                coalesce((s ->> 'conduct')::boolean, false) or s ->> 'role' = 'Admin', true, nullif(upper(trim(s ->> 'invite')), ''))
        on conflict (email) do update
          set name = excluded.name,
              role = case when dme_staff.owner then 'Admin' else excluded.role end,
              conduct = excluded.conduct or dme_staff.owner,
              active = true,
              -- a new invite code from the Director resets the person's sign-in
              uid = case when dme_staff.owner or excluded.invite is not distinct from dme_staff.invite or excluded.invite is null then dme_staff.uid else null end,
              invite = case when dme_staff.owner then null else excluded.invite end;
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists dme_staff_sync on public.dme_records;
create trigger dme_staff_sync after insert or update on public.dme_records
for each row execute function public.dme_staff_sync();

-- ---------- row level security ----------
alter table public.dme_records enable row level security;
alter table public.dme_staff   enable row level security;

drop policy if exists rec_read   on public.dme_records;
drop policy if exists rec_insert on public.dme_records;
drop policy if exists rec_update on public.dme_records;
create policy rec_read on public.dme_records for select to authenticated
  using (public.dme_role() is not null and (coll <> 'conduct' or public.dme_can_conduct()));
create policy rec_insert on public.dme_records for insert to authenticated
  with check (public.dme_role() in ('Admin','Editor')
              and (coll <> 'meta' or id <> 'staff' or public.dme_role() = 'Admin')
              and (coll <> 'conduct' or public.dme_can_conduct()));
create policy rec_update on public.dme_records for update to authenticated
  using (public.dme_role() in ('Admin','Editor') and (coll <> 'conduct' or public.dme_can_conduct()))
  with check (public.dme_role() in ('Admin','Editor')
              and (coll <> 'meta' or id <> 'staff' or public.dme_role() = 'Admin')
              and (coll <> 'conduct' or public.dme_can_conduct()));
-- no delete policy: the app marks rows as deleted instead, so history is kept

drop policy if exists staff_read on public.dme_staff;
create policy staff_read on public.dme_staff for select to authenticated
  using (email = public.dme_email() or public.dme_role() is not null);

-- first sign-in: link this login to the person's place on the team (invite code; the Director needs none)
create or replace function public.dme_claim(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r dme_staff;
begin
  select * into r from dme_staff where email = public.dme_email() and active for update;
  if r.email is null then return jsonb_build_object('error', 'not_staff'); end if;
  if r.uid = auth.uid() then return jsonb_build_object('ok', true, 'role', r.role); end if;
  if r.uid is not null and not r.owner then return jsonb_build_object('error', 'claimed'); end if;
  if not r.owner and (r.invite is null or upper(trim(coalesce(p_code, ''))) <> r.invite) then return jsonb_build_object('error', 'bad_code'); end if;
  update dme_staff set uid = auth.uid() where email = r.email;
  return jsonb_build_object('ok', true, 'role', r.role);
end $$;
revoke all on function public.dme_claim(text) from public;
grant execute on function public.dme_claim(text) to authenticated;

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.dme_records to authenticated;
grant select on public.dme_staff to authenticated;
revoke all on public.dme_records from anon;
revoke all on public.dme_staff from anon;

-- =====================================================================
-- Public forms. People filling a form never see the database; they can
-- only call these functions, and each checks the form is open.
-- =====================================================================

-- what a form needs to draw itself: the workshop's form and a few lists
create or replace function public.dme_public_form(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; held int; waiting int;
begin
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select count(*) filter (where r ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment')),
         count(*) filter (where r ->> 'status' = 'Waiting list')
    into held, waiting
    from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) r;
  return jsonb_build_object(
    'w', jsonb_build_object(
      'id', w -> 'id', 'title', w -> 'title', 'dept', w -> 'dept', 'month', w -> 'month', 'date', w -> 'date',
      'venue', w -> 'venue', 'fee', w -> 'fee', 'payMode', w -> 'payMode', 'payInfo', w -> 'payInfo',
      'holdHours', w -> 'holdHours', 'seats', w -> 'seats', 'regOpen', w -> 'regOpen', 'regDesc', w -> 'regDesc',
      'fbOpen', w -> 'fbOpen', 'stage', w -> 'stage', 'focal', w -> 'focal', 'director', w -> 'director',
      'returned', w -> 'returned',
      'rgq', case when p_kind = 'reg'  then w -> 'rgq' end,
      'fbq', case when p_kind = 'fb'   then w -> 'fbq' end,
      'pfq', case when p_kind = 'prop' then w -> 'pfq' end,
      'held', held, 'waiting', waiting),
    'faculty', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', data -> 'title', 'name', data -> 'name', 'spec', data -> 'spec') order by data ->> 'name'), '[]'::jsonb)
                  from dme_records where coll = 'faculty' and not deleted and coalesce((data ->> 'active')::boolean, true)),
    'specs', coalesce((select data from dme_records where coll = 'meta' and id = 'specs' and not deleted), '[]'::jsonb),
    'settings', coalesce((select data from dme_records where coll = 'meta' and id = 'settings' and not deleted), '{}'::jsonb));
end $$;

-- lists for the PGT registration form
create or replace function public.dme_public_lists() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    -- one entry per specialty a faculty member is approved to supervise in
    'faculty', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'n', trim(coalesce(r.data ->> 'title', '') || ' ' || (r.data ->> 'name')),
                       's', e ->> 'spec', 'c', coalesce((e ->> 'cpsp')::boolean, false), 'u', coalesce((e ->> 'uhs')::boolean, false))
                       order by r.data ->> 'name'), '[]'::jsonb)
                from dme_records r
                cross join lateral jsonb_array_elements(case when jsonb_typeof(r.data -> 'sups') = 'array' and jsonb_array_length(r.data -> 'sups') > 0
                     then r.data -> 'sups'
                     else jsonb_build_array(jsonb_build_object('spec', r.data -> 'spec', 'cpsp', r.data -> 'cpsp', 'uhs', r.data -> 'uhs')) end) e
                where r.coll = 'faculty' and not r.deleted and coalesce((r.data ->> 'active')::boolean, true)),
    'specs', coalesce((select data from dme_records where coll = 'meta' and id = 'specs' and not deleted), '[]'::jsonb),
    'sites', coalesce((select data from dme_records where coll = 'meta' and id = 'sites' and not deleted), '[]'::jsonb),
    'forms', coalesce((select data -> 'forms' from dme_records where coll = 'meta' and id = 'settings' and not deleted), '{}'::jsonb)) $$;

create or replace function public.dme_digits(t text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 10) $$;

-- workshop registration: seats, waiting list and payment rules, decided in one locked step
create or replace function public.dme_submit_reg(p_id text, p_answers jsonb, p_txn text default null, p_receipt text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; regs jsonb; pg jsonb; ppid text; held int; seats int; pay boolean; mode text; st text; r jsonb; nm text; pos int; hold text;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then
    return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'regOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  if coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date then
    return jsonb_build_object('error', 'closed'); end if;
  regs := coalesce(w -> 'regs', '[]'::jsonb);
  -- an RIC PGT picked from the list: take the mobile and email on file when left blank
  ppid := nullif(p_answers ->> 'pid', '');
  if ppid is not null then
    select data into pg from dme_records where coll = 'pgts' and id = ppid and not deleted and data ->> 'reg' = 'Verified';
    if pg is null then p_answers := p_answers - 'pid'; ppid := null;
    else
      if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and x ->> 'pid' = ppid) then
        return jsonb_build_object('error', 'duplicate'); end if;
      if dme_digits(p_answers ->> 'mobile') = '' then p_answers := p_answers || jsonb_build_object('mobile', coalesce(nullif(pg ->> 'mobile', ''), pg ->> 'mobile2', '')); end if;
      if coalesce(p_answers ->> 'email', '') = '' and coalesce(pg ->> 'email', '') <> '' then p_answers := p_answers || jsonb_build_object('email', pg ->> 'email'); end if;
      p_answers := p_answers || jsonb_build_object('pgtCode', pg ->> 'code', 'spec', pg ->> 'spec', 'program', pg ->> 'program');
    end if;
  end if;
  if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and (
        (dme_digits(p_answers ->> 'mobile') <> '' and dme_digits(x -> 'a' ->> 'mobile') = dme_digits(p_answers ->> 'mobile'))
     or (coalesce(p_answers ->> 'email', '') <> '' and lower(x -> 'a' ->> 'email') = lower(p_answers ->> 'email')))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  if coalesce(p_txn, '') <> '' and exists (select 1 from jsonb_array_elements(regs) x where lower(x ->> 'txn') = lower(trim(p_txn))) then
    return jsonb_build_object('error', 'txn_used'); end if;
  select count(*) into held from jsonb_array_elements(regs) x where x ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment');
  seats := coalesce((w ->> 'seats')::int, 0);
  mode := coalesce(w ->> 'payMode', 'free');
  pay := coalesce((w ->> 'fee')::numeric, 0) > 0 and mode <> 'free';
  if held < seats then
    if pay and mode = 'proof' and (length(coalesce(trim(p_txn), '')) < 5 or coalesce(p_receipt, '') = '') then
      return jsonb_build_object('error', 'payment_required'); end if;
    st := case when not pay then 'Confirmed' when coalesce(p_txn, '') <> '' then 'Payment to verify' else 'Awaiting payment' end;
  else
    st := 'Waiting list';
  end if;
  nm := coalesce(nullif(regexp_replace(p_answers ->> 'name', '^Other:?\s*', ''), ''), 'Participant');
  r := jsonb_build_object('id', dme_uid('RG'), 'at', dme_now(), 'a', p_answers - 'pid', 'paid', false, 'status', st);
  if ppid is not null then r := r || jsonb_build_object('pid', ppid); end if;
  if st <> 'Waiting list' and coalesce(p_txn, '') <> '' then r := r || jsonb_build_object('txn', trim(p_txn), 'receipt', 'receipt attached', 'receiptPath', p_receipt); end if;
  if st = 'Awaiting payment' then
    hold := to_char((clock_timestamp() + make_interval(hours => coalesce((w ->> 'holdHours')::int, 48))) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    r := r || jsonb_build_object('holdUntil', hold);
  end if;
  w := jsonb_set(w, '{regs}', regs || jsonb_build_array(r));
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Registered: ' || st)));
  if st = 'Confirmed' then w := jsonb_set(w, '{reg,registered}', to_jsonb(coalesce((w #>> '{reg,registered}')::int, 0) + 1), true); end if;
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  select count(*) into pos from jsonb_array_elements(w -> 'regs') x where x ->> 'status' = 'Waiting list';
  return jsonb_build_object('status', st, 'position', case when st = 'Waiting list' then pos end, 'holdUntil', hold,
                            'title', w -> 'title', 'date', w -> 'date', 'fee', w -> 'fee', 'payInfo', w -> 'payInfo');
end $$;

-- anonymous workshop feedback
create or replace function public.dme_submit_fb(p_id text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'fbOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  w := jsonb_set(w, '{fbResp}', coalesce(w -> 'fbResp', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'a', p_answers)));
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- workshop proposal from the focal person (form F-06)
create or replace function public.dme_submit_prop(p_id text, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; n int; nm text; at text := dme_now(); aid text := dme_uid('A');
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' or length(p_values::text) > 40000 then return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if coalesce((w ->> 'stage')::int, 0) >= 3 then return jsonb_build_object('error', 'approved'); end if;
  n := coalesce((w #>> '{proposal,versions}')::int, 0) + 1;
  nm := coalesce(nullif(regexp_replace(coalesce(p_values ->> 'focal', ''), '^Other:?\s*', ''), ''), w ->> 'focal', 'Focal person');
  w := jsonb_set(w, '{proposal}', jsonb_build_object('submitted', jsonb_build_object('values', p_values, 'at', at, 'by', nm), 'final', p_values, 'versions', n));
  w := jsonb_set(w, '{returned}', 'null'::jsonb);
  if coalesce((w ->> 'stage')::int, 0) < 2 then w := jsonb_set(w, '{stage}', '2'::jsonb); end if;
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', at, 'by', nm,
         'what', 'Proposal submitted' || case when n > 1 then ' (version ' || n || ')' else '' end)));
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  insert into dme_records (coll, id, data) values ('audit', aid,
    jsonb_build_object('id', aid, 'at', at, 'by', nm, 'what', (w ->> 'title') || ': proposal submitted by ' || nm, 'ref', 'ws-' || p_id));
  return jsonb_build_object('ok', true, 'version', n);
end $$;

-- PGT self-registration: creates the PGT (pending verification) and reserves the PGT ID
create or replace function public.dme_submit_pgt(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid text := dme_uid('P'); st date; pre text; nxt int; code text; fid text; at text := dme_now(); o int; rec jsonb; aid text := dme_uid('A');
begin
  if p is null or length(p::text) > 40000 or length(coalesce(trim(p ->> 'name'), '')) < 3
     or coalesce(p ->> 'spec', '') = '' or coalesce(p ->> 'program', '') = '' or coalesce(p ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    return jsonb_build_object('error', 'invalid'); end if;
  if exists (select 1 from dme_records where coll = 'meta' and id = 'settings' and not deleted
             and ((data -> 'forms' -> 'pgt' ->> 'open') = 'false'
                  or coalesce(data -> 'forms' -> 'pgt' ->> 'close', '') between '2000-01-01' and to_char((now() at time zone 'Asia/Karachi')::date - 1, 'YYYY-MM-DD'))) then
    return jsonb_build_object('error', 'closed'); end if;
  if exists (select 1 from dme_records where coll = 'pgts' and not deleted
             and (regexp_replace(data ->> 'cnic', '\D', '', 'g') = regexp_replace(coalesce(p ->> 'cnic', 'x'), '\D', '', 'g'))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  st := (p ->> 'start')::date;
  pre := 'PGT/' || to_char(st, 'YY') || '/' || case when extract(month from st) <= 6 then '1' else '7' end || '/';
  perform pg_advisory_xact_lock(hashtext('dme_pgt_code'));
  select coalesce(max(nullif(split_part(data ->> 'code', '/', 4), '')::int), 0) + 1 into nxt
    from dme_records where coll = 'pgts' and data ->> 'code' like pre || '%';
  code := pre || lpad(nxt::text, 2, '0');
  select coalesce(max(ord), 0) + 1 into o from dme_records where coll = 'pgts';
  rec := jsonb_build_object('id', pid, 'code', code, 'name', regexp_replace(trim(p ->> 'name'), '^(dr\.?\s*)', '', 'i'),
    'program', p ->> 'program', 'spec', p ->> 'spec', 'domicile', p ->> 'domicile', 'start', p ->> 'start',
    'dur', (p ->> 'dur')::numeric, 'declComp', p ->> 'comp', 'override', null, 'reg', 'Pending',
    'submitted', left(at, 10), 'regAt', at, 'notes', '', 'duty', p ->> 'duty',
    'father', p ->> 'father', 'cnic', p ->> 'cnic', 'pmdc', upper(p ->> 'pmdc'), 'mobile', p ->> 'mobile', 'email', p ->> 'email',
    'docs', coalesce(p -> 'docs', '{}'::jsonb),
    'mobile2', nullif(p ->> 'mobile2', ''), 'passport', nullif(p -> 'bio' ->> 'passport', ''),
    'bio', case when jsonb_typeof(p -> 'bio') = 'object' then p -> 'bio' else null end);
  -- supervisor: match the name chosen on the form to a faculty record
  select id into fid from dme_records where coll = 'faculty' and not deleted
    and lower(trim(coalesce(data ->> 'title', '') || ' ' || (data ->> 'name'))) = lower(trim(coalesce(p ->> 'sup', ''))) limit 1;
  if fid is null and coalesce(p ->> 'sup', '') <> '' then
    rec := rec || jsonb_build_object('notes', 'Supervisor given on the form: ' || coalesce(nullif(p ->> 'supOther', ''), p ->> 'sup') || ' (not matched to a faculty record)');
  end if;
  insert into dme_records (coll, id, ord, data) values ('pgts', pid, o, rec);
  insert into dme_records (coll, id, ord, data) values ('status', 'S' || substr(pid, 2), 0,
    jsonb_build_object('id', 'S' || substr(pid, 2), 'pid', pid, 'status', 'Active', 'date', p ->> 'start', 'notes', 'Self-registration', 'by', 'Registration form'));
  if p ->> 'duty' = 'Frozen' and coalesce(p ->> 'frozenSince', '') <> '' then
    insert into dme_records (coll, id, ord, data) values ('status', 'SF' || substr(pid, 2), 0,
      jsonb_build_object('id', 'SF' || substr(pid, 2), 'pid', pid, 'status', 'Frozen', 'date', p ->> 'frozenSince', 'notes', 'Declared at registration', 'by', 'Registration form'));
  end if;
  if p ->> 'duty' = 'Rotation' then
    insert into dme_records (coll, id, ord, data) values ('rots', 'R' || substr(pid, 2), 0,
      jsonb_build_object('id', 'R' || substr(pid, 2), 'pid', pid, 'site', case when p ->> 'site' = 'Other' then p ->> 'siteOther' else p ->> 'site' end,
        'start', p ->> 'rotStart', 'ret', nullif(p ->> 'ret', ''), 'notes', 'Declared at registration', 'by', 'Registration form'));
  end if;
  if fid is not null then
    insert into dme_records (coll, id, ord, data) values ('sups', 'V' || substr(pid, 2), 0,
      jsonb_build_object('id', 'V' || substr(pid, 2), 'pid', pid, 'fid', fid, 'from', p ->> 'start', 'to', null));
  end if;
  insert into dme_records (coll, id, data) values ('audit', aid,
    jsonb_build_object('id', aid, 'at', at, 'by', 'Registration form', 'what', 'New PGT registration: Dr. ' || (rec ->> 'name') || ', ' || (p ->> 'spec') || ' (' || (p ->> 'program') || '); PGT ID ' || code || ' reserved', 'ref', 'pgt-' || pid));
  return jsonb_build_object('ok', true, 'ref', code);
end $$;

revoke all on function public.dme_public_form(text, text) from public;
revoke all on function public.dme_public_lists() from public;
revoke all on function public.dme_submit_reg(text, jsonb, text, text) from public;
revoke all on function public.dme_submit_fb(text, jsonb) from public;
revoke all on function public.dme_submit_prop(text, jsonb) from public;
revoke all on function public.dme_submit_pgt(jsonb) from public;
grant execute on function public.dme_public_form(text, text), public.dme_public_lists(),
  public.dme_submit_reg(text, jsonb, text, text), public.dme_submit_fb(text, jsonb),
  public.dme_submit_prop(text, jsonb), public.dme_submit_pgt(jsonb) to anon, authenticated;

-- =====================================================================
-- Rotating trainees (PGTs from other institutes): online registration
-- =====================================================================
create or replace function public.dme_submit_rot(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vid text := dme_uid('V'); at text := dme_now(); pin text := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
        rec jsonb; o int; aid text := dme_uid('A'); cn text := regexp_replace(coalesce(p ->> 'cnic', ''), '\D', '', 'g');
begin
  if p is null or length(p::text) > 10000 or length(coalesce(trim(p ->> 'name'), '')) < 3
     or coalesce(trim(p ->> 'inst'), '') = '' or coalesce(trim(p ->> 'unit'), '') = ''
     or coalesce(p ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p ->> 'end', '') !~ '^\d{4}-\d{2}-\d{2}$'
     or (p ->> 'end') < (p ->> 'start') or (p ->> 'end')::date > (p ->> 'start')::date + 400
     or coalesce(p -> 'docs' ->> 'movement', '') !~ '^rotating/' then
    return jsonb_build_object('error', 'invalid'); end if;
  if exists (select 1 from dme_records where coll = 'meta' and id = 'settings' and not deleted
             and ((data -> 'forms' -> 'rot' ->> 'open') = 'false'
                  or coalesce(data -> 'forms' -> 'rot' ->> 'close', '') between '2000-01-01' and to_char((now() at time zone 'Asia/Karachi')::date - 1, 'YYYY-MM-DD'))) then
    return jsonb_build_object('error', 'closed'); end if;
  if length(cn) = 13 and exists (select 1 from dme_records where coll = 'visitors' and not deleted
       and regexp_replace(coalesce(data ->> 'cnic', ''), '\D', '', 'g') = cn
       and (data ->> 'start') <= (p ->> 'end') and coalesce(data ->> 'left', data ->> 'end') >= (p ->> 'start')) then
    return jsonb_build_object('error', 'duplicate'); end if;
  select coalesce(max(ord), 0) + 1 into o from dme_records where coll = 'visitors';
  rec := jsonb_build_object('id', vid, 'name', regexp_replace(trim(p ->> 'name'), '^(dr\.?\s*)', '', 'i'),
    'father', p ->> 'father', 'cnic', case when length(cn) = 13 then substr(cn,1,5) || '-' || substr(cn,6,7) || '-' || substr(cn,13,1) else p ->> 'cnic' end,
    'pmdc', upper(coalesce(p ->> 'pmdc', '')), 'mobile', p ->> 'mobile', 'email', lower(coalesce(p ->> 'email', '')),
    'inst', trim(p ->> 'inst'), 'program', p ->> 'program', 'spec', p ->> 'spec', 'year', p ->> 'year',
    'unit', trim(p ->> 'unit'), 'sup', '', 'supName', p ->> 'supName', 'start', p ->> 'start', 'end', p ->> 'end',
    'letter', p ->> 'letter', 'notes', '', 'pin', pin, 'att', '{}'::jsonb,
    'docs', jsonb_build_object('movement', p -> 'docs' ->> 'movement', 'pmdc', p -> 'docs' ->> 'pmdc'),
    'src', 'form', 'checked', false, 'regAt', at);
  if coalesce(p ->> 'supName', '') <> '' then
    rec := rec || jsonb_build_object('sup', coalesce((select id from dme_records where coll = 'faculty' and not deleted
      and lower(trim(coalesce(data ->> 'title', '') || ' ' || (data ->> 'name'))) = lower(trim(p ->> 'supName')) limit 1), ''));
  end if;
  insert into dme_records (coll, id, ord, data) values ('visitors', vid, o, rec);
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', at, 'by', 'Registration form',
    'what', 'Rotating trainee registered online: Dr. ' || (rec ->> 'name') || ', ' || (rec ->> 'inst') || ', ' || (rec ->> 'unit') || ' (' || (p ->> 'start') || ' to ' || (p ->> 'end') || ')', 'ref', 'rot-' || vid));
  return jsonb_build_object('ok', true, 'pin', pin);
end $$;
revoke all on function public.dme_submit_rot(jsonb) from public;
grant execute on function public.dme_submit_rot(jsonb) to anon, authenticated;


-- =====================================================================
-- Workshop check-in by QR: participants confirm attendance with the
-- mobile number they registered with, while check-in is open
-- =====================================================================
create or replace function public.dme_att_info(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('title', data -> 'title', 'date', data -> 'date', 'venue', data -> 'venue',
           'open', coalesce((data ->> 'attOpen')::boolean, false))
         from dme_records where coll = 'workshops' and id = p_id and not deleted), jsonb_build_object('error', 'not_found')) $$;

create or replace function public.dme_checkin(p_id text, p_mobile text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; regs jsonb; i int; r jsonb; d text := dme_digits(p_mobile); n int;
begin
  if length(d) < 10 then return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'attOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  regs := coalesce(w -> 'regs', '[]'::jsonb);
  for i in 0 .. jsonb_array_length(regs) - 1 loop
    r := regs -> i;
    if r ->> 'status' = 'Confirmed' and dme_digits(r -> 'a' ->> 'mobile') = d then
      if coalesce((r ->> 'present')::boolean, false) then
        return jsonb_build_object('ok', true, 'already', true, 'name', regexp_replace(r -> 'a' ->> 'name', '^Other:?\s*', ''), 'at', r ->> 'presentAt'); end if;
      regs := jsonb_set(regs, array[i::text], r || jsonb_build_object('present', true, 'presentAt', dme_now(), 'presentBy', 'QR check-in'));
      select count(*) into n from jsonb_array_elements(regs) x where coalesce((x ->> 'present')::boolean, false);
      w := jsonb_set(jsonb_set(w, '{regs}', regs), '{reg,attended}', to_jsonb(n), true);
      update dme_records set data = w where coll = 'workshops' and id = p_id;
      return jsonb_build_object('ok', true, 'name', regexp_replace(r -> 'a' ->> 'name', '^Other:?\s*', ''));
    end if;
  end loop;
  return jsonb_build_object('error', 'not_registered');
end $$;

-- =====================================================================
-- Bio data from PGTs already in the register: each gets a personal link
-- (a random token on their record) that works until they submit
-- =====================================================================
create or replace function public.dme_public_bio(p_t text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('name', data -> 'name', 'father', data -> 'father', 'cnic', data -> 'cnic', 'domicile', data -> 'domicile',
           'mobile', data -> 'mobile', 'mobile2', data -> 'mobile2', 'email', data -> 'email', 'spec', data -> 'spec', 'code', data -> 'code', 'bio', data -> 'bio')
         from dme_records where coll = 'pgts' and not deleted and length(coalesce(p_t, '')) >= 16 and data ->> 'bioToken' = p_t limit 1),
         jsonb_build_object('error', 'not_found')) $$;

create or replace function public.dme_submit_bio(p_t text, p_bio jsonb, p_mobile2 text default null, p_photo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid text; d jsonb; aid text := dme_uid('A');
begin
  if p_bio is null or jsonb_typeof(p_bio) <> 'object' or length(p_bio::text) > 15000 or length(coalesce(p_t, '')) < 16 then
    return jsonb_build_object('error', 'invalid'); end if;
  select id, data into rid, d from dme_records where coll = 'pgts' and not deleted and data ->> 'bioToken' = p_t limit 1 for update;
  if rid is null then return jsonb_build_object('error', 'not_found'); end if;
  d := (d - 'bioToken') || jsonb_build_object('bio', p_bio, 'bioAt', dme_now());
  if coalesce(p_bio ->> 'passport', '') <> '' then d := d || jsonb_build_object('passport', p_bio ->> 'passport'); end if;
  if dme_digits(p_mobile2) <> '' then d := d || jsonb_build_object('mobile2', p_mobile2); end if;
  if coalesce(p_photo, '') ~ '^pgt/' then d := jsonb_set(d, '{docs}', coalesce(d -> 'docs', '{}'::jsonb) || jsonb_build_object('photo', p_photo)); end if;
  update dme_records set data = d where coll = 'pgts' and id = rid;
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', dme_now(), 'by', 'Bio data link',
    'what', 'Bio data submitted by Dr. ' || (d ->> 'name'), 'ref', 'pgt-' || rid));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.dme_att_info(text) from public;
revoke all on function public.dme_checkin(text, text) from public;
revoke all on function public.dme_public_bio(text) from public;
revoke all on function public.dme_submit_bio(text, jsonb, text, text) from public;
grant execute on function public.dme_att_info(text), public.dme_checkin(text, text), public.dme_public_bio(text),
  public.dme_submit_bio(text, jsonb, text, text) to anon, authenticated;

-- =====================================================================
-- File storage: PGT documents and payment receipts (private bucket)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dme-uploads', 'dme-uploads', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','application/pdf'];

drop policy if exists "dme forms upload" on storage.objects;
drop policy if exists "dme staff read"   on storage.objects;
drop policy if exists "dme staff upload" on storage.objects;
create policy "dme forms upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'dme-uploads' and (storage.foldername(name))[1] in ('pgt', 'receipts', 'rotating'));
create policy "dme staff read" on storage.objects for select to authenticated
  using (bucket_id = 'dme-uploads' and public.dme_role() is not null);
create policy "dme staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'dme-uploads' and public.dme_role() in ('Admin','Editor'));
-- =====================================================================
-- Training status form (QR at the internal exam): a PGT identifies
-- with their PGT ID / roll number plus their mobile number or CNIC,
-- then reports registration certificate, ACLS / BLS and research stage
-- =====================================================================
create or replace function public.dme_mob(t text) returns text
language sql immutable as $$
  select case when d ~ '^92\d{10}$' then '0' || substr(d, 3) when d ~ '^3\d{9}$' then '0' || d else d end
  from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') d) x $$;

create or replace function public.dme_sur_find(p_code text, p_key text) returns text
language sql stable security definer set search_path = public as $$
  select id from dme_records
   where coll = 'pgts' and not deleted and length(dme_digits(p_code)) >= 4
     and dme_digits(data ->> 'code') = dme_digits(p_code)
     and length(dme_digits(p_key)) >= 10
     and (dme_mob(p_key) in (dme_mob(data ->> 'mobile'), dme_mob(data ->> 'mobile2'))
          or (length(dme_digits(p_key)) = 13 and dme_digits(p_key) = dme_digits(data ->> 'cnic')))
   limit 1 $$;
revoke all on function public.dme_sur_find(text, text) from public, anon, authenticated;

create or replace function public.dme_sur_closed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dme_records where coll = 'meta' and id = 'settings' and not deleted
    and ((data -> 'forms' -> 'sur' ->> 'open') = 'false'
         or coalesce(data -> 'forms' -> 'sur' ->> 'close', '') between '2000-01-01' and to_char((now() at time zone 'Asia/Karachi')::date - 1, 'YYYY-MM-DD'))) $$;

create or replace function public.dme_sur_who(p_code text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid text; d jsonb;
begin
  if dme_sur_closed() then return jsonb_build_object('error', 'closed'); end if;
  rid := dme_sur_find(p_code, p_key);
  if rid is null then return jsonb_build_object('error', 'not_found'); end if;
  select data into d from dme_records where coll = 'pgts' and id = rid;
  return jsonb_build_object('ok', true, 'name', d -> 'name', 'spec', d -> 'spec', 'program', d -> 'program', 'code', d -> 'code', 'survey', d -> 'survey');
end $$;

create or replace function public.dme_submit_sur(p_code text, p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid text; d jsonb; aid text := dme_uid('A'); k text; docs jsonb := '{}'::jsonb; s jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 20000 then return jsonb_build_object('error', 'invalid'); end if;
  if dme_sur_closed() then return jsonb_build_object('error', 'closed'); end if;
  rid := dme_sur_find(p_code, p_key);
  if rid is null then return jsonb_build_object('error', 'not_found'); end if;
  select data into d from dme_records where coll = 'pgts' and id = rid for update;
  s := p - 'files';
  foreach k in array array['rtmc', 'acls', 'bls'] loop
    if coalesce(p -> 'files' ->> k, '') ~ '^pgt/' then docs := docs || jsonb_build_object(k, p -> 'files' ->> k); end if;
  end loop;
  s := s || jsonb_build_object('at', dme_now());
  if d ? 'survey' then
    d := d || jsonb_build_object('surveyHist', (jsonb_build_array(d -> 'survey') || coalesce(d -> 'surveyHist', '[]'::jsonb)) - 5);
  end if;
  d := d || jsonb_build_object('survey', s, 'docs', coalesce(d -> 'docs', '{}'::jsonb) || docs);
  update dme_records set data = d where coll = 'pgts' and id = rid;
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', dme_now(), 'by', 'Training status form',
    'what', 'Training status form submitted by Dr. ' || (d ->> 'name'), 'ref', 'pgt-' || rid));
  return jsonb_build_object('ok', true, 'name', d ->> 'name');
end $$;

revoke all on function public.dme_sur_closed() from public;
revoke all on function public.dme_sur_who(text, text) from public;
revoke all on function public.dme_submit_sur(text, text, jsonb) from public;
grant execute on function public.dme_sur_who(text, text), public.dme_submit_sur(text, text, jsonb) to anon, authenticated;

-- names for the searchable picker on the form: PGTs currently in training (no contact details)
create or replace function public.dme_sur_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if dme_sur_closed() then return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('n', p.data ->> 'name', 's', p.data ->> 'spec', 'c', p.data ->> 'code') order by p.data ->> 'name')
    from dme_records p
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified' and coalesce(p.data ->> 'code', '') <> ''
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')), '[]'::jsonb));
end $$;
revoke all on function public.dme_sur_list() from public;
grant execute on function public.dme_sur_list() to anon, authenticated;

-- =====================================================================
-- Workshop registration: RIC PGTs pick their name from a list; their
-- specialty, mobile and email on file are filled in (Nov 2026)
-- =====================================================================
-- names for the picker, only while that workshop's registration is open; no contact details, only the last 4 digits of the mobile
create or replace function public.dme_ws_pgts(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from dme_records where coll = 'workshops' and id = p_id and not deleted and coalesce((data ->> 'regOpen')::boolean, false)) then
    return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'n', p.data ->> 'name', 's', p.data ->> 'spec', 'prog', p.data ->> 'program', 'code', p.data ->> 'code',
      'sup', (select trim(coalesce(f.data ->> 'title', '') || ' ' || (f.data ->> 'name')) from dme_records v join dme_records f on f.coll = 'faculty' and f.id = v.data ->> 'fid'
               where v.coll = 'sups' and not v.deleted and v.data ->> 'pid' = p.id order by (v.data ->> 'to') is null desc, v.data ->> 'from' desc limit 1),
      'm4', nullif(right(dme_digits(coalesce(nullif(p.data ->> 'mobile', ''), p.data ->> 'mobile2')), 4), ''),
      'e', coalesce(p.data ->> 'email', '') <> '') order by p.data ->> 'name')
    from dme_records p
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified'
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')), '[]'::jsonb));
end $$;
revoke all on function public.dme_ws_pgts(text) from public;
grant execute on function public.dme_ws_pgts(text) to anon, authenticated;



-- =====================================================================
-- 06 · Observership applications (Nov 2026)
-- Run once in the Supabase SQL editor. Safe to run again (it replaces the
-- earlier version of this file).
--  1. dme_submit_obs: the public observership form (?obs=1) records the
--     application with its degree / letter and CNIC, and issues a fee
--     challan (OBS-YY-####). The observership starts only when the DME
--     office uploads the hospital's office order.
--  2. Uploads from the form may go to the "observers" folder.
--  3. Files up to 10 MB (phone photos and scanned PDFs).
-- =====================================================================
create or replace function public.dme_submit_obs(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vid text := dme_uid('V'); at text := dme_now(); pin text := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
        rec jsonb; o int; aid text := dme_uid('A'); fid text := dme_uid('F'); cn text := regexp_replace(coalesce(p ->> 'cnic', ''), '\D', '', 'g');
        c jsonb; fee1 int; fee2 int; blk int; maxd int; nb int; amt int; today date := (now() at time zone 'Asia/Karachi')::date;
        yy text := to_char((now() at time zone 'Asia/Karachi')::date, 'YY'); n int; ch text; who text;
begin
  if p is null or length(p::text) > 12000 or length(coalesce(trim(p ->> 'name'), '')) < 3 or length(coalesce(trim(p ->> 'father'), '')) < 3
     or coalesce(trim(p ->> 'inst'), '') = '' or coalesce(trim(p ->> 'unit'), '') = '' or coalesce(trim(p ->> 'cat'), '') = ''
     or coalesce(trim(p ->> 'degree'), '') = '' or coalesce(trim(p ->> 'gender'), '') = '' or length(coalesce(trim(p ->> 'reason'), '')) < 5
     or coalesce(p ->> 'blocks', '') !~ '^\d{1,2}$' or coalesce(p ->> 'mobile', '') !~ '^03\d{2}-\d{7}$' or length(cn) <> 13
     or coalesce(p -> 'docs' ->> 'degree', '') !~ '^observers/' or coalesce(p -> 'docs' ->> 'cnic', '') !~ '^observers/'
     or (coalesce(p -> 'docs' ->> 'cnic2', '') <> '' and (p -> 'docs' ->> 'cnic2') !~ '^observers/') then
    return jsonb_build_object('error', 'invalid'); end if;
  select data -> 'forms' -> 'obs' into c from dme_records where coll = 'meta' and id = 'settings' and not deleted;
  if (c ->> 'open') = 'false' or coalesce(c ->> 'close', '') between '2000-01-01' and to_char(today - 1, 'YYYY-MM-DD') then
    return jsonb_build_object('error', 'closed'); end if;
  fee1 := coalesce(nullif(c ->> 'fee1', '')::int, 5000); fee2 := coalesce(nullif(c ->> 'fee2', '')::int, 3000);
  blk := greatest(coalesce(nullif(c ->> 'block', '')::int, 14), 1); maxd := coalesce(nullif(c ->> 'maxDays', '')::int, 91);
  nb := (p ->> 'blocks')::int;
  if nb < 1 or nb * blk > maxd then return jsonb_build_object('error', 'invalid'); end if;
  amt := fee1 + fee2 * (nb - 1);
  -- one open application per CNIC (not closed, and not yet finished)
  if exists (select 1 from dme_records where coll = 'visitors' and not deleted and data ->> 'kind' = 'obs'
       and regexp_replace(coalesce(data ->> 'cnic', ''), '\D', '', 'g') = cn and data -> 'closed' is null
       and (coalesce(data ->> 'start', '') = '' or coalesce(data ->> 'left', data ->> 'end') >= to_char(today, 'YYYY-MM-DD'))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  -- next challan number for the year
  perform pg_advisory_xact_lock(hashtext('dme_obs_challan'));
  select coalesce(max(substring(f ->> 'challan' from '^OBS-' || yy || '-(\d+)$')::int), 0) + 1 into n
    from dme_records r cross join lateral jsonb_array_elements(case when jsonb_typeof(r.data -> 'fees') = 'array' then r.data -> 'fees' else '[]'::jsonb end) f
    where r.coll = 'visitors' and (f ->> 'challan') ~ ('^OBS-' || yy || '-\d+$');
  ch := 'OBS-' || yy || '-' || lpad(n::text, 4, '0');
  select coalesce(max(ord), 0) + 1 into o from dme_records where coll = 'visitors';
  rec := jsonb_build_object('id', vid, 'kind', 'obs', 'title', coalesce(p ->> 'title', ''),
    'name', regexp_replace(trim(p ->> 'name'), '^((dr|mr|ms|mrs)\.?\s+)+', '', 'i'), 'father', trim(p ->> 'father'), 'gender', p ->> 'gender',
    'cnic', substr(cn,1,5) || '-' || substr(cn,6,7) || '-' || substr(cn,13,1), 'mobile', p ->> 'mobile', 'email', lower(coalesce(p ->> 'email', '')),
    'cat', trim(p ->> 'cat'), 'degree', trim(p ->> 'degree'), 'inst', trim(p ->> 'inst'), 'yearStudy', coalesce(p ->> 'yearStudy', ''),
    'status2', coalesce(p ->> 'status2', ''), 'unit', trim(p ->> 'unit'), 'reason', trim(p ->> 'reason'), 'blocks', nb, 'sup', '', 'notes', '',
    'pin', pin, 'att', '{}'::jsonb,
    'docs', jsonb_strip_nulls(jsonb_build_object('degree', p -> 'docs' ->> 'degree', 'cnic', p -> 'docs' ->> 'cnic', 'cnic2', nullif(p -> 'docs' ->> 'cnic2', ''))),
    'fees', jsonb_build_array(jsonb_build_object('id', fid, 'kind', 'first', 'blocks', nb, 'amt', amt, 'challan', ch, 'at', at, 'by', 'Application form', 'status', 'unpaid')),
    'src', 'form', 'checked', false, 'regAt', at);
  who := trim(coalesce(rec ->> 'title', '') || ' ' || (rec ->> 'name'));
  insert into dme_records (coll, id, ord, data) values ('visitors', vid, o, rec);
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', at, 'by', 'Application form',
    'what', 'Observership application: ' || who || ', ' || (rec ->> 'inst') || ', ' || (rec ->> 'unit') || '; challan ' || ch || ', PKR ' || amt || ' unpaid', 'ref', 'obs-' || vid));
  return jsonb_build_object('ok', true, 'challan', ch, 'amt', amt, 'date', to_char(today, 'YYYY-MM-DD'));
end $$;
revoke all on function public.dme_submit_obs(jsonb) from public;
grant execute on function public.dme_submit_obs(jsonb) to anon, authenticated;

drop policy if exists "dme forms upload" on storage.objects;
create policy "dme forms upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'dme-uploads' and (storage.foldername(name))[1] in ('pgt', 'receipts', 'rotating', 'observers'));

update storage.buckets set file_size_limit = 10485760 where id = 'dme-uploads';

-- =====================================================================
-- 07 · Observership application: photograph and institute documents (Nov 2026)
-- Run once in the Supabase SQL editor. Safe to run again, and safe to run
-- whether or not 06_observers.sql was run (it repeats what 06 set up).
--  1. dme_submit_obs: the online form now sends a photograph, the CNIC, and
--     either the institute ID card and the institute's endorsement letter
--     (attached to an institute) or the degree (not attached). Applicants
--     get only the application form; the DME office issues the challan.
--  2. Uploads from the form may go to the "observers" folder.
--  3. Files up to 10 MB (phone photos and scanned PDFs).
-- =====================================================================
create or replace function public.dme_submit_obs(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vid text := dme_uid('V'); at text := dme_now(); pin text := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
        rec jsonb; o int; aid text := dme_uid('A'); fid text := dme_uid('F'); cn text := regexp_replace(coalesce(p ->> 'cnic', ''), '\D', '', 'g');
        c jsonb; fee1 int; fee2 int; blk int; maxd int; nb int; amt int; today date := (now() at time zone 'Asia/Karachi')::date;
        yy text := to_char((now() at time zone 'Asia/Karachi')::date, 'YY'); n int; ch text; who text;
        att boolean := coalesce(p ->> 'attached', '') = 'true'; d jsonb := coalesce(p -> 'docs', '{}'::jsonb); k text;
begin
  if p is null or length(p::text) > 12000 or length(coalesce(trim(p ->> 'name'), '')) < 3 or length(coalesce(trim(p ->> 'father'), '')) < 3
     or coalesce(trim(p ->> 'inst'), '') = '' or coalesce(trim(p ->> 'unit'), '') = '' or coalesce(trim(p ->> 'cat'), '') = ''
     or coalesce(trim(p ->> 'degree'), '') = '' or coalesce(trim(p ->> 'gender'), '') = '' or length(coalesce(trim(p ->> 'reason'), '')) < 5
     or coalesce(p ->> 'blocks', '') !~ '^\d{1,2}$' or coalesce(p ->> 'mobile', '') !~ '^03\d{2}-\d{7}$' or length(cn) <> 13
     or coalesce(p ->> 'attached', '') not in ('true', 'false')
     or coalesce(d ->> 'photo', '') !~ '^observers/' or coalesce(d ->> 'cnic', '') !~ '^observers/'
     or (att and (coalesce(d ->> 'idcard', '') !~ '^observers/' or coalesce(d ->> 'letter', '') !~ '^observers/'))
     or (not att and coalesce(d ->> 'degree', '') !~ '^observers/') then
    return jsonb_build_object('error', 'invalid'); end if;
  -- every other document given must also be in the observers folder
  foreach k in array array['cnic2', 'idcard', 'letter', 'degree'] loop
    if coalesce(d ->> k, '') <> '' and (d ->> k) !~ '^observers/' then return jsonb_build_object('error', 'invalid'); end if;
  end loop;
  select data -> 'forms' -> 'obs' into c from dme_records where coll = 'meta' and id = 'settings' and not deleted;
  if (c ->> 'open') = 'false' or coalesce(c ->> 'close', '') between '2000-01-01' and to_char(today - 1, 'YYYY-MM-DD') then
    return jsonb_build_object('error', 'closed'); end if;
  fee1 := coalesce(nullif(c ->> 'fee1', '')::int, 5000); fee2 := coalesce(nullif(c ->> 'fee2', '')::int, 3000);
  blk := greatest(coalesce(nullif(c ->> 'block', '')::int, 14), 1); maxd := coalesce(nullif(c ->> 'maxDays', '')::int, 91);
  nb := (p ->> 'blocks')::int;
  if nb < 1 or nb * blk > maxd then return jsonb_build_object('error', 'invalid'); end if;
  amt := fee1 + fee2 * (nb - 1);
  -- one open application per CNIC (not closed, and not yet finished)
  if exists (select 1 from dme_records where coll = 'visitors' and not deleted and data ->> 'kind' = 'obs'
       and regexp_replace(coalesce(data ->> 'cnic', ''), '\D', '', 'g') = cn and data -> 'closed' is null
       and (coalesce(data ->> 'start', '') = '' or coalesce(data ->> 'left', data ->> 'end') >= to_char(today, 'YYYY-MM-DD'))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  -- next challan number for the year
  perform pg_advisory_xact_lock(hashtext('dme_obs_challan'));
  select coalesce(max(substring(f ->> 'challan' from '^OBS-' || yy || '-(\d+)$')::int), 0) + 1 into n
    from dme_records r cross join lateral jsonb_array_elements(case when jsonb_typeof(r.data -> 'fees') = 'array' then r.data -> 'fees' else '[]'::jsonb end) f
    where r.coll = 'visitors' and (f ->> 'challan') ~ ('^OBS-' || yy || '-\d+$');
  ch := 'OBS-' || yy || '-' || lpad(n::text, 4, '0');
  select coalesce(max(ord), 0) + 1 into o from dme_records where coll = 'visitors';
  rec := jsonb_build_object('id', vid, 'kind', 'obs', 'title', coalesce(p ->> 'title', ''),
    'name', regexp_replace(trim(p ->> 'name'), '^((dr|mr|ms|mrs)\.?\s+)+', '', 'i'), 'father', trim(p ->> 'father'), 'gender', p ->> 'gender',
    'cnic', substr(cn,1,5) || '-' || substr(cn,6,7) || '-' || substr(cn,13,1), 'mobile', p ->> 'mobile', 'email', lower(coalesce(p ->> 'email', '')),
    'cat', trim(p ->> 'cat'), 'degree', trim(p ->> 'degree'), 'inst', trim(p ->> 'inst'), 'yearStudy', coalesce(p ->> 'yearStudy', ''),
    'status2', coalesce(p ->> 'status2', ''), 'unit', trim(p ->> 'unit'), 'reason', trim(p ->> 'reason'), 'blocks', nb, 'attached', att, 'sup', '', 'notes', '',
    'pin', pin, 'att', '{}'::jsonb,
    'docs', jsonb_strip_nulls(jsonb_build_object('photo', d ->> 'photo', 'cnic', d ->> 'cnic', 'cnic2', nullif(d ->> 'cnic2', ''),
             'idcard', case when att then d ->> 'idcard' end, 'letter', case when att then d ->> 'letter' end, 'degree', nullif(d ->> 'degree', ''))),
    'fees', jsonb_build_array(jsonb_build_object('id', fid, 'kind', 'first', 'blocks', nb, 'amt', amt, 'challan', ch, 'at', at, 'by', 'Application form', 'status', 'unpaid')),
    'src', 'form', 'checked', false, 'regAt', at);
  who := trim(coalesce(rec ->> 'title', '') || ' ' || (rec ->> 'name'));
  insert into dme_records (coll, id, ord, data) values ('visitors', vid, o, rec);
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', at, 'by', 'Application form',
    'what', 'Observership application: ' || who || ', ' || (rec ->> 'inst') || ', ' || (rec ->> 'unit') || '; application ' || ch || ' (fee PKR ' || amt || ', challan to be issued by the DME office)', 'ref', 'obs-' || vid));
  return jsonb_build_object('ok', true, 'challan', ch, 'amt', amt, 'date', to_char(today, 'YYYY-MM-DD'));
end $$;
revoke all on function public.dme_submit_obs(jsonb) from public;
grant execute on function public.dme_submit_obs(jsonb) to anon, authenticated;

drop policy if exists "dme forms upload" on storage.objects;
create policy "dme forms upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'dme-uploads' and (storage.foldername(name))[1] in ('pgt', 'receipts', 'rotating', 'observers'));

update storage.buckets set file_size_limit = 10485760 where id = 'dme-uploads';

-- =====================================================================
-- 08 · Workshop registration: closing date and "close when full"
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
--   * w.regClose  "YYYY-MM-DDTHH:MM" (Pakistan time): after this the form refuses new registrations.
--   * w.whenFull  "close" (default) or "wait": when every seat is taken, the form closes,
--                 or (if "wait") new people go on the waiting list as before.
--   * the public form also returns these two fields, so the page can show them.
-- Changes only these two functions; everything else is as in 05_ws_pgts.sql.
-- =====================================================================

create or replace function public.dme_public_form(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; held int; waiting int;
begin
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select count(*) filter (where r ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment')),
         count(*) filter (where r ->> 'status' = 'Waiting list')
    into held, waiting
    from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) r;
  return jsonb_build_object(
    'w', jsonb_build_object(
      'id', w -> 'id', 'title', w -> 'title', 'dept', w -> 'dept', 'month', w -> 'month', 'date', w -> 'date',
      'venue', w -> 'venue', 'fee', w -> 'fee', 'payMode', w -> 'payMode', 'payInfo', w -> 'payInfo',
      'holdHours', w -> 'holdHours', 'seats', w -> 'seats', 'regOpen', w -> 'regOpen', 'regDesc', w -> 'regDesc',
      'fbOpen', w -> 'fbOpen', 'stage', w -> 'stage', 'focal', w -> 'focal', 'director', w -> 'director',
      'returned', w -> 'returned', 'regClose', w -> 'regClose', 'whenFull', w -> 'whenFull',
      'rgq', case when p_kind = 'reg'  then w -> 'rgq' end,
      'fbq', case when p_kind = 'fb'   then w -> 'fbq' end,
      'pfq', case when p_kind = 'prop' then w -> 'pfq' end,
      'held', held, 'waiting', waiting),
    'faculty', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', data -> 'title', 'name', data -> 'name', 'spec', data -> 'spec') order by data ->> 'name'), '[]'::jsonb)
                  from dme_records where coll = 'faculty' and not deleted and coalesce((data ->> 'active')::boolean, true)),
    'specs', coalesce((select data from dme_records where coll = 'meta' and id = 'specs' and not deleted), '[]'::jsonb),
    'settings', coalesce((select data from dme_records where coll = 'meta' and id = 'settings' and not deleted), '{}'::jsonb));
end $$;


revoke all on function public.dme_public_form(text, text) from public;
grant execute on function public.dme_public_form(text, text) to anon, authenticated;

create or replace function public.dme_submit_reg(p_id text, p_answers jsonb, p_txn text default null, p_receipt text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; regs jsonb; pg jsonb; ppid text; held int; seats int; pay boolean; mode text; st text; r jsonb; nm text; pos int; hold text;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then
    return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'regOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  if coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date then
    return jsonb_build_object('error', 'closed'); end if;
  -- closing date and time set by the DME office (Pakistan time); a date alone closes at the end of that day
  if coalesce(w ->> 'regClose', '') ~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
     and (case when length(w ->> 'regClose') = 10 then (w ->> 'regClose') || 'T23:59' else w ->> 'regClose' end)::timestamp
         <= (now() at time zone 'Asia/Karachi') then
    return jsonb_build_object('error', 'closed'); end if;
  regs := coalesce(w -> 'regs', '[]'::jsonb);
  -- an RIC PGT picked from the list: take the mobile and email on file when left blank
  ppid := nullif(p_answers ->> 'pid', '');
  if ppid is not null then
    select data into pg from dme_records where coll = 'pgts' and id = ppid and not deleted and data ->> 'reg' = 'Verified';
    if pg is null then p_answers := p_answers - 'pid'; ppid := null;
    else
      if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and x ->> 'pid' = ppid) then
        return jsonb_build_object('error', 'duplicate'); end if;
      if dme_digits(p_answers ->> 'mobile') = '' then p_answers := p_answers || jsonb_build_object('mobile', coalesce(nullif(pg ->> 'mobile', ''), pg ->> 'mobile2', '')); end if;
      if coalesce(p_answers ->> 'email', '') = '' and coalesce(pg ->> 'email', '') <> '' then p_answers := p_answers || jsonb_build_object('email', pg ->> 'email'); end if;
      p_answers := p_answers || jsonb_build_object('pgtCode', pg ->> 'code', 'spec', pg ->> 'spec', 'program', pg ->> 'program');
    end if;
  end if;
  if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and (
        (dme_digits(p_answers ->> 'mobile') <> '' and dme_digits(x -> 'a' ->> 'mobile') = dme_digits(p_answers ->> 'mobile'))
     or (coalesce(p_answers ->> 'email', '') <> '' and lower(x -> 'a' ->> 'email') = lower(p_answers ->> 'email')))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  if coalesce(p_txn, '') <> '' and exists (select 1 from jsonb_array_elements(regs) x where lower(x ->> 'txn') = lower(trim(p_txn))) then
    return jsonb_build_object('error', 'txn_used'); end if;
  select count(*) into held from jsonb_array_elements(regs) x where x ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment');
  seats := coalesce((w ->> 'seats')::int, 0);
  mode := coalesce(w ->> 'payMode', 'free');
  pay := coalesce((w ->> 'fee')::numeric, 0) > 0 and mode <> 'free';
  -- all seats taken: the form closes, unless the office chose a waiting list for this workshop
  if held >= seats and coalesce(w ->> 'whenFull', 'close') <> 'wait' then
    return jsonb_build_object('error', 'full'); end if;
  if held < seats then
    if pay and mode = 'proof' and (length(coalesce(trim(p_txn), '')) < 5 or coalesce(p_receipt, '') = '') then
      return jsonb_build_object('error', 'payment_required'); end if;
    st := case when not pay then 'Confirmed' when coalesce(p_txn, '') <> '' then 'Payment to verify' else 'Awaiting payment' end;
  else
    st := 'Waiting list';
  end if;
  nm := coalesce(nullif(regexp_replace(p_answers ->> 'name', '^Other:?\s*', ''), ''), 'Participant');
  r := jsonb_build_object('id', dme_uid('RG'), 'at', dme_now(), 'a', p_answers - 'pid', 'paid', false, 'status', st);
  if ppid is not null then r := r || jsonb_build_object('pid', ppid); end if;
  if st <> 'Waiting list' and coalesce(p_txn, '') <> '' then r := r || jsonb_build_object('txn', trim(p_txn), 'receipt', 'receipt attached', 'receiptPath', p_receipt); end if;
  if st = 'Awaiting payment' then
    hold := to_char((clock_timestamp() + make_interval(hours => coalesce((w ->> 'holdHours')::int, 48))) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    r := r || jsonb_build_object('holdUntil', hold);
  end if;
  w := jsonb_set(w, '{regs}', regs || jsonb_build_array(r));
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Registered: ' || st)));
  if st = 'Confirmed' then w := jsonb_set(w, '{reg,registered}', to_jsonb(coalesce((w #>> '{reg,registered}')::int, 0) + 1), true); end if;
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  select count(*) into pos from jsonb_array_elements(w -> 'regs') x where x ->> 'status' = 'Waiting list';
  return jsonb_build_object('status', st, 'position', case when st = 'Waiting list' then pos end, 'holdUntil', hold,
                            'title', w -> 'title', 'date', w -> 'date', 'fee', w -> 'fee', 'payInfo', w -> 'payInfo');
end $$;
revoke all on function public.dme_submit_reg(text, jsonb, text, text) from public;
grant execute on function public.dme_submit_reg(text, jsonb, text, text) to anon, authenticated;

-- =====================================================================
-- 09 · Storage usage for Settings → Data and backup
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- dme_usage() tells signed-in DME&T staff how much space the app uses:
--   * db_bytes       the whole database (the free plan allows 500 MB)
--   * records_bytes  the app's records table, with its indexes
--   * files_bytes / files   uploaded documents in the dme-uploads bucket (free plan: 1 GB)
--   * by_folder      uploaded bytes per top folder (pgt, receipts, rotating, obs, accr, ...)
-- It reads sizes only; it returns no names, documents or records.
-- =====================================================================
create or replace function public.dme_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'records_bytes', pg_total_relation_size('public.dme_records'),
    'files_bytes', coalesce((select sum(coalesce((metadata ->> 'size')::bigint, 0)) from storage.objects where bucket_id = 'dme-uploads'), 0),
    'files', (select count(*) from storage.objects where bucket_id = 'dme-uploads'),
    'by_folder', coalesce((select jsonb_object_agg(f, b) from (
        select split_part(name, '/', 1) as f, sum(coalesce((metadata ->> 'size')::bigint, 0)) as b
        from storage.objects where bucket_id = 'dme-uploads' group by 1) t), '{}'::jsonb),
    'at', dme_now());
end $$;
revoke all on function public.dme_usage() from public;
grant execute on function public.dme_usage() to authenticated;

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

-- =====================================================================
-- 11 · Forms update (Dec 2026). Safe to run more than once, and on its own.
-- Run it in Supabase → SQL Editor → Run.
--   * Rotation registration: the movement order is optional. A trainee can
--     register before the written order arrives; the office uploads it later.
--   * Workshop registration: someone who says they are a PGT at RIC must pick
--     their name from the list of PGTs (error 'pick_pgt' otherwise), so every
--     PGT registration is linked to the register.
--   * Repeats the PGT list (05_ws_pgts.sql) and the closing date / "when full"
--     rules (08_ws_reg_close.sql), so it does not matter whether those were run.
-- =====================================================================

create or replace function public.dme_ws_pgts(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from dme_records where coll = 'workshops' and id = p_id and not deleted and coalesce((data ->> 'regOpen')::boolean, false)) then
    return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'n', p.data ->> 'name', 's', p.data ->> 'spec', 'prog', p.data ->> 'program', 'code', p.data ->> 'code',
      'sup', (select trim(coalesce(f.data ->> 'title', '') || ' ' || (f.data ->> 'name')) from dme_records v join dme_records f on f.coll = 'faculty' and f.id = v.data ->> 'fid'
               where v.coll = 'sups' and not v.deleted and v.data ->> 'pid' = p.id order by (v.data ->> 'to') is null desc, v.data ->> 'from' desc limit 1),
      'm4', nullif(right(dme_digits(coalesce(nullif(p.data ->> 'mobile', ''), p.data ->> 'mobile2')), 4), ''),
      'e', coalesce(p.data ->> 'email', '') <> '') order by p.data ->> 'name')
    from dme_records p
    where p.coll = 'pgts' and not p.deleted and p.data ->> 'reg' = 'Verified'
      and coalesce((select s.data ->> 'status' from dme_records s where s.coll = 'status' and not s.deleted and s.data ->> 'pid' = p.id
                    order by s.data ->> 'date' desc nulls last, s.ord desc limit 1), 'Active') in ('Active', 'Frozen', 'Maternity Leave')), '[]'::jsonb));
end $$;
revoke all on function public.dme_ws_pgts(text) from public;
grant execute on function public.dme_ws_pgts(text) to anon, authenticated;

create or replace function public.dme_public_form(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; held int; waiting int;
begin
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select count(*) filter (where r ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment')),
         count(*) filter (where r ->> 'status' = 'Waiting list')
    into held, waiting
    from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) r;
  return jsonb_build_object(
    'w', jsonb_build_object(
      'id', w -> 'id', 'title', w -> 'title', 'dept', w -> 'dept', 'month', w -> 'month', 'date', w -> 'date',
      'venue', w -> 'venue', 'fee', w -> 'fee', 'payMode', w -> 'payMode', 'payInfo', w -> 'payInfo',
      'holdHours', w -> 'holdHours', 'seats', w -> 'seats', 'regOpen', w -> 'regOpen', 'regDesc', w -> 'regDesc',
      'fbOpen', w -> 'fbOpen', 'stage', w -> 'stage', 'focal', w -> 'focal', 'director', w -> 'director',
      'returned', w -> 'returned', 'regClose', w -> 'regClose', 'whenFull', w -> 'whenFull',
      'rgq', case when p_kind = 'reg'  then w -> 'rgq' end,
      'fbq', case when p_kind = 'fb'   then w -> 'fbq' end,
      'pfq', case when p_kind = 'prop' then w -> 'pfq' end,
      'held', held, 'waiting', waiting),
    'faculty', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', data -> 'title', 'name', data -> 'name', 'spec', data -> 'spec') order by data ->> 'name'), '[]'::jsonb)
                  from dme_records where coll = 'faculty' and not deleted and coalesce((data ->> 'active')::boolean, true)),
    'specs', coalesce((select data from dme_records where coll = 'meta' and id = 'specs' and not deleted), '[]'::jsonb),
    'settings', coalesce((select data from dme_records where coll = 'meta' and id = 'settings' and not deleted), '{}'::jsonb));
end $$;


revoke all on function public.dme_public_form(text, text) from public;
grant execute on function public.dme_public_form(text, text) to anon, authenticated;

create or replace function public.dme_submit_reg(p_id text, p_answers jsonb, p_txn text default null, p_receipt text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; regs jsonb; pg jsonb; ppid text; held int; seats int; pay boolean; mode text; st text; r jsonb; nm text; pos int; hold text;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then
    return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'regOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  if coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date then
    return jsonb_build_object('error', 'closed'); end if;
  -- closing date and time set by the DME office (Pakistan time); a date alone closes at the end of that day
  if coalesce(w ->> 'regClose', '') ~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
     and (case when length(w ->> 'regClose') = 10 then (w ->> 'regClose') || 'T23:59' else w ->> 'regClose' end)::timestamp
         <= (now() at time zone 'Asia/Karachi') then
    return jsonb_build_object('error', 'closed'); end if;
  regs := coalesce(w -> 'regs', '[]'::jsonb);
  -- an RIC PGT picked from the list: take the mobile and email on file when left blank
  ppid := nullif(p_answers ->> 'pid', '');
  if ppid is not null then
    select data into pg from dme_records where coll = 'pgts' and id = ppid and not deleted and data ->> 'reg' = 'Verified';
    if pg is null then p_answers := p_answers - 'pid'; ppid := null;
    else
      if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and x ->> 'pid' = ppid) then
        return jsonb_build_object('error', 'duplicate'); end if;
      if dme_digits(p_answers ->> 'mobile') = '' then p_answers := p_answers || jsonb_build_object('mobile', coalesce(nullif(pg ->> 'mobile', ''), pg ->> 'mobile2', '')); end if;
      if coalesce(p_answers ->> 'email', '') = '' and coalesce(pg ->> 'email', '') <> '' then p_answers := p_answers || jsonb_build_object('email', pg ->> 'email'); end if;
      p_answers := p_answers || jsonb_build_object('pgtCode', pg ->> 'code', 'spec', pg ->> 'spec', 'program', pg ->> 'program');
    end if;
  end if;
  -- said "I am a PGT at RIC" but did not pick a name from the list: refuse, so every PGT is linked to the register
  if coalesce(p_answers ->> 'ispgt', '') = 'Yes' and ppid is null then
    return jsonb_build_object('error', 'pick_pgt'); end if;
  p_answers := p_answers - 'ispgt';
  if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and (
        (dme_digits(p_answers ->> 'mobile') <> '' and dme_digits(x -> 'a' ->> 'mobile') = dme_digits(p_answers ->> 'mobile'))
     or (coalesce(p_answers ->> 'email', '') <> '' and lower(x -> 'a' ->> 'email') = lower(p_answers ->> 'email')))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  if coalesce(p_txn, '') <> '' and exists (select 1 from jsonb_array_elements(regs) x where lower(x ->> 'txn') = lower(trim(p_txn))) then
    return jsonb_build_object('error', 'txn_used'); end if;
  select count(*) into held from jsonb_array_elements(regs) x where x ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment');
  seats := coalesce((w ->> 'seats')::int, 0);
  mode := coalesce(w ->> 'payMode', 'free');
  pay := coalesce((w ->> 'fee')::numeric, 0) > 0 and mode <> 'free';
  -- all seats taken: the form closes, unless the office chose a waiting list for this workshop
  if held >= seats and coalesce(w ->> 'whenFull', 'close') <> 'wait' then
    return jsonb_build_object('error', 'full'); end if;
  if held < seats then
    if pay and mode = 'proof' and (length(coalesce(trim(p_txn), '')) < 5 or coalesce(p_receipt, '') = '') then
      return jsonb_build_object('error', 'payment_required'); end if;
    st := case when not pay then 'Confirmed' when coalesce(p_txn, '') <> '' then 'Payment to verify' else 'Awaiting payment' end;
  else
    st := 'Waiting list';
  end if;
  nm := coalesce(nullif(regexp_replace(p_answers ->> 'name', '^Other:?\s*', ''), ''), 'Participant');
  r := jsonb_build_object('id', dme_uid('RG'), 'at', dme_now(), 'a', p_answers - 'pid', 'paid', false, 'status', st);
  if ppid is not null then r := r || jsonb_build_object('pid', ppid); end if;
  if st <> 'Waiting list' and coalesce(p_txn, '') <> '' then r := r || jsonb_build_object('txn', trim(p_txn), 'receipt', 'receipt attached', 'receiptPath', p_receipt); end if;
  if st = 'Awaiting payment' then
    hold := to_char((clock_timestamp() + make_interval(hours => coalesce((w ->> 'holdHours')::int, 48))) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    r := r || jsonb_build_object('holdUntil', hold);
  end if;
  w := jsonb_set(w, '{regs}', regs || jsonb_build_array(r));
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Registered: ' || st)));
  if st = 'Confirmed' then w := jsonb_set(w, '{reg,registered}', to_jsonb(coalesce((w #>> '{reg,registered}')::int, 0) + 1), true); end if;
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  select count(*) into pos from jsonb_array_elements(w -> 'regs') x where x ->> 'status' = 'Waiting list';
  return jsonb_build_object('status', st, 'position', case when st = 'Waiting list' then pos end, 'holdUntil', hold,
                            'title', w -> 'title', 'date', w -> 'date', 'fee', w -> 'fee', 'payInfo', w -> 'payInfo');
end $$;
revoke all on function public.dme_submit_reg(text, jsonb, text, text) from public;
grant execute on function public.dme_submit_reg(text, jsonb, text, text) to anon, authenticated;

create or replace function public.dme_submit_rot(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vid text := dme_uid('V'); at text := dme_now(); pin text := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
        rec jsonb; o int; aid text := dme_uid('A'); cn text := regexp_replace(coalesce(p ->> 'cnic', ''), '\D', '', 'g');
begin
  if p is null or length(p::text) > 10000 or length(coalesce(trim(p ->> 'name'), '')) < 3
     or coalesce(trim(p ->> 'inst'), '') = '' or coalesce(trim(p ->> 'unit'), '') = ''
     or coalesce(p ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p ->> 'end', '') !~ '^\d{4}-\d{2}-\d{2}$'
     or (p ->> 'end') < (p ->> 'start') or (p ->> 'end')::date > (p ->> 'start')::date + 400
     or (coalesce(p -> 'docs' ->> 'movement', '') <> '' and (p -> 'docs' ->> 'movement') !~ '^rotating/')
     or (coalesce(p -> 'docs' ->> 'pmdc', '') <> '' and (p -> 'docs' ->> 'pmdc') !~ '^rotating/') then
    return jsonb_build_object('error', 'invalid'); end if;
  if exists (select 1 from dme_records where coll = 'meta' and id = 'settings' and not deleted
             and ((data -> 'forms' -> 'rot' ->> 'open') = 'false'
                  or coalesce(data -> 'forms' -> 'rot' ->> 'close', '') between '2000-01-01' and to_char((now() at time zone 'Asia/Karachi')::date - 1, 'YYYY-MM-DD'))) then
    return jsonb_build_object('error', 'closed'); end if;
  if length(cn) = 13 and exists (select 1 from dme_records where coll = 'visitors' and not deleted
       and regexp_replace(coalesce(data ->> 'cnic', ''), '\D', '', 'g') = cn
       and (data ->> 'start') <= (p ->> 'end') and coalesce(data ->> 'left', data ->> 'end') >= (p ->> 'start')) then
    return jsonb_build_object('error', 'duplicate'); end if;
  select coalesce(max(ord), 0) + 1 into o from dme_records where coll = 'visitors';
  rec := jsonb_build_object('id', vid, 'name', regexp_replace(trim(p ->> 'name'), '^(dr\.?\s*)', '', 'i'),
    'father', p ->> 'father', 'cnic', case when length(cn) = 13 then substr(cn,1,5) || '-' || substr(cn,6,7) || '-' || substr(cn,13,1) else p ->> 'cnic' end,
    'pmdc', upper(coalesce(p ->> 'pmdc', '')), 'mobile', p ->> 'mobile', 'email', lower(coalesce(p ->> 'email', '')),
    'inst', trim(p ->> 'inst'), 'program', p ->> 'program', 'spec', p ->> 'spec', 'year', p ->> 'year',
    'unit', trim(p ->> 'unit'), 'sup', '', 'supName', p ->> 'supName', 'start', p ->> 'start', 'end', p ->> 'end',
    'letter', p ->> 'letter', 'notes', '', 'pin', pin, 'att', '{}'::jsonb,
    'docs', jsonb_strip_nulls(jsonb_build_object('movement', nullif(p -> 'docs' ->> 'movement', ''), 'pmdc', nullif(p -> 'docs' ->> 'pmdc', ''))),
    'src', 'form', 'checked', false, 'regAt', at);
  if coalesce(p ->> 'supName', '') <> '' then
    rec := rec || jsonb_build_object('sup', coalesce((select id from dme_records where coll = 'faculty' and not deleted
      and lower(trim(coalesce(data ->> 'title', '') || ' ' || (data ->> 'name'))) = lower(trim(p ->> 'supName')) limit 1), ''));
  end if;
  insert into dme_records (coll, id, ord, data) values ('visitors', vid, o, rec);
  insert into dme_records (coll, id, data) values ('audit', aid, jsonb_build_object('id', aid, 'at', at, 'by', 'Registration form',
    'what', 'Rotating trainee registered online: Dr. ' || (rec ->> 'name') || ', ' || (rec ->> 'inst') || ', ' || (rec ->> 'unit') || ' (' || (p ->> 'start') || ' to ' || (p ->> 'end') || ')', 'ref', 'rot-' || vid));
  return jsonb_build_object('ok', true, 'pin', pin);
end $$;
revoke all on function public.dme_submit_rot(jsonb) from public;
grant execute on function public.dme_submit_rot(jsonb) to anon, authenticated;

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

-- =====================================================================
-- 15 · Fix for "Start over" (fingerprint attendance) — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Supabase refuses DELETE without a WHERE clause ("DELETE requires a WHERE clause"), which stopped
-- dme_bio_reset from 13_bio_names.sql. This replaces it with one that says WHERE true. Nothing else changes.
-- =====================================================================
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

-- =====================================================================
-- 20 · Fingerprint machine: requests from the app to the office computer — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first.
-- The app cannot reach the machine; the office computer's bridge (1.4) asks here every 15 seconds
-- for requests (this does not touch the machine), carries them out and reports back.
--   dme_bio_cmd         table: one row per request {kind, arg, by, status wait/run/done/fail, result}
--   dme_bio_cmd_add     staff (not viewers): "check" (read punches and names now) and "info";
--                       Admins also: "remove" {no}, "admin" {no, on}, "restart", "time", "clear", "enrol" {no, finger}
--   dme_bio_cmd_list    staff: the latest requests, and when each office computer last asked
--   dme_bio_cmd_cancel  staff: cancel a request not yet picked up
--   dme_bio_cmd_next    the bridge (with its key): the waiting requests (older than an hour are dropped)
--   dme_bio_cmd_done    the bridge (with its key): the result
-- =====================================================================
create table if not exists public.dme_bio_cmd (
  id        bigserial primary key,
  kind      text not null,
  arg       jsonb not null default '{}'::jsonb,
  by_email  text,
  at        timestamptz not null default now(),
  status    text not null default 'wait',
  key_id    bigint,
  picked    timestamptz,
  done_at   timestamptz,
  result    jsonb);
create index if not exists dme_bio_cmd_status on public.dme_bio_cmd (status, at);
alter table public.dme_bio_cmd enable row level security;
revoke all on table public.dme_bio_cmd from anon, authenticated;
alter table public.dme_bio_key add column if not exists last_ask timestamptz;
alter table public.dme_bio_key add column if not exists last_ver text;

create or replace function public.dme_bio_cmd_add(p_kind text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.dme_role(); a jsonb := coalesce(p_arg, '{}'::jsonb); x bigint;
begin
  if r is null or r = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  if p_kind not in ('check', 'info', 'remove', 'admin', 'restart', 'time', 'clear', 'enrol') then
    return jsonb_build_object('error', 'bad_kind'); end if;
  if p_kind not in ('check', 'info') and r is distinct from 'Admin' then return jsonb_build_object('error', 'not_admin'); end if;
  if jsonb_typeof(a) <> 'object' or length(a::text) > 500 then return jsonb_build_object('error', 'bad_arg'); end if;
  if p_kind in ('remove', 'admin', 'enrol') and coalesce(a ->> 'no', '') !~ '^\d{1,9}$' then
    return jsonb_build_object('error', 'bad_no'); end if;
  -- the same request already waiting: not added twice
  select id into x from dme_bio_cmd where status = 'wait' and kind = p_kind and arg = a limit 1;
  if x is not null then return jsonb_build_object('ok', true, 'id', x, 'again', true); end if;
  if (select count(*) from dme_bio_cmd where status = 'wait') >= 20 then return jsonb_build_object('error', 'too_many'); end if;
  insert into dme_bio_cmd (kind, arg, by_email) values (p_kind, a, public.dme_email()) returning id into x;
  delete from dme_bio_cmd where at < now() - interval '90 days';
  return jsonb_build_object('ok', true, 'id', x);
end $$;

create or replace function public.dme_bio_cmd_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  return jsonb_build_object(
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'arg', c.arg, 'by', c.by_email, 'at', c.at, 'status', c.status,
              'picked', c.picked, 'done', c.done_at, 'result', c.result) order by c.id desc)
              from (select * from dme_bio_cmd order by id desc limit 40) c), '[]'::jsonb),
    'info', (select jsonb_build_object('at', done_at, 'result', result) from dme_bio_cmd where kind = 'info' and status = 'done' order by id desc limit 1),
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'ask', last_ask, 'ver', last_ver)) from dme_bio_key where not revoked and last_ask is not null), '[]'::jsonb));
end $$;

create or replace function public.dme_bio_cmd_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.dme_role();
begin
  if r is null or r = 'Viewer' then return jsonb_build_object('error', 'not_staff'); end if;
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'cancelled')
    where id = p_id and status = 'wait' and (r = 'Admin' or by_email = public.dme_email());
  if not found then return jsonb_build_object('error', 'not_waiting'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dme_bio_cmd_next(p_key text, p_ver text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k record; l jsonb;
begin
  select id into k from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked;
  if k.id is null then return jsonb_build_object('error', 'bad_key'); end if;
  update dme_bio_key set last_ask = now(), last_ver = left(coalesce(p_ver, ''), 10) where id = k.id;
  -- a request nobody picked up within an hour is dropped (so a restart is never done hours later)
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'not picked up within an hour')
    where status = 'wait' and at < now() - interval '1 hour';
  -- a request picked up but not answered within 15 minutes failed
  update dme_bio_cmd set status = 'fail', done_at = now(), result = jsonb_build_object('why', 'no answer from the office computer')
    where status = 'run' and picked < now() - interval '15 minutes';
  with w as (select id from dme_bio_cmd where status = 'wait' order by id limit 10 for update skip locked)
  update dme_bio_cmd c set status = 'run', picked = now(), key_id = k.id from w where c.id = w.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'arg', arg) order by id), '[]'::jsonb) into l
    from dme_bio_cmd where status = 'run' and key_id = k.id and picked > now() - interval '15 minutes';
  return jsonb_build_object('ok', true, 'list', l);
end $$;

create or replace function public.dme_bio_cmd_done(p_key text, p_id bigint, p_ok boolean, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select id into k from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked;
  if k.id is null then return jsonb_build_object('error', 'bad_key'); end if;
  update dme_bio_cmd set status = case when p_ok then 'done' else 'fail' end, done_at = now(),
    result = case when p_result is not null and length(p_result::text) < 20000 then p_result else jsonb_build_object('why', 'result too long') end
    where id = p_id and key_id = k.id and status = 'run';
  return jsonb_build_object('ok', found);
end $$;

revoke all on function public.dme_bio_cmd_add(text, jsonb) from public;
revoke all on function public.dme_bio_cmd_list() from public;
revoke all on function public.dme_bio_cmd_cancel(bigint) from public;
revoke all on function public.dme_bio_cmd_next(text, text) from public;
revoke all on function public.dme_bio_cmd_done(text, bigint, boolean, jsonb) from public;
grant execute on function public.dme_bio_cmd_add(text, jsonb) to authenticated;
grant execute on function public.dme_bio_cmd_list() to authenticated;
grant execute on function public.dme_bio_cmd_cancel(bigint) to authenticated;
grant execute on function public.dme_bio_cmd_next(text, text) to anon, authenticated;
grant execute on function public.dme_bio_cmd_done(text, bigint, boolean, jsonb) to anon, authenticated;

-- the bridge (with its key): the numbers on the machine now; numbers no longer there are forgotten
-- (so a person removed from the machine no longer shows as on it)
create or replace function public.dme_bio_user_keep(p_key text, p_sn text, p_uids jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from dme_bio_key where hash = dme_bio_hash(p_key) and not revoked) then
    return jsonb_build_object('error', 'bad_key'); end if;
  if p_uids is null or jsonb_typeof(p_uids) <> 'array' or jsonb_array_length(p_uids) > 5000 then
    return jsonb_build_object('error', 'bad_list'); end if;
  delete from dme_bio_user where (sn = left(coalesce(p_sn, ''), 40) or sn = '')
    and uid not in (select trim(x) from jsonb_array_elements_text(p_uids) x);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n);
end $$;
revoke all on function public.dme_bio_user_keep(text, text, jsonb) from public;
grant execute on function public.dme_bio_user_keep(text, text, jsonb) to anon, authenticated;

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

-- =====================================================================
-- 23 · PGT attendance: the check-in / check-out key with each punch — Dec 2026
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
-- Needs 12_biometric.sql first.
-- The machine records which key a PGT pressed (check-in or check-out) when they use them; the office computer
-- already sends it and the database keeps it (dme_bio_punch.vf). This gives it to the app with each punch, so
-- "duty from punches" (Cardiology) can use it as an extra clue. Without this script the app works the same,
-- only without that clue.
-- =====================================================================
create or replace function public.dme_bio_get(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.dme_role() is null then return jsonb_build_object('error', 'not_staff'); end if;
  if p_to < p_from or p_to - p_from > 62 then return jsonb_build_object('error', 'range'); end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 't', to_char(ts, 'YYYY-MM-DD HH24:MI:SS'), 'sn', sn, 's', st, 'v', vf) order by ts)
                      from dme_bio_punch where ts >= p_from and ts < p_to + 2), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('u', uid, 'n', name, 'sn', sn)) from dme_bio_user), '[]'::jsonb));
end $$;
revoke all on function public.dme_bio_get(date, date) from public;
grant execute on function public.dme_bio_get(date, date) to authenticated;

-- =====================================================================
-- 24 · Workshops: a waiting list of 12 after the seats, and confirmation links that end (2 days unless changed)
-- Safe to run more than once. Run it in Supabase → SQL Editor → Run.
--   * dme_public_form / dme_submit_reg (as in 11_forms_update.sql, plus): when every seat is taken the
--     form now keeps a waiting list unless "Close the form" was chosen for the workshop (w.whenFull = 'close').
--     The waiting list takes w.waitMax people (12 if not set); after that the form refuses ('wait_full').
--     A seat that comes free is kept for the waiting list until the office chooses who moves up: someone
--     new gets a seat only while the free seats are more than the people waiting.
--   * dme_wsc_get / dme_wsc_set (as in 19_ws_confirm_poster.sql, plus): a link sent from the app carries its
--     end time (r.wscUntil; 2 days after sending unless the office chose another time). After that the page says the link has ended and answers
--     are refused ('expired'), except that someone who said "will attend" can still say they cannot come.
--     The app then moves those who did not confirm to Cancelled; the office chooses who moves up.
-- =====================================================================

create or replace function public.dme_public_form(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; held int; waiting int;
begin
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select count(*) filter (where r ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment')),
         count(*) filter (where r ->> 'status' = 'Waiting list')
    into held, waiting
    from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) r;
  return jsonb_build_object(
    'w', jsonb_build_object(
      'id', w -> 'id', 'title', w -> 'title', 'dept', w -> 'dept', 'month', w -> 'month', 'date', w -> 'date',
      'venue', w -> 'venue', 'fee', w -> 'fee', 'payMode', w -> 'payMode', 'payInfo', w -> 'payInfo',
      'holdHours', w -> 'holdHours', 'seats', w -> 'seats', 'regOpen', w -> 'regOpen', 'regDesc', w -> 'regDesc',
      'fbOpen', w -> 'fbOpen', 'stage', w -> 'stage', 'focal', w -> 'focal', 'director', w -> 'director',
      'returned', w -> 'returned', 'regClose', w -> 'regClose', 'whenFull', coalesce(w -> 'whenFull', '"wait"'::jsonb), 'waitMax', w -> 'waitMax',
      'rgq', case when p_kind = 'reg'  then w -> 'rgq' end,
      'fbq', case when p_kind = 'fb'   then w -> 'fbq' end,
      'pfq', case when p_kind = 'prop' then w -> 'pfq' end,
      'held', held, 'waiting', waiting),
    'faculty', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', data -> 'title', 'name', data -> 'name', 'spec', data -> 'spec') order by data ->> 'name'), '[]'::jsonb)
                  from dme_records where coll = 'faculty' and not deleted and coalesce((data ->> 'active')::boolean, true)),
    'specs', coalesce((select data from dme_records where coll = 'meta' and id = 'specs' and not deleted), '[]'::jsonb),
    'settings', coalesce((select data from dme_records where coll = 'meta' and id = 'settings' and not deleted), '{}'::jsonb));
end $$;


revoke all on function public.dme_public_form(text, text) from public;
grant execute on function public.dme_public_form(text, text) to anon, authenticated;

create or replace function public.dme_submit_reg(p_id text, p_answers jsonb, p_txn text default null, p_receipt text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; regs jsonb; pg jsonb; ppid text; held int; waiting int; wmax int; seats int; pay boolean; mode text; st text; r jsonb; nm text; pos int; hold text;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then
    return jsonb_build_object('error', 'invalid'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_id and not deleted for update;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  if not coalesce((w ->> 'regOpen')::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  if coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date then
    return jsonb_build_object('error', 'closed'); end if;
  -- closing date and time set by the DME office (Pakistan time); a date alone closes at the end of that day
  if coalesce(w ->> 'regClose', '') ~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
     and (case when length(w ->> 'regClose') = 10 then (w ->> 'regClose') || 'T23:59' else w ->> 'regClose' end)::timestamp
         <= (now() at time zone 'Asia/Karachi') then
    return jsonb_build_object('error', 'closed'); end if;
  regs := coalesce(w -> 'regs', '[]'::jsonb);
  -- an RIC PGT picked from the list: take the mobile and email on file when left blank
  ppid := nullif(p_answers ->> 'pid', '');
  if ppid is not null then
    select data into pg from dme_records where coll = 'pgts' and id = ppid and not deleted and data ->> 'reg' = 'Verified';
    if pg is null then p_answers := p_answers - 'pid'; ppid := null;
    else
      if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and x ->> 'pid' = ppid) then
        return jsonb_build_object('error', 'duplicate'); end if;
      if dme_digits(p_answers ->> 'mobile') = '' then p_answers := p_answers || jsonb_build_object('mobile', coalesce(nullif(pg ->> 'mobile', ''), pg ->> 'mobile2', '')); end if;
      if coalesce(p_answers ->> 'email', '') = '' and coalesce(pg ->> 'email', '') <> '' then p_answers := p_answers || jsonb_build_object('email', pg ->> 'email'); end if;
      p_answers := p_answers || jsonb_build_object('pgtCode', pg ->> 'code', 'spec', pg ->> 'spec', 'program', pg ->> 'program');
    end if;
  end if;
  -- said "I am a PGT at RIC" but did not pick a name from the list: refuse, so every PGT is linked to the register
  if coalesce(p_answers ->> 'ispgt', '') = 'Yes' and ppid is null then
    return jsonb_build_object('error', 'pick_pgt'); end if;
  p_answers := p_answers - 'ispgt';
  if exists (select 1 from jsonb_array_elements(regs) x where x ->> 'status' <> 'Cancelled' and (
        (dme_digits(p_answers ->> 'mobile') <> '' and dme_digits(x -> 'a' ->> 'mobile') = dme_digits(p_answers ->> 'mobile'))
     or (coalesce(p_answers ->> 'email', '') <> '' and lower(x -> 'a' ->> 'email') = lower(p_answers ->> 'email')))) then
    return jsonb_build_object('error', 'duplicate'); end if;
  if coalesce(p_txn, '') <> '' and exists (select 1 from jsonb_array_elements(regs) x where lower(x ->> 'txn') = lower(trim(p_txn))) then
    return jsonb_build_object('error', 'txn_used'); end if;
  select count(*) into held from jsonb_array_elements(regs) x where x ->> 'status' in ('Confirmed','Payment to verify','Awaiting payment');
  seats := coalesce((w ->> 'seats')::int, 0);
  mode := coalesce(w ->> 'payMode', 'free');
  pay := coalesce((w ->> 'fee')::numeric, 0) > 0 and mode <> 'free';
  -- all seats taken: a waiting list (the usual choice now) of waitMax places (12 unless set), then the form closes;
  -- "Close the form" chosen for this workshop closes it as soon as the seats are full
  if held >= seats and coalesce(w ->> 'whenFull', 'wait') = 'close' then
    return jsonb_build_object('error', 'full'); end if;
  select count(*) into waiting from jsonb_array_elements(regs) x where x ->> 'status' = 'Waiting list';
  wmax := case when coalesce(w ->> 'waitMax', '') ~ '^\d{1,4}$' then (w ->> 'waitMax')::int else 12 end;
  if held + waiting >= seats and waiting >= wmax then
    return jsonb_build_object('error', 'wait_full'); end if;
  -- a free seat is kept for the people already on the waiting list (the office chooses who moves up),
  -- so someone new gets a seat only while there are more free seats than people waiting
  if held + waiting < seats then
    if pay and mode = 'proof' and (length(coalesce(trim(p_txn), '')) < 5 or coalesce(p_receipt, '') = '') then
      return jsonb_build_object('error', 'payment_required'); end if;
    st := case when not pay then 'Confirmed' when coalesce(p_txn, '') <> '' then 'Payment to verify' else 'Awaiting payment' end;
  else
    st := 'Waiting list';
  end if;
  nm := coalesce(nullif(regexp_replace(p_answers ->> 'name', '^Other:?\s*', ''), ''), 'Participant');
  r := jsonb_build_object('id', dme_uid('RG'), 'at', dme_now(), 'a', p_answers - 'pid', 'paid', false, 'status', st);
  if ppid is not null then r := r || jsonb_build_object('pid', ppid); end if;
  if st <> 'Waiting list' and coalesce(p_txn, '') <> '' then r := r || jsonb_build_object('txn', trim(p_txn), 'receipt', 'receipt attached', 'receiptPath', p_receipt); end if;
  if st = 'Awaiting payment' then
    hold := to_char((clock_timestamp() + make_interval(hours => coalesce((w ->> 'holdHours')::int, 48))) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    r := r || jsonb_build_object('holdUntil', hold);
  end if;
  w := jsonb_set(w, '{regs}', regs || jsonb_build_array(r));
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Registered: ' || st)));
  if st = 'Confirmed' then w := jsonb_set(w, '{reg,registered}', to_jsonb(coalesce((w #>> '{reg,registered}')::int, 0) + 1), true); end if;
  update dme_records set data = w where coll = 'workshops' and id = p_id;
  select count(*) into pos from jsonb_array_elements(w -> 'regs') x where x ->> 'status' = 'Waiting list';
  return jsonb_build_object('status', st, 'position', case when st = 'Waiting list' then pos end, 'holdUntil', hold,
                            'title', w -> 'title', 'date', w -> 'date', 'fee', w -> 'fee', 'payInfo', w -> 'payInfo');
end $$;
revoke all on function public.dme_submit_reg(text, jsonb, text, text) from public;
grant execute on function public.dme_submit_reg(text, jsonb, text, text) to anon, authenticated;

create or replace function public.dme_wsc_get(p_wid text, p_rid text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; r jsonb; u text;
begin
  if length(coalesce(p_key, '')) < 8 then return jsonb_build_object('error', 'not_found'); end if;
  select data into w from dme_records where coll = 'workshops' and id = p_wid and not deleted;
  if w is null then return jsonb_build_object('error', 'not_found'); end if;
  select x into r from jsonb_array_elements(coalesce(w -> 'regs', '[]'::jsonb)) x where x ->> 'id' = p_rid and x ->> 'ck' = p_key;
  if r is null then return jsonb_build_object('error', 'not_found'); end if;
  u := case when coalesce(r ->> 'wscUntil', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then r ->> 'wscUntil' end;
  return jsonb_build_object('ok', true,
    'w', jsonb_build_object('id', w -> 'id', 'title', w -> 'title', 'date', w -> 'date', 'venue', w -> 'venue', 'dept', w -> 'dept',
                            'focal', w -> 'focal',
                            'past', coalesce(w ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (w ->> 'date')::date < (now() at time zone 'Asia/Karachi')::date),
    'r', jsonb_build_object('name', regexp_replace(coalesce(r -> 'a' ->> 'name', ''), '^Other:?\s*', ''), 'status', r -> 'status', 'rsvp', r -> 'rsvp',
                            'until', u, 'expired', u is not null and u::timestamptz < now()));
end $$;

create or replace function public.dme_wsc_set(p_wid text, p_rid text, p_key text, p_v text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w jsonb; r jsonb; i int; nm text; what text; u text;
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
  -- the link has ended: only "cannot attend" from someone who had said "will attend"
  u := case when coalesce(r ->> 'wscUntil', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then r ->> 'wscUntil' end;
  if u is not null and u::timestamptz < now() and not (r #>> '{rsvp,v}' = 'yes' and p_v = 'no') then
    return jsonb_build_object('error', 'expired'); end if;
  w := jsonb_set(w, array['regs', i::text, 'rsvp'],
                 jsonb_build_object('v', p_v, 'at', dme_now(), 'n', left(coalesce(trim(p_note), ''), 300)), true);
  nm := coalesce(nullif(regexp_replace(coalesce(r -> 'a' ->> 'name', ''), '^Other:?\s*', ''), ''), 'Participant');
  what := case p_v when 'yes' then 'will attend' when 'maybe' then 'not sure yet' else 'cannot attend' end;
  w := jsonb_set(w, '{log}', coalesce(w -> 'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dme_now(), 'by', nm, 'what', 'Attendance link: ' || what)));
  update dme_records set data = w where coll = 'workshops' and id = p_wid;
  return jsonb_build_object('ok', true, 'v', p_v);
end $$;

revoke all on function public.dme_wsc_get(text, text, text) from public;
revoke all on function public.dme_wsc_set(text, text, text, text, text) from public;
grant execute on function public.dme_wsc_get(text, text, text), public.dme_wsc_set(text, text, text, text, text) to anon, authenticated;
