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
