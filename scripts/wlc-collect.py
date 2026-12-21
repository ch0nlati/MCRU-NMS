#!/usr/bin/env python3
"""Collect WLC AP/client counts through the WLC SSH CLI and store a snapshot."""
import json
import os
import pty
import re
import select
import subprocess
import sys
import time
import urllib.request

WLC_HOST = "192.168.10.3"
WLC_USER = "nms"
PASSWORD_FILE = "/opt/mcru-nms/secrets/wlc_nms_password"
ENV_FILE = "/opt/mcru-nms/deploy/.env.production"
SSH = [
    "ssh", "-tt",
    "-o", "StrictHostKeyChecking=no",
    "-o", "UserKnownHostsFile=/dev/null",
    "-o", "PreferredAuthentications=password",
    "-o", "PubkeyAuthentication=no",
    "-o", "ConnectTimeout=8",
    f"{WLC_USER}@{WLC_HOST}",
]


def env_value(name):
    with open(ENV_FILE, encoding="utf-8") as f:
        for line in f:
            if line.strip().startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError(f"missing {name}")


def api_ip():
    out = subprocess.check_output(
        ["docker", "inspect", "mcru-nms-api-1", "--format", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"],
        text=True,
    ).strip()
    if not out:
        raise RuntimeError("cannot resolve api container ip")
    return out


def collect():
    password = open(PASSWORD_FILE, encoding="utf-8").read().strip()
    pid, fd = pty.fork()
    if pid == 0:
        os.execvp(SSH[0], SSH)
        raise SystemExit(1)

    buf = b""

    def read_until(marker, timeout):
        nonlocal buf
        end = time.time() + timeout
        while time.time() < end:
            r, _, _ = select.select([fd], [], [], 0.5)
            if not r:
                continue
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                return buf
            if not chunk:
                return buf
            buf += chunk
            if marker in buf:
                return buf
        return buf

    def send(text):
        os.write(fd, (text + "\r").encode())

    read_until(b"assword", 15)
    send(password)
    read_until(b"ACC1", 15)

    # Disable pagination where supported.
    send("screen-length 0 temporary")
    time.sleep(1)
    send("display ap all")
    end = time.time() + 90
    ap_text = b""
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.5)
        if not r:
            if b"ACC1" in ap_text and b"Total:" in ap_text:
                break
            continue
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            break
        if not chunk:
            break
        ap_text += chunk
        if b"---- More ----" in ap_text:
            ap_text = ap_text.replace(b"---- More ----", b"")
            send(" ")
        if b"Total:" in ap_text and b"ACC1" in ap_text:
            break

    send("display station all")
    end = time.time() + 90
    station_text = b""
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.5)
        if not r:
            if b"ACC1" in station_text and b"Total:" in station_text:
                break
            continue
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            break
        if not chunk:
            break
        station_text += chunk
        if b"---- More ----" in station_text:
            station_text = station_text.replace(b"---- More ----", b"")
            send(" ")
        if b"Total:" in station_text and b"ACC1" in station_text:
            break

    send("quit")
    try:
        os.close(fd)
    except OSError:
        pass
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass

    ap_plain = ap_text.decode("utf-8", "ignore")
    station_plain = station_text.decode("utf-8", "ignore")
    ap_totals = [int(x) for x in re.findall(r"Total:\s*(\d+)", ap_plain)]
    station_totals = [int(x) for x in re.findall(r"Total:\s*(\d+)", station_plain)]
    if not ap_totals or not station_totals:
        raise RuntimeError(f"cannot parse WLC totals: ap={ap_totals} station={station_totals}")
    ap_total = ap_totals[-1]
    clients = station_totals[-1]
    aps = []
    for line in ap_plain.splitlines():
        m = re.match(r"^\s*\d+\s+([0-9a-fA-F]{4}(?:-[0-9a-fA-F]{4}){2})\s+(.+)$", line)
        if not m:
            continue
        mac = m.group(1)
        parts = m.group(2).split()
        state_index = next((i for i, p in enumerate(parts) if p in {"nor", "fault", "idle", "offline", "online"}), -1)
        if state_index < 0 or len(parts) < 3:
            continue
        ip = next((p for p in parts[1:state_index] if re.fullmatch(r"\d+\.\d+\.\d+\.\d+", p)), None)
        model = parts[state_index - 1] if state_index > 1 and parts[state_index - 1] != ip else None
        aps.append({
            "mac": mac,
            "name": parts[0],
            "site": parts[1] if len(parts) > 1 else None,
            "ip": ip,
            "model": model,
            "state": parts[state_index],
        })
    online = sum(1 for a in aps if a["state"] == "nor")
    if online <= 0:
        online = len(re.findall(r"\bnor\b", ap_plain)) or ap_total
    online = min(online, ap_total)
    offline = max(0, ap_total - online)
    stations = []
    for line in station_plain.splitlines():
        m = re.match(r"^\s*([0-9a-fA-F]{4}(?:-[0-9a-fA-F]{4}){2})\s+(\d+)\s+(\S+)\s+(.+)$", line)
        if not m:
            continue
        parts = m.group(4).split()
        if len(parts) < 8:
            continue
        rssi = int(parts[4]) if re.fullmatch(r"-?\d+", parts[4]) else None
        vlan = int(parts[5]) if re.fullmatch(r"\d+", parts[5]) else None
        stations.append({
            "mac": m.group(1),
            "apId": int(m.group(2)),
            "apName": m.group(3),
            "radio": parts[0],
            "band": parts[1],
            "wifiType": parts[2] if parts[2] != "-" else None,
            "rxTx": parts[3],
            "rssi": rssi,
            "vlan": vlan,
            "ip": parts[6] if parts[6] != "-" else None,
            "ssid": " ".join(parts[7:]) or None,
        })
    result = {"apTotal": ap_total, "apOnline": online, "apOffline": offline, "clients": clients}
    if aps:
        result["aps"] = aps
    if stations:
        result["stations"] = stations
    return result


def main():
    stats = collect()
    token = env_value("INTERNAL_TOKEN")
    req = urllib.request.Request(
        f"http://{api_ip()}:4000/internal/wlc/stats",
        data=json.dumps(stats).encode(),
        headers={"content-type": "application/json", "authorization": f"Bearer {token}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        print(json.dumps(json.load(r)))
    print(json.dumps(stats))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"WLC collector failed: {e}", file=sys.stderr)
        raise
