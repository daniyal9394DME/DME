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
