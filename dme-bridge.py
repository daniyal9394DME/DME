#!/usr/bin/env python3
"""DME&T Office: biometric bridge.

Reads punches from the ZKTeco attendance machine on the office network and sends them
to the DME&T Office app every few minutes. Runs on one office computer that is always on
and on the same network as the machine.

Fingerprints stay on the machine. Only "machine number + date and time" is sent.

First time:
    1. Install Python 3 (python.org; tick "Add Python to PATH").
    2. In a Command Prompt:   py -m pip install pyzk
    3. In this folder:        py dme-bridge.py --setup
       (machine IP address, then the bridge key made in the app: Settings -> Biometric attendance)
    4. Check:                 py dme-bridge.py --test
    5. Run it:                double-click dme-bridge-start.bat (put a shortcut to it in the Startup folder)

Options:
    --setup   enter or change the settings (saved in dme-bridge.json next to this file)
    --test    connect to the machine and the app, and say what it finds; sends nothing
    --once    send new punches once, then stop
    (none)    keep running: send new punches every few minutes
"""
import datetime, json, os, sys, time, urllib.request, urllib.error, ssl, socket, traceback

VERSION = "1.0"
HERE = os.path.dirname(os.path.abspath(__file__))
CONF = os.path.join(HERE, "dme-bridge.json")
STATE = os.path.join(HERE, "dme-bridge-state.json")
LOG = os.path.join(HERE, "dme-bridge.log")
DEFAULTS = {"device_ip": "", "device_port": 4370, "device_password": 0, "app_url": "", "app_key": "",
            "bridge_key": "", "every_minutes": 5, "sync_clock": True, "label": socket.gethostname()}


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
                raise RuntimeError("the app did not accept the bridge key: make a new one in Settings -> Biometric attendance and run --setup")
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
        if test or state.get("users_sent") != today:
            try:
                users = [{"u": str(u.user_id).strip(), "n": (u.name or "").strip()} for u in conn.get_users() or []]
            except Exception:
                users = None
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
        res = rpc(cfg, "dme_bio_push", {"p_key": cfg["bridge_key"], "p_sn": sn, "p_rows": [], "p_info": {"test": True}})
        if isinstance(res, dict) and res.get("ok"):
            log("the app accepted the bridge key: everything is ready")
        else:
            log(f"the app did not accept the bridge key: {res}")
        return
    info = {"version": VERSION, "pc": cfg.get("label"), "ip": cfg["device_ip"], "stored": len(recs), "people": len(users) if users is not None else None, "drift": drift}
    added = send(cfg, sn, rows, users, info)
    if recs:
        state["last"] = max(a.timestamp for a in recs).strftime("%Y-%m-%d %H:%M:%S")
    if users is not None:
        state["users_sent"] = today
    save(STATE, state)
    log(f"sent {len(rows)} punches ({added} new)" if rows else "no new punches")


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
    print("\nThe next three come from the app: Settings -> Biometric attendance -> Make a bridge key.")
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
    if "--once" in args:
        try:
            cycle(cfg, state)
        except Exception as e:
            log(f"problem: {e}")
            return 1
        return 0
    log(f"bridge {VERSION} started: machine {cfg['device_ip']}, every {cfg['every_minutes']} minutes. Leave this window open (minimise it).")
    while True:
        try:
            cycle(cfg, state)
        except Exception as e:
            log(f"problem: {e}")
            if "--debug" in args:
                traceback.print_exc()
        time.sleep(max(1, int(cfg.get("every_minutes") or 5)) * 60)


if __name__ == "__main__":
    sys.exit(main() or 0)
