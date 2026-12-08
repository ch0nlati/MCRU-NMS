#!/usr/bin/env python3
"""Backfill daily interface octets from Prometheus into NMS traffic_daily.

Usage:
  python3 collect-traffic-daily.py --days 5

Default runs the previous completed UTC day (for cron).
"""
import argparse
import datetime as dt
import json
import os
import subprocess
import urllib.parse
import urllib.request

PROM = "http://127.0.0.1:9090"
ENV_FILE = "/opt/mcru-nms/deploy/.env.production"
API_HOST = None


def env_value(name):
    with open(ENV_FILE, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError(f"missing {name}")


def api_ip():
    global API_HOST
    if API_HOST:
        return API_HOST
    out = subprocess.check_output(
        ["docker", "inspect", "mcru-nms-api-1", "--format", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"],
        text=True,
    ).strip()
    if not out:
        raise RuntimeError("cannot resolve api container ip")
    API_HOST = out
    return out


def prom(expr, when):
    params = urllib.parse.urlencode({"query": expr, "time": when})
    with urllib.request.urlopen(PROM + "/api/v1/query?" + params, timeout=20) as r:
        body = json.load(r)
    if body.get("status") != "success":
        raise RuntimeError("prometheus query failed")
    return body["data"]["result"]


def interfaces():
    sql = (
        'SELECT i."id" || \'|\' || d."mgmtIp" || \'|\' || i."ifName" '
        'FROM interfaces i JOIN devices d ON d."id"=i."deviceId" '
        'WHERE i."ifHighSpeedMbps" > 0'
    )
    out = subprocess.check_output(
        ["docker", "exec", "-i", "mcru-nms-db-1", "psql", "-U", "nms", "-d", "nms", "-A", "-F", "|", "-t", "-c", sql],
        text=True,
    )
    result = []
    for line in out.splitlines():
        parts = line.strip().split("|")
        if len(parts) == 3:
            result.append({"id": parts[0], "ip": parts[1], "ifName": parts[2]})
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=1)
    args = ap.parse_args()
    token = env_value("INTERNAL_TOKEN")
    ifaces = interfaces()
    by_key = {(i["ip"], i["ifName"]): i for i in ifaces}
    today = dt.datetime.now(dt.timezone.utc).date()
    total = 0
    for back in range(1, args.days + 1):
        day = today - dt.timedelta(days=back)
        stamp = day.isoformat() + "T23:59:59Z"
        in_rows = prom('increase(ifHCInOctets{job="mcru-snmp-huawei-core"}[1d])', stamp)
        out_rows = prom('increase(ifHCOutOctets{job="mcru-snmp-huawei-core"}[1d])', stamp)
        outgoing = {}
        for row in out_rows:
            m = row.get("metric", {})
            key = (m.get("instance"), m.get("ifName"))
            outgoing[key] = row.get("value", [None, "0"])[1]
        payload = []
        for row in in_rows:
            m = row.get("metric", {})
            key = (m.get("instance"), m.get("ifName"))
            iface = by_key.get(key)
            if not iface or key not in outgoing:
                continue
            try:
                in_bytes = int(float(row.get("value", [None, "0"])[1]))
                out_bytes = int(float(outgoing[key]))
            except (TypeError, ValueError):
                continue
            payload.append({
                "interfaceId": iface["id"],
                "date": day.isoformat(),
                "inBytes": max(0, in_bytes),
                "outBytes": max(0, out_bytes),
                "source": "prometheus-snmp",
            })
        for start in range(0, len(payload), 500):
            batch = payload[start:start + 500]
            req = urllib.request.Request(
                f"http://{api_ip()}:4000/internal/traffic/daily",
                data=json.dumps({"rows": batch}).encode(),
                headers={"content-type": "application/json", "authorization": f"Bearer {token}"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30) as r:
                result = json.load(r)
            total += int(result.get("upserted", 0))
        print(f"{day}: {len(payload)} rows")
    print(f"upserted: {total}")


if __name__ == "__main__":
    main()
