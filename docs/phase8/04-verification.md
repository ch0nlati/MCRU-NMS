# Phase 8 — Verification

วันที่ 29 พฤศจิกายน 2569

## 1. CI workflow

- `rhysd/actionlint` ผ่านทั้ง `ci.yml` / `deploy.yml`
- Local equivalent ผ่าน:
  - typecheck 4/4
  - tests 94/94 (fresh DB + seed, timeout 30s)
  - web build
  - Docker build API/Web

## 2. Backup

| รายการ | ผล |
|---|---|
| Backup file | `backups/nms-20261129T010657Z.dump` |
| Size | 113,368 bytes |
| SHA-256 | ตรงกับ sidecar |
| `pg_restore -l` | ผ่าน |
| Restore drill | 48 tables / 2 migrations |
| Heartbeat | `backups/last-success.prom` |
| Cron | daily 02:15 UTC, retention 14d |

## 3. Monitoring

Prometheus targets:

- `mcru-api` → **UP**
- `mcru-backup` (node-exporter) → **UP**

Metrics ที่ scrape ได้:

| Metric | ค่า |
|---|---|
| `mcru_db_up` | 1 |
| `mcru_backup_last_success_timestamp_seconds` | 1795914418 |
| `mcru_backup_last_size_bytes` | 113368 |
| `mcru_http_requests_all_total` | > 0 |

Alert rules: **8 rules valid** (promtool)

Blackbox: `probe_success=1`, HTTP 200, TLS metric scrape ได้  
Grafana: `http://127.0.0.1:3001` dashboard `mcru-nms-overview` (11 panels)

Alertmanager: **0.28.1 running** (หลังแก้ flag `--config.expand-env` ที่ไม่รองรับ)

Alert delivery: Alertmanager → `alert-sink` ได้ `HTTP POST /alerts 200`, payload `firing`  
DR rehearsal: restore backup → staging API 4001 → login/create/delete diagram ผ่าน  
Performance: baseline 10 VUs → 601 req, p95 10.29 ms; stress 20 VUs → 36,319 req, p95 39.35 ms; 50 VUs → 26,227 req, p95 90.45 ms; **0 fail ทุกช่วง**  
Security scan: API **0 critical / 0 high**; Web **0 critical / 0 high**; CI block critical+high  
Hardening: api/web healthy, API **uid 1000 (non-root)**, `no-new-privileges`, log rotation 20m x 5

## 4. Production images

| Image | ID |
|---|---|
| `mcru-nms-api:phase7` | `0f34751504e7` |
| `mcru-nms-web:phase7` | `0216890eff31` |

- API image มี `/internal/metrics`
- Web image bind `0.0.0.0` (healthcheck ผ่าน)
- API รัน non-root uid 1000 + api-init chown `/data`
- Migration 2 รายการ, `parentId` พร้อม
- Production HTTPS `/login` 200, `/api/v1/health` 200
- `/internal/metrics` ภายนอก = 404 (ไม่ expose)

## 5. หมายเหตุ

- Monitoring/backup compose แยกจาก prod compose
- Metrics endpoint ไม่ออกผ่าน Caddy
- Webhook Alertmanager ยังเป็น placeholder ต้องตั้งค่าจริง
- Production stack ถูก stop หลังตรวจ
