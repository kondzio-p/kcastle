#!/usr/bin/env python3
"""KCastle agent: watches a Linux server and reports attacks to KCastle.

Sources (each optional):
  * systemd journal: SSH logins (sshd) and probes of closed ports ([UFW BLOCK] lines, or an iptables LOG rule the agent adds)
  * fail2ban: bans and unbans from fail2ban.log, the current ban list and ban/unban commands from the panel
  * reverse proxy access logs (Nginx Proxy Manager format, or the nginx "combined" format)

Only the Python standard library is used. Configuration comes from environment variables, see agent/.env.example.
"""

import glob
import ipaddress
import json
import os
import pickle
import re
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

VERSION = "0.1.0"
URL = os.environ.get("KCASTLE_URL", "http://127.0.0.1:8300").rstrip("/")
KEY = os.environ.get("KCASTLE_AGENT_KEY", "")
STATE_DIR = os.environ.get("STATE_DIR", "/state")
JOURNAL_DIR = os.environ.get("JOURNAL_DIR", "/host/log/journal")
SSH_UNIT = os.environ.get("SSH_UNIT", "ssh.service")
ACCESS_LOGS = [p for p in os.environ.get("ACCESS_LOGS", "/npm-logs/*access.log").split(",") if p.strip()]
F2B_LOG = os.environ.get("F2B_LOG", "/host/log/fail2ban.log")
F2B_SOCKET = os.environ.get("F2B_SOCKET", "/run/fail2ban/fail2ban.sock")
PORT_PREFIX = "kcastle-port: "
PROBE_PORTS = os.environ.get("PROBE_PORTS", "22,23,25,445,1433,3306,3389,5432,5900,6379,9200,11211,27017")
MANAGE_FIREWALL = os.environ.get("MANAGE_FIREWALL", "false") == "true"
BACKFILL = os.environ.get("BACKFILL", "-24h")
HOSTNAME = os.environ.get("AGENT_HOSTNAME") or socket.gethostname()

stop = threading.Event()
queue = []
queue_lock = threading.Lock()
MAX_QUEUE = 50_000


def log(*args):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *args, flush=True)


def valid_ip(value):
    try:
        return str(ipaddress.ip_address(value.strip("[]")))
    except (ValueError, AttributeError):
        return None


def iso(ts):
    return ts.astimezone(timezone.utc).isoformat(timespec="seconds")


def emit(event):
    with queue_lock:
        if len(queue) >= MAX_QUEUE:
            del queue[: len(queue) // 10]
        queue.append({k: v for k, v in event.items() if v is not None})


def post(path, body, timeout=15):
    req = urllib.request.Request(
        URL + path,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "User-Agent": f"kcastle-agent/{VERSION}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read() or b"{}")


# ------------------------------------------------------------------ state (file offsets, journal cursor)

state_lock = threading.Lock()
STATE_FILE = os.path.join(STATE_DIR, "state.json")


def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


state = load_state()


def save_state():
    with state_lock:
        tmp = STATE_FILE + ".tmp"
        with open(tmp, "w") as f:
            json.dump(state, f)
        os.replace(tmp, STATE_FILE)


# ------------------------------------------------------------------ SSH and port probes from the journal

SSH_PATTERNS = [
    ("invalid_user", re.compile(r"^Invalid user (?P<user>\S*) from (?P<ip>\S+) port \d+")),
    ("failed", re.compile(r"^Failed \S+ for (?!invalid user )(?P<user>\S+) from (?P<ip>\S+) port \d+")),
    ("failed", re.compile(r"^Connection (?:closed|reset) by authenticating user (?P<user>\S+) (?P<ip>\S+) port \d+ \[preauth\]")),
    ("accepted", re.compile(r"^Accepted (?P<method>\S+) for (?P<user>\S+) from (?P<ip>\S+) port \d+")),
    ("preauth", re.compile(r"^(?:Connection (?:closed|reset) by|Timeout before authentication for|banner exchange: Connection from|Unable to negotiate with) (?P<ip>[0-9a-fA-F:.]+)(?: port \d+)?")),
]
PORT_RE = re.compile(r"SRC=(?P<ip>\S+) .*?PROTO=(?P<proto>\S+).*? DPT=(?P<port>\d+)")
recent_failed = {}


def parse_ssh(message, at):
    for kind, rx in SSH_PATTERNS:
        m = rx.search(message)
        if not m:
            continue
        ip = valid_ip(m.group("ip"))
        if not ip:
            return
        user = m.groupdict().get("user")
        if kind == "failed" and message.startswith("Connection"):
            # sshd logs "Failed password" and then "Connection closed by authenticating user": count it once.
            if time.time() - recent_failed.get((ip, user), 0) < 30:
                return
        if kind == "failed":
            recent_failed[(ip, user)] = time.time()
            if len(recent_failed) > 5000:
                recent_failed.clear()
        emit({"source": "ssh", "kind": kind, "at": iso(at), "ip": ip, "username": user, "port": None, "detail": m.groupdict().get("method")})
        return


def parse_kernel(message, at):
    # UFW already logs every blocked connection; the agent's own LOG rule is only needed without UFW.
    if PORT_PREFIX not in message and "[UFW BLOCK]" not in message:
        return
    m = PORT_RE.search(message)
    if not m:
        return
    ip = valid_ip(m.group("ip"))
    if ip:
        emit({"source": "port", "kind": "probe", "at": iso(at), "ip": ip, "port": int(m.group("port")), "detail": m.group("proto")})


def journal_loop():
    if not os.path.isdir(JOURNAL_DIR):
        log("journal: no", JOURNAL_DIR, "- SSH and port probes are off")
        return
    while not stop.is_set():
        cmd = ["journalctl", "-D", JOURNAL_DIR, "-f", "-o", "json", "--no-pager", f"_SYSTEMD_UNIT={SSH_UNIT}", "+", "_TRANSPORT=kernel"]
        cursor = state.get("journal_cursor")
        cmd += [f"--after-cursor={cursor}"] if cursor else [f"--since={BACKFILL}"]
        log("journal: reading", "from cursor" if cursor else f"since {BACKFILL}")
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        seen = 0
        for line in proc.stdout:
            if stop.is_set():
                break
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            message = entry.get("MESSAGE")
            if isinstance(message, list):  # journald sends non-UTF-8 text as a byte list
                message = bytes(message).decode("utf-8", "replace")
            if not isinstance(message, str):
                continue
            at = datetime.fromtimestamp(int(entry.get("__REALTIME_TIMESTAMP", time.time() * 1e6)) / 1e6, timezone.utc)
            if entry.get("_TRANSPORT") == "kernel":
                parse_kernel(message, at)
            else:
                parse_ssh(message, at)
            state["journal_cursor"] = entry.get("__CURSOR")
            seen += 1
            if seen % 200 == 0:
                save_state()
        proc.kill()
        save_state()
        stop.wait(5)


# ------------------------------------------------------------------ log files (access logs, fail2ban.log)

NPM_RE = re.compile(
    r'^\[(?P<ts>[^\]]+)\] (?:\S+ )*?(?P<status>\d{3}) - (?P<method>\S+) \S+ (?P<host>\S+) "(?P<path>[^"]*)" '
    r'\[Client (?P<ip>[^\]]+)\].*?"(?P<ua>[^"]*)" "[^"]*"\s*$'
)
COMBINED_RE = re.compile(
    r'^(?P<ip>\S+) \S+ \S+ \[(?P<ts>[^\]]+)\] "(?P<method>\S+) (?P<path>\S+)[^"]*" (?P<status>\d{3}) \S+ "[^"]*" "(?P<ua>[^"]*)"'
)
F2B_RE = re.compile(r"^(?P<ts>\d{4}-\d\d-\d\d \d\d:\d\d:\d\d),\d+ fail2ban\.actions\s+\[\d+\]: NOTICE\s+\[(?P<jail>[^\]]+)\] (?P<action>Ban|Unban) (?P<ip>\S+)")


def parse_access(line, default_host):
    m = NPM_RE.match(line) or COMBINED_RE.match(line)
    if not m:
        return
    ip = valid_ip(m.group("ip"))
    if not ip:
        return
    try:
        at = datetime.strptime(m.group("ts"), "%d/%b/%Y:%H:%M:%S %z")
    except ValueError:
        at = datetime.now(timezone.utc)
    host = m.groupdict().get("host") or default_host
    emit({
        "source": "http", "kind": "request", "at": iso(at), "ip": ip, "host": host.lower()[:255] if host else None,
        "method": m.group("method")[:16], "path": m.group("path")[:1000], "status": int(m.group("status")), "userAgent": m.group("ua")[:400],
    })


def parse_f2b(line, _):
    m = F2B_RE.match(line)
    if not m:
        return
    ip = valid_ip(m.group("ip"))
    if ip:
        # fail2ban writes local time; the container runs in UTC like the host log here.
        at = datetime.strptime(m.group("ts"), "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        emit({"source": "fail2ban", "kind": m.group("action").lower(), "at": iso(at), "ip": ip, "detail": m.group("jail")})


def tail_once(path, parser, default_host=None):
    try:
        st = os.stat(path)
    except OSError:
        return
    files = state.setdefault("files", {})
    known = files.get(path)
    if known and known["inode"] == st.st_ino and st.st_size >= known["offset"]:
        offset = known["offset"]
    elif known:
        offset = 0  # the file was rotated or truncated
    else:
        # A file seen for the first time: read it whole for access logs (history), only new lines for fail2ban.
        offset = st.st_size if parser is parse_f2b else 0
    if st.st_size == offset:
        files[path] = {"inode": st.st_ino, "offset": offset}
        return
    with open(path, "rb") as f:
        f.seek(offset)
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            end = chunk.rfind(b"\n")
            if end < 0:
                break
            for raw in chunk[: end + 1].splitlines():
                parser(raw.decode("utf-8", "replace"), default_host)
            offset += end + 1
            f.seek(offset)
            with queue_lock:
                full = len(queue) > MAX_QUEUE // 2
            while full and not stop.is_set():  # do not read faster than KCastle accepts
                stop.wait(1)
                with queue_lock:
                    full = len(queue) > MAX_QUEUE // 2
    files[path] = {"inode": st.st_ino, "offset": offset}


def files_loop():
    while not stop.is_set():
        for pattern in ACCESS_LOGS:
            for path in sorted(glob.glob(pattern.strip())):
                tail_once(path, parse_access)
        if F2B_LOG:
            tail_once(F2B_LOG, parse_f2b)
        save_state()
        stop.wait(2)


# ------------------------------------------------------------------ fail2ban control socket

F2B_END = b"<F2B_END_COMMAND>"


def f2b(*command):
    """One command over the fail2ban socket, the same protocol fail2ban-client uses."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(10)
        s.connect(F2B_SOCKET)
        s.sendall(pickle.dumps(list(command), pickle.HIGHEST_PROTOCOL) + F2B_END)
        data = b""
        while not data.endswith(F2B_END):
            part = s.recv(65536)
            if not part:
                break
            data += part
    code, result = pickle.loads(data[: -len(F2B_END)])  # noqa: S301 - root-owned local socket
    if code != 0:
        raise RuntimeError(str(result))
    return result


def f2b_available():
    return bool(F2B_SOCKET) and os.path.exists(F2B_SOCKET)


def f2b_jails():
    status = dict(f2b("status"))
    return [j.strip() for j in status.get("Jail list", "").split(",") if j.strip()]


def f2b_banned(jail):
    banned = []
    for section, values in f2b("status", jail):
        if section == "Actions":
            for key, value in values:
                if key == "Banned IP list":
                    banned = value if isinstance(value, list) else str(value).split()
    return [str(ip) for ip in banned]


def run_command(cmd, jails):
    ip = valid_ip(cmd.get("ip", ""))
    jail = cmd.get("jail")
    if not ip or jail not in jails or cmd.get("action") not in ("ban", "unban"):
        return {"id": cmd["id"], "ok": False, "result": "unknown jail or IP"}
    try:
        result = f2b("set", jail, "banip" if cmd["action"] == "ban" else "unbanip", ip)
        log("fail2ban:", cmd["action"], ip, "in", jail)
        return {"id": cmd["id"], "ok": True, "result": str(result)[:200]}
    except Exception as error:  # noqa: BLE001
        return {"id": cmd["id"], "ok": False, "result": str(error)[:200]}


def sync_loop():
    results = []
    executed = {}  # command id -> result: a command is never run twice, even if its result got lost
    while not stop.is_set():
        jails, bans = [], []
        if f2b_available():
            try:
                jails = f2b_jails()
                for jail in jails:
                    bans += [{"jail": jail, "ip": ip} for ip in f2b_banned(jail) if valid_ip(ip)]
            except Exception as error:  # noqa: BLE001
                log("fail2ban:", error)
        sources = [s for s, on in (("ssh", os.path.isdir(JOURNAL_DIR)), ("port", os.path.isdir(JOURNAL_DIR)), ("http", bool(ACCESS_LOGS)), ("fail2ban", f2b_available())) if on]
        try:
            answer = post("/api/v1/server/sync", {
                "info": {"hostname": HOSTNAME[:100], "agent": VERSION, "jails": jails, "sources": sources},
                "bans": bans[:20000],
                "results": results,
            })
            results = []
            for c in answer.get("commands", []):
                if c.get("id") not in executed:
                    executed[c.get("id")] = run_command(c, jails)
                results.append(executed[c.get("id")])
            if len(executed) > 1000:
                executed.clear()
        except urllib.error.HTTPError as error:
            log("sync: HTTP", error.code, error.read()[:300])
            if 400 <= error.code < 500 and error.code != 429:
                results = []  # KCastle rejected them: do not resend forever
        except (urllib.error.URLError, OSError, ValueError) as error:
            log("sync:", error)
        stop.wait(1 if results else 5)


# ------------------------------------------------------------------ sending events

def send_loop():
    while not stop.is_set() or queue:
        with queue_lock:
            batch = queue[:1000]
        if not batch:
            stop.wait(2)
            continue
        try:
            post("/api/v1/server/events", {"events": batch}, timeout=30)
            with queue_lock:
                del queue[: len(batch)]
        except urllib.error.HTTPError as error:
            log("send: HTTP", error.code, error.read()[:300])
            if 400 <= error.code < 500 and error.code != 429:
                with queue_lock:
                    del queue[: len(batch)]  # KCastle rejected the batch: do not retry it forever
            stop.wait(5)
        except (urllib.error.URLError, OSError) as error:
            log("send:", error)
            stop.wait(5)
            if stop.is_set():
                return
        else:
            if len(batch) < 1000:
                stop.wait(2)


# ------------------------------------------------------------------ firewall LOG rule for closed ports

def firewall():
    if not MANAGE_FIREWALL:
        return
    ports = ",".join(p for p in PROBE_PORTS.replace(" ", "").split(",") if p.isdigit())[:200]
    for tool in ("iptables", "ip6tables"):
        rule = ["INPUT", "-p", "tcp", "--syn", "-m", "multiport", "--dports", ports, "-m", "limit", "--limit", "20/second", "--limit-burst", "100",
                "-j", "LOG", "--log-prefix", PORT_PREFIX, "--log-level", "6"]
        try:
            if subprocess.run([tool, "-C", *rule], capture_output=True).returncode != 0:
                subprocess.run([tool, "-I", *rule], check=True, capture_output=True)
                log("firewall:", tool, "LOG rule added for ports", ports)
        except (OSError, subprocess.CalledProcessError) as error:
            log("firewall:", tool, "failed:", getattr(error, "stderr", error))


def main():
    if not KEY:
        sys.exit("KCASTLE_AGENT_KEY is not set")
    os.makedirs(STATE_DIR, exist_ok=True)
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    log(f"kcastle-agent {VERSION} on {HOSTNAME} -> {URL}")
    firewall()
    threads = [threading.Thread(target=t, daemon=True) for t in (journal_loop, files_loop, sync_loop)]
    for t in threads:
        t.start()
    sender = threading.Thread(target=send_loop)
    sender.start()
    while not stop.is_set():
        stop.wait(1)
    save_state()
    sender.join(timeout=10)


if __name__ == "__main__":
    main()
