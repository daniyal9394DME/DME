#!/usr/bin/env python3
"""DME&T Office: biometric bridge.

Reads punches from the ZKTeco attendance machine on the office network and sends them
to the DME&T Office app every few minutes. Runs on one office computer that is always on
and on the same network as the machine.

Fingerprints stay on the machine. Only "machine number + date and time" is sent, and (bridge 1.5) how many
fingers each machine number has, so the app can show who still needs to enrol.
It also puts each PGT's machine number and name (with a short specialty tag) on the machine,
so staff only have to register the fingerprints there. It never deletes anyone from the
machine and never touches fingerprints, admins, or numbers the app does not list.

First time:
    1. Install Python 3 (python.org; tick "Add Python to PATH").
    2. In a Command Prompt:   py -m pip install pyzk
    3. In this folder:        py dme-bridge.py --setup
       (or use the settings file from the app: Fingerprint machine -> Office computer -> Settings file)
    4. Check:                 py dme-bridge.py --test
    5. Run it:                double-click dme-bridge-start.bat (put a shortcut to it in the Startup folder)

Options:
    --setup   enter or change the settings (saved in dme-bridge.json next to this file)
    --test    connect to the machine and the app, and say what it finds; sends nothing
    --once    send new punches once, then stop
    --requests  carry out the requests waiting in the app once, then stop
    (none)    keep running: send new punches every few minutes

How often (bridge 1.4; can be changed in dme-bridge.json):
    every 15 seconds   asks the app for requests made on the Fingerprint machine page ("Check now", restart...).
                       This does not touch the machine.
    every 60 seconds   asks the machine only how many punches and people it holds (a very small request);
                       the full list is read only when that number has changed.
    every 5 minutes    a full round anyway (names from the app, the clock).
    Bridge 1.5: the list of fingerprints is read only when the machine's number of fingerprints has changed
    (or once a day), and only the number of fingers per machine number goes to the app.
"""
import datetime, json, os, sys, time, urllib.request, urllib.error, ssl, socket, traceback

VERSION = "1.5"
HERE = os.path.dirname(os.path.abspath(__file__))
CONF = os.path.join(HERE, "dme-bridge.json")
STATE = os.path.join(HERE, "dme-bridge-state.json")
LOG = os.path.join(HERE, "dme-bridge.log")
DEFAULTS = {"device_ip": "", "device_port": 4370, "device_password": 0, "app_url": "", "app_key": "",
            "bridge_key": "", "every_minutes": 5, "sync_clock": True, "sync_names": True, "label": socket.gethostname(),
            "ask_seconds": 15, "quick_seconds": 60}


def log(msg):
    line = f"{datetime.datetime.now():%Y-%m-%d %H:%M:%S}  {msg}"
    print(line, flush=True)
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > 1_000_000:
            os.replace(LOG, LOG + ".old")
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return {**default, **json.load(f)}
    except (OSError, ValueError):
        return dict(default)


def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


# ---------- the app (Supabase) ----------
KEY_MSG = ("the app did not accept the bridge key: this settings file is no longer in use. In the app open "
           "Fingerprint machine -> Office computer -> Settings file -> Download the settings file again, put the new "
           "dme-bridge.json in this folder (replace the old one) and start the bridge again")


def rpc(cfg, name, body):
    url = cfg["app_url"].rstrip("/") + "/rest/v1/rpc/" + name
    key = cfg["app_key"]
    headers = {"apikey": key, "Content-Type": "application/json"}
    if key.startswith("eyJ"):  # older keys are also sent as a token
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60, context=ssl.create_default_context()) as r:
            return json.loads(r.read().decode("utf-8") or "null")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"the app answered {e.code}: {e.read().decode('utf-8', 'replace')[:300]}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"could not reach the app ({e.reason}); check the internet connection")


def send(cfg, sn, rows, users=None, info=None):
    added = 0
    for i in range(0, max(len(rows), 1), 2000):
        part = rows[i:i + 2000]
        if not part and users is None and info is None:
            break
        res = rpc(cfg, "dme_bio_push", {"p_key": cfg["bridge_key"], "p_sn": sn, "p_rows": part,
                                        "p_users": users if i == 0 else None, "p_info": info if i == 0 else None})
        if not isinstance(res, dict) or res.get("error"):
            err = (res or {}).get("error") if isinstance(res, dict) else res
            if err == "bad_key":
                raise RuntimeError(KEY_MSG)
            raise RuntimeError(f"the app refused the punches: {err}")
        added += int(res.get("added") or 0)
    return added


# ---------- the machine ----------
def machine(cfg):
    try:
        from zk import ZK  # pip install pyzk
    except ImportError:
        raise RuntimeError("the pyzk package is missing: run   py -m pip install pyzk")
    try:
        zk = ZK(cfg["device_ip"], port=int(cfg["device_port"]), timeout=20, password=int(cfg["device_password"] or 0), ommit_ping=True)
        return zk.connect()
    except Exception as e:
        raise RuntimeError(f"could not connect to the machine at {cfg['device_ip']}:{cfg['device_port']} ({e}). "
                           "Check that it is switched on, its network cable, and its IP address (Menu -> Comm. -> Ethernet)")


def name_limit(conn):
    # older machines keep 8 letters of a name, newer ones 24
    return 8 if getattr(conn, "user_packet_size", 72) == 28 else 24


def plan_names(raw_users, roster, limit):
    """What to change on the machine: [(uid, user_id, name, existing_user_or_None)]"""
    by = {str(u.user_id).strip(): u for u in raw_users}
    next_uid = max([int(u.uid) for u in raw_users] or [0])
    out = []
    for r in roster:
        uid_s = str(r.get("u", "")).strip()
        name = "".join(ch for ch in str(r.get("n", "")) if 32 <= ord(ch) < 127).strip()[:limit]
        if not uid_s.isdigit() or not name:
            continue
        u = by.get(uid_s)
        if u is None:
            next_uid += 1
            out.append((next_uid, uid_s, name, None))
        elif (u.name or "").strip() != name:
            out.append((u.uid, uid_s, name, u))
    return out


def write_names(conn, changes):
    """Writes each person on their own, so one the machine refuses does not stop the others.
    Returns (number written, [(user_id, reason)] refused)."""
    if not changes:
        return 0, []
    done, failed = 0, []
    conn.disable_device()
    try:
        for uid, uid_s, name, u in changes:
            try:
                if u is not None:  # keep everything else exactly as it is: rights, password, card, fingerprints
                    conn.set_user(uid=u.uid, name=name, privilege=u.privilege, password=u.password or "",
                                  group_id=u.group_id or "", user_id=u.user_id, card=u.card or 0)
                else:
                    conn.set_user(uid=uid, name=name, privilege=0, password="", group_id="", user_id=uid_s, card=0)
                done += 1
            except Exception as e:
                failed.append((uid_s, str(e)[:120] or e.__class__.__name__))
    finally:
        try:
            conn.enable_device()
        except Exception:
            pass
    return done, failed


def check_names(conn, plan, roster, limit, failed):
    """Reads the machine's list again after writing, so only names the machine really kept are counted.
    Returns (users now or None, [changes still needed], [numbers the machine accepted but did not keep])."""
    try:
        now = conn.get_users() or []
    except Exception:
        return None, None, []
    left = plan_names(now, roster, limit)
    bad = {u for u, _ in failed}
    ids = {c[1] for c in left}
    return now, left, [c[1] for c in plan if c[1] in ids and c[1] not in bad]


def add_by_template(conn, changes):
    """Second way to add a new person (no fingerprints yet), for machines that answer the first way but do not keep it.
    Never used for people already on the machine, so their fingerprints are never touched."""
    try:
        from zk.user import User
    except Exception:
        return 0
    done = 0
    conn.disable_device()
    try:
        for uid, uid_s, name, u in changes:
            if u is not None:
                continue
            try:
                conn.save_user_template(User(uid, name, 0, "", "", uid_s, 0), [])
                done += 1
            except Exception as e:
                log(f"machine: second way to add number {uid_s} failed: {str(e)[:120]}")
    finally:
        try:
            conn.enable_device()
        except Exception:
            pass
    return done


def punch_rows(records, since):
    out = []
    for a in records:
        t = a.timestamp
        if since and t < since:
            continue
        out.append({"u": str(a.user_id).strip(), "t": t.strftime("%Y-%m-%d %H:%M:%S"), "s": int(a.status or 0), "v": int(a.punch or 0)})
    return out


def cycle(cfg, state, test=False):
    conn = machine(cfg)
    try:
        try:
            sn = (conn.get_serialnumber() or "").strip()
        except Exception:
            sn = ""
        recs = conn.get_attendance() or []
        users = None
        today = datetime.date.today().isoformat()
        try:
            raw_users = conn.get_users() or []
        except Exception:
            raw_users = None
        # names from the app onto the machine (only if the machine's list was read, so nothing is overwritten by guess)
        named, plan, failed, nameerr, roster_n, pending, notkept = None, [], [], None, None, 0, []
        if not cfg.get("sync_names", True):
            nameerr = "switched off in the bridge settings (sync_names)"
        elif raw_users is None:
            nameerr = "the machine did not give its list of people"
        else:
            try:
                ro = rpc(cfg, "dme_bio_roster", {"p_key": cfg["bridge_key"]})
                if isinstance(ro, dict) and ro.get("error") == "bad_key":
                    raise RuntimeError(KEY_MSG)
                if isinstance(ro, dict) and isinstance(ro.get("list"), list):
                    roster_n = len(ro["list"])
                    limit = name_limit(conn)
                    plan = plan_names(raw_users, ro["list"], limit)
                    pending = len(plan)
                    if plan and not test:
                        wrote, failed = write_names(conn, plan)
                        now, left, notkept = check_names(conn, plan, ro["list"], limit, failed)
                        if notkept and any(c[3] is None for c in plan if c[1] in notkept):
                            if add_by_template(conn, [c for c in plan if c[1] in notkept]):
                                now, left, notkept = check_names(conn, plan, ro["list"], limit, failed)
                        if now is None:  # could not read the list again: trust what the machine answered
                            named, pending = wrote, len(plan) - wrote
                        else:
                            raw_users = now  # the app sees the machine's list as it is now
                            ids = {c[1] for c in left}
                            named, pending = sum(1 for c in plan if c[1] not in ids), len(left)
                        if named:
                            ok = [c for c in plan if c[1] not in {c2[1] for c2 in (left or [])}] if now is not None else plan
                            log(f"machine: {sum(1 for c in ok if c[3] is None)} added, {sum(1 for c in ok if c[3] is not None)} names corrected")
                        for uid_s, why in failed:
                            log(f"machine refused number {uid_s}: {why}")
                        if notkept:
                            log(f"machine answered but did not keep number{'s' if len(notkept) > 1 else ''} {', '.join(notkept)}")
                else:
                    nameerr = f"the app did not give the list of names ({str(ro)[:120]})"
            except Exception as e:
                if "did not accept" in str(e):
                    raise
                nameerr = str(e)[:200] or e.__class__.__name__
            if nameerr and state.get("names_warned") != today:
                log(f"names not sent to the machine: {nameerr}")
                state["names_warned"] = today
        # the machine's list goes to the app every round, so the app always shows what is on the machine now
        if raw_users is not None:
            users = [{"u": str(u.user_id).strip(), "n": (u.name or "").strip()} for u in raw_users]
        # bridge 1.5: how many fingers each number has, read only when the machine's fingerprint count changed (or daily)
        fps, fp_n = None, None
        try:
            conn.read_sizes()
            fp_n = int(getattr(conn, "fingers", 0) or 0)
        except Exception:
            fp_n = None
        if raw_users is not None and not test and (fp_n is None or fp_n != state.get("fp_n") or state.get("fp_day") != today):
            try:
                tm = conn.get_templates() or []
                slot = {}
                for u in raw_users:
                    slot[getattr(u, "uid", None)] = str(u.user_id).strip()
                cnt = {}
                for t in tm:
                    if getattr(t, "valid", 1) in (0, False):
                        continue
                    no = slot.get(getattr(t, "uid", None))
                    if no:
                        cnt[no] = cnt.get(no, 0) + 1
                fps = [{"u": str(u.user_id).strip(), "f": cnt.get(str(u.user_id).strip(), 0)} for u in raw_users]
            except Exception as e:
                if state.get("fp_warned") != today:
                    log(f"could not read the list of fingerprints: {str(e)[:150] or e.__class__.__name__}")
                    state["fp_warned"] = today
        # the machine's clock: put it right once a day if it is more than 2 minutes out
        drift = None
        try:
            mt = conn.get_time()
            drift = int((mt - datetime.datetime.now()).total_seconds())
            if cfg.get("sync_clock") and not test and abs(drift) > 120 and state.get("clock_set") != today:
                conn.set_time(datetime.datetime.now())
                state["clock_set"] = today
                log(f"machine clock was {drift} seconds out; set to this computer's time")
        except Exception:
            pass
    finally:
        try:
            conn.disconnect()
        except Exception:
            pass
    # send what is new, with a day's overlap (the app ignores punches it already has)
    since = None
    if state.get("last"):
        since = datetime.datetime.strptime(state["last"], "%Y-%m-%d %H:%M:%S") - datetime.timedelta(days=1)
    rows = punch_rows(recs, since)
    if test:
        log(f"machine {sn or '(no serial no.)'}: {len(recs)} punches stored, {len(users or [])} people enrolled, clock {drift if drift is not None else '?'} s out")
        log(f"names from the app: {sum(1 for c in plan if c[3] is None)} to add, {sum(1 for c in plan if c[3] is not None)} to correct (nothing is changed by --test)")
        res = rpc(cfg, "dme_bio_push", {"p_key": cfg["bridge_key"], "p_sn": sn, "p_rows": [], "p_info": {"test": True}})
        if isinstance(res, dict) and res.get("ok"):
            log("the app accepted the bridge key: everything is ready")
        else:
            log(f"the app did not accept the bridge key: {res}")
        return
    info = {"version": VERSION, "pc": cfg.get("label"), "ip": cfg["device_ip"], "stored": len(recs), "people": len(raw_users) if raw_users is not None else None,
            "drift": drift, "named": named, "namelen": name_limit(conn), "pending": pending, "notkept": notkept[:20],
            "roster": roster_n, "nameerr": nameerr, "refused": [[u, w[:80]] for u, w in failed[:10]],
            "fingers": fp_n}
    added = send(cfg, sn, rows, users, info)
    if users is not None:  # the app forgets numbers no longer on the machine (needs 20_bio_machine_requests.sql)
        try:
            rpc(cfg, "dme_bio_user_keep", {"p_key": cfg["bridge_key"], "p_sn": sn, "p_uids": [u["u"] for u in users]})
        except Exception:
            pass
    if fps is not None:  # needs 22_bio_fingerprints.sql; until then the app simply does not show it
        try:
            r = rpc(cfg, "dme_bio_fp", {"p_key": cfg["bridge_key"], "p_sn": sn, "p_list": fps})
            if isinstance(r, dict) and r.get("ok"):
                state["fp_n"], state["fp_day"] = fp_n, today
                log(f"fingerprints: {sum(1 for x in fps if x['f'])} of {len(fps)} numbers have one")
        except Exception:
            pass
    state["q"] = [len(recs), len(raw_users) if raw_users is not None else None, fp_n]
    if recs:
        state["last"] = max(a.timestamp for a in recs).strftime("%Y-%m-%d %H:%M:%S")
    if users is not None:
        state["users_sent"] = today
    save(STATE, state)
    log(f"sent {len(rows)} punches ({added} new)" if rows else "no new punches")
    return {"punches": len(rows), "new": added, "stored": len(recs), "people": info["people"], "pending": pending,
            "notkept": notkept[:20], "refused": info["refused"], "nameerr": nameerr}


# ---------- bridge 1.4: a light look at the machine, and requests from the app ----------
def quick_changed(cfg, state):
    """Asks the machine only how many punches and people it holds. True when that changed since the last round."""
    conn = machine(cfg)
    try:
        conn.read_sizes()
        now = [int(getattr(conn, "records", 0) or 0), int(getattr(conn, "users", 0) or 0), int(getattr(conn, "fingers", 0) or 0)]
    finally:
        try:
            conn.disconnect()
        except Exception:
            pass
    before = (state.get("q") or []) + [None, None, None]
    return now[0] != before[0] or (before[1] is not None and now[1] != before[1]) or (before[2] is not None and now[2] != before[2])


def find_user(conn, no):
    for u in conn.get_users() or []:
        if str(u.user_id).strip() == str(no).strip():
            return u
    return None


def on_roster(cfg, no):
    ro = rpc(cfg, "dme_bio_roster", {"p_key": cfg["bridge_key"]})
    return isinstance(ro, dict) and any(str(r.get("u", "")).strip() == str(no).strip() for r in ro.get("list") or [])


def run_request(cfg, state, c):
    """Carries out one request from the app. Returns (ok, result)."""
    kind, arg = c.get("kind"), c.get("arg") or {}
    no = str(arg.get("no", "")).strip()
    if kind == "check":
        return True, cycle(cfg, state)
    conn = machine(cfg)
    try:
        if kind == "info":
            conn.read_sizes()
            out = {"users": conn.users, "users_cap": conn.users_cap, "fingers": conn.fingers, "fingers_cap": conn.fingers_cap,
                   "records": conn.records, "rec_cap": conn.rec_cap, "faces": getattr(conn, "faces", 0), "namelen": name_limit(conn)}
            for k, f in (("serial", "get_serialnumber"), ("firmware", "get_firmware_version"), ("platform", "get_platform"),
                         ("name", "get_device_name"), ("mac", "get_mac")):
                try:
                    out[k] = str(getattr(conn, f)() or "").strip()
                except Exception:
                    pass
            try:
                t = conn.get_time()
                out["clock"] = t.strftime("%Y-%m-%d %H:%M:%S")
                out["drift"] = int((t - datetime.datetime.now()).total_seconds())
            except Exception:
                pass
            try:
                out["admins"] = [str(u.user_id).strip() for u in conn.get_users() or [] if int(u.privilege or 0) >= 14]
            except Exception:
                pass
            return True, out
        if kind == "time":
            before = None
            try:
                before = int((conn.get_time() - datetime.datetime.now()).total_seconds())
            except Exception:
                pass
            conn.set_time(datetime.datetime.now())
            return True, {"drift": before}
        if kind == "restart":
            conn.restart()
            return True, {}
        if kind == "remove":
            if on_roster(cfg, no):
                return False, {"why": f"number {no} is still given to someone in the app: take it off them first"}
            u = find_user(conn, no)
            if u is None:
                return False, {"why": f"number {no} is not on the machine"}
            conn.delete_user(uid=u.uid)
            return True, {"no": no, "name": (u.name or "").strip()}
        if kind == "admin":
            u = find_user(conn, no)
            if u is None:
                return False, {"why": f"number {no} is not on the machine"}
            on = bool(arg.get("on"))
            if not on:
                admins = [x for x in conn.get_users() or [] if int(x.privilege or 0) >= 14]
                if len(admins) <= 1 and int(u.privilege or 0) >= 14:
                    return False, {"why": "this is the only admin on the machine; make someone else admin first, or anyone could open the machine's menu"}
            conn.set_user(uid=u.uid, name=u.name or "", privilege=14 if on else 0, password=u.password or "",
                          group_id=u.group_id or "", user_id=u.user_id, card=u.card or 0)
            return True, {"no": no, "on": on}
        if kind == "clear":
            # every punch on the machine goes to the app first; only then is the machine's list emptied.
            # The machine is paused meanwhile, so no punch can be made between reading and emptying.
            sn = ""
            try:
                sn = (conn.get_serialnumber() or "").strip()
            except Exception:
                pass
            conn.disable_device()
            try:
                recs = conn.get_attendance() or []
                send(cfg, sn, punch_rows(recs, None))
                conn.clear_attendance()
            finally:
                try:
                    conn.enable_device()
                except Exception:
                    pass
            state["q"] = [0, (state.get("q") or [None, None])[1]]
            save(STATE, state)
            return True, {"cleared": len(recs)}
        if kind == "enrol":
            u = find_user(conn, no)
            if u is None:
                return False, {"why": f"number {no} is not on the machine yet: add the person in the app first"}
            fid = int(arg.get("finger") or 0)
            if not 0 <= fid <= 9:
                fid = 0
            if not hasattr(conn, "enroll_user"):
                return False, {"why": "this version of pyzk cannot start enrolment"}
            ok = conn.enroll_user(uid=u.uid, temp_id=fid, user_id=u.user_id)
            return bool(ok), ({"no": no, "finger": fid} if ok else {"why": "the machine did not finish enrolment (finger not placed three times in time, or the machine does not allow enrolment from outside)"})
        return False, {"why": f"unknown request {kind}"}
    finally:
        try:
            conn.disconnect()
        except Exception:
            pass


REQ_LABEL = {"check": "check now", "info": "machine information", "time": "set the clock", "restart": "restart",
             "remove": "remove number", "admin": "admin rights", "clear": "clear old punches", "enrol": "start enrolment"}


def ask_requests(cfg, state):
    """Asks the app for requests (this does not touch the machine) and carries them out one by one.
    Returns True if a full round was done."""
    res = rpc(cfg, "dme_bio_cmd_next", {"p_key": cfg["bridge_key"], "p_ver": VERSION})
    if isinstance(res, dict) and res.get("error") == "bad_key":
        raise RuntimeError(KEY_MSG)
    if not isinstance(res, dict) or res.get("error"):
        raise RuntimeError(f"the app did not give the requests: {res}")
    full = False
    for c in res.get("list") or []:
        what = REQ_LABEL.get(c.get("kind"), c.get("kind")) + (f" {c['arg'].get('no')}" if isinstance(c.get("arg"), dict) and c["arg"].get("no") else "")
        log(f"request from the app: {what}")
        try:
            ok, out = run_request(cfg, state, c)
        except Exception as e:
            ok, out = False, {"why": str(e)[:300] or e.__class__.__name__}
        if c.get("kind") == "check" and ok:
            full = True
        log(f"  {'done' if ok else 'not done: ' + str((out or {}).get('why', ''))}")
        try:
            rpc(cfg, "dme_bio_cmd_done", {"p_key": cfg["bridge_key"], "p_id": c["id"], "p_ok": ok, "p_result": out})
        except Exception as e:
            log(f"  could not tell the app: {e}")
    return full


def setup():
    cfg = load(CONF, DEFAULTS)
    print("DME&T Office: biometric bridge set-up. Press Enter to keep the value in [brackets].\n")
    def ask(k, q):
        v = input(f"{q} [{cfg.get(k)}]: ").strip()
        if v:
            cfg[k] = int(v) if isinstance(DEFAULTS[k], int) and not isinstance(DEFAULTS[k], bool) and v.isdigit() else v
    ask("device_ip", "Machine IP address (on the machine: Menu -> Comm. -> Ethernet)")
    ask("device_port", "Machine port (usually 4370)")
    ask("device_password", "Machine communication password (Comm Key; usually 0)")
    print("\nThe next three come from the app (Fingerprint machine -> Office computer). Easier: download the settings file there.")
    ask("app_url", "App address (https://....supabase.co)")
    ask("app_key", "App public key")
    ask("bridge_key", "Bridge key")
    ask("every_minutes", "Send every how many minutes")
    save(CONF, cfg)
    print(f"\nSaved in {CONF}. Now run:  py dme-bridge.py --test")


def main():
    args = sys.argv[1:]
    if "--setup" in args:
        return setup()
    cfg = load(CONF, DEFAULTS)
    missing = [k for k in ("device_ip", "app_url", "app_key", "bridge_key") if not cfg.get(k)]
    if missing:
        print("Not set up yet. Run:  py dme-bridge.py --setup")
        return 1
    state = load(STATE, {})
    if "--test" in args:
        try:
            cycle(cfg, state, test=True)
        except Exception as e:
            log(f"problem: {e}")
            return 1
        return 0
    if "--requests" in args:  # carry out the requests waiting in the app once, then stop
        try:
            ask_requests(cfg, state)
        except Exception as e:
            log(f"problem: {e}")
            return 1
        return 0
    if "--quick" in args:  # the light look at the machine once (a full round only if something changed)
        try:
            if quick_changed(cfg, state):
                log("the machine has new punches or people: reading them")
                cycle(cfg, state)
            else:
                log("nothing new on the machine")
        except Exception as e:
            log(f"problem: {e}")
            return 1
        return 0
    if "--once" in args:
        try:
            cycle(cfg, state)
        except Exception as e:
            log(f"problem: {e}")
            return 1
        return 0
    every = max(1, int(cfg.get("every_minutes") or 5)) * 60
    ask_s = int(cfg.get("ask_seconds") or 0)
    quick_s = int(cfg.get("quick_seconds") or 0)
    log(f"bridge {VERSION} started: machine {cfg['device_ip']}; requests from the app every {ask_s or '-'} s, "
        f"a look at the machine every {quick_s or '-'} s, a full round every {every // 60} minutes. Leave this window open (minimise it).")
    next_full = next_quick = next_ask = 0.0
    ask_off_until, quick_warned = 0.0, 0.0
    try:
        conf_at = os.path.getmtime(CONF)
    except OSError:
        conf_at = 0
    while True:
        now = time.time()
        # a new settings file put in the folder is used at once (no need to restart)
        try:
            m = os.path.getmtime(CONF)
            if m != conf_at:
                conf_at = m
                new = load(CONF, DEFAULTS)
                if all(new.get(k) for k in ("device_ip", "app_url", "app_key", "bridge_key")):
                    cfg = new
                    log(f"new settings file found: using it (machine {cfg['device_ip']})")
                    next_ask = next_full = 0.0
                    ask_off_until = 0.0
        except OSError:
            pass
        if ask_s and now >= next_ask and now >= ask_off_until:
            next_ask = now + max(5, ask_s)
            try:
                if ask_requests(cfg, state):
                    next_full = time.time() + every
                    next_quick = time.time() + max(15, quick_s)
            except Exception as e:
                msg = str(e)
                if "PGRST202" in msg or "404" in msg or "dme_bio_cmd_next" in msg:
                    log("requests from the app are not set up yet (run 20_bio_machine_requests.sql in Supabase); trying again in an hour")
                    ask_off_until = now + 3600
                elif msg == KEY_MSG:
                    log(f"problem: {e}")
                    ask_off_until = now + 600
                    next_full = max(next_full, now + 600)
                else:
                    log(f"problem asking the app for requests: {e}")
                    ask_off_until = now + 60
        now = time.time()
        if now >= next_full:
            try:
                cycle(cfg, state)
            except Exception as e:
                log(f"problem: {e}")
                if "--debug" in args:
                    traceback.print_exc()
            next_full = time.time() + every
            next_quick = time.time() + max(15, quick_s)
        elif quick_s and now >= next_quick:
            next_quick = now + max(15, quick_s)
            try:
                if quick_changed(cfg, state):
                    cycle(cfg, state)
                    next_full = time.time() + every
            except Exception as e:
                if now - quick_warned > 600:
                    log(f"problem: {e}")
                    quick_warned = now
        time.sleep(1)

if __name__ == "__main__":
    sys.exit(main() or 0)
