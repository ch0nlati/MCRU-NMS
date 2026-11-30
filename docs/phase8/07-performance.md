# Performance Baseline — k6

## 1. สภาพแวดล้อม

| รายการ | ค่า |
|---|---|
| Image | `mcru-nms-api:phase7` (baseline test: `c485f3b0c798`; final slim: `0f34751504e7`) |
| Target | `http://api:4000` ภายใน Docker network |
| Tool | `grafana/k6:0.54.0` |
| VUs | 10 |
| Duration | 30s |
| Script | [`tools/load/k6-smoke.js`](../../tools/load/k6-smoke.js) |

## 2. Scenario

- setup: login admin 1 ครั้ง
- แต่ละ VU/รอบ: `GET /api/v1/health` + `GET /api/v1/diagrams?pageSize=10`
- sleep 1s
- ไม่มี write operation

## 3. ผล

### Baseline (sleep 1s)

| Metric | ค่า |
|---|---|
| Requests | 601 |
| Failed | **0 (0.00%)** |
| Throughput | 19.69 req/s |
| Avg latency | 5.25 ms |
| Median | 5.68 ms |
| p(90) | 9.47 ms |
| **p(95)** | **10.29 ms** |
| Max | 194.69 ms |
| Iterations | 300 (9.83/s) |

### Stress — 20 VUs / 30s / no sleep

| Metric | ค่า |
|---|---|
| Requests | 36,319 |
| Failed | **0 (0.00%)** |
| Throughput | 1,161.49 req/s |
| Avg latency | 16.29 ms |
| p(90) | 33.37 ms |
| **p(95)** | **39.35 ms** |
| Max | 1.21 s |
| Iterations | 18,159 (580.7/s) |

### Stress — 50 VUs / 20s / no sleep

| Metric | ค่า |
|---|---|
| Requests | 26,227 |
| Failed | **0 (0.00%)** |
| Throughput | 1,282.99 req/s |
| Avg latency | 37.88 ms |
| p(90) | 79.11 ms |
| **p(95)** | **90.45 ms** |
| Max | 404.25 ms |
| Iterations | 13,113 (641.5/s) |

ทุก threshold ผ่าน; p95 ยังต่ำกว่า NFR 500 ms แม้ที่ 50 VUs

Threshold ที่ตั้ง:

- `http_req_failed < 1%` → ผ่าน
- `p(95) < 1000 ms` → ผ่าน

เทียบ NFR เป้าหมาย p95 < 500 ms → **ผ่าน**

## 4. คำสั่งรัน

```powershell
$pw = Get-Content .tmp/prod-admin-password.txt -Raw
docker run --rm --network mcru-nms_default `
  -v "${PWD}\tools\load:/scripts:ro" `
  -e BASE=http://api:4000 `
  -e USERNAME=admin -e PASSWORD="$pw" `
  -e VUS=10 -e DURATION=30s -e SLEEP=1 `
  grafana/k6:0.54.0 run /scripts/k6-smoke.js

# stress แบบไม่ sleep
# เปลี่ยน VUS=20/50, DURATION=30s/20s, SLEEP=0
```

## 5. ข้อจำกัด

- เป็น baseline/stress บน single Docker host ไม่ใช่ HA
- ไม่รวม TLS/Caddy และ upload/download
- Login ทำครั้งเดียวใน setup; ไม่ได้วัด bcrypt ภายใต้ load
- 50 VUs throughput เริ่มอิ่มตัว (~1.28k req/s) จาก DB pool/CPU
- ควรมี load test แยกสำหรับ PDF export, SNMP poll, Wazuh ingest
