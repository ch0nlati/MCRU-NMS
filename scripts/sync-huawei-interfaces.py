import json
import os
import subprocess
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:9090"
DEVICE_IP = os.environ.get("DEVICE_IP", "10.98.11.2")
INSTANCE = DEVICE_IP
DEVICE_NAME = os.environ.get("DEVICE_NAME", "MCRU-Core-Huawei")
DEVICE_TYPE = os.environ.get("DEVICE_TYPE", "core_switch")
DEVICE_LAYER = os.environ.get("DEVICE_LAYER", "core")


def query(expr):
    url = BASE + "/api/v1/query?" + urllib.parse.urlencode({"query": expr})
    with urllib.request.urlopen(url, timeout=15) as resp:
        payload = json.load(resp)
    if payload.get("status") != "success":
        raise RuntimeError(f"Prometheus query failed: {expr}")
    return payload["data"]["result"]


def values(metric):
    result = {}
    for row in query(f'{metric}{{instance="{INSTANCE}"}}'):
        labels = row.get("metric", {})
        idx = labels.get("ifIndex")
        if not idx:
            continue
        result[idx] = (labels, row.get("value", [None, None])[1])
    return result


names = values("ifAdminStatus")
aliases = {}
speeds = values("ifHighSpeed")
admins = values("ifAdminStatus")
opers = values("ifOperStatus")

rows = []
for idx, (labels, _admin_value) in sorted(names.items(), key=lambda x: int(x[0])):
    name = labels.get("ifName") or labels.get("ifDescr") or ""
    if not name:
        continue
    alias = labels.get("ifAlias", "") or ""
    speed = None
    if idx in speeds:
        try:
            speed = int(float(speeds[idx][1]))
        except (TypeError, ValueError):
            speed = None
    admin = "up" if str(admins.get(idx, ("", ""))[1]) == "1" else "down"
    oper = "up" if str(opers.get(idx, ("", ""))[1]) == "1" else "down"
    rows.append((int(idx), str(name), alias, speed, speed * 1_000_000 if speed is not None else None, admin, oper))

if not rows:
    raise SystemExit("no ifName metrics found")

sql = f"""
INSERT INTO devices ("id", "name", "type", "mgmtIp", "layer", "status", "origin", "createdAt", "updatedAt", "snmpVersion", "snmpPort")
VALUES (gen_random_uuid(), '{DEVICE_NAME}', '{DEVICE_TYPE}', '{DEVICE_IP}', '{DEVICE_LAYER}', 'discovered', 'real', now(), now(), '2c', 161)
ON CONFLICT ("mgmtIp") DO UPDATE SET "name" = EXCLUDED."name", "type" = EXCLUDED."type", "layer" = EXCLUDED."layer", "updatedAt" = now();

WITH d AS (SELECT "id" FROM devices WHERE "mgmtIp" = '{DEVICE_IP}')
INSERT INTO interfaces ("id", "deviceId", "ifIndex", "ifName", "ifAlias", "ifHighSpeedMbps", "ifSpeedBps", "adminStatus", "operStatus")
SELECT gen_random_uuid(), d."id", v.ifindex, v.ifname, nullif(v.ifalias, ''), v.speed, v.speedbps, v.admin, v.oper
FROM d
CROSS JOIN (VALUES
""" + ",\n".join(
    "  (%d, %s, %s, %s, %s, %s, %s)" % (
        r[0], "'" + r[1].replace("'", "''") + "'", "'" + r[2].replace("'", "''") + "'",
        "NULL" if r[3] is None else str(r[3]), "NULL" if r[4] is None else str(r[4]),
        "'" + r[5] + "'", "'" + r[6] + "'",
    ) for r in rows
) + """
) AS v(ifindex, ifname, ifalias, speed, speedbps, admin, oper)
ON CONFLICT ("deviceId", "ifIndex") DO UPDATE SET
  "ifName" = EXCLUDED."ifName",
  "ifAlias" = EXCLUDED."ifAlias",
  "ifHighSpeedMbps" = EXCLUDED."ifHighSpeedMbps",
  "ifSpeedBps" = EXCLUDED."ifSpeedBps",
  "adminStatus" = EXCLUDED."adminStatus",
  "operStatus" = EXCLUDED."operStatus";
"""

proc = subprocess.run(
    ["docker", "exec", "-i", "mcru-nms-db-1", "psql", "-U", "nms", "-d", "nms", "-v", "ON_ERROR_STOP=1"],
    input=sql,
    text=True,
    capture_output=True,
)
print(proc.stdout[-2000:])
if proc.returncode != 0:
    print(proc.stderr[-4000:])
    raise SystemExit(proc.returncode)
print(f"synced {len(rows)} interfaces for {DEVICE_IP}")
