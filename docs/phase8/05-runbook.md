# Operations Runbook — Phase 8

## 1. Daily checks

```powershell
docker ps --format "table {{.Names}}\t{{.Status}}"
curl.exe -sk -o NUL -w "%{http_code}`n" https://localhost/api/v1/health
curl.exe -s http://127.0.0.1:9090/api/v1/targets?state=active
Get-ChildItem backups | Sort-Object LastWriteTime -Descending | Select-Object -First 3
Get-Content backups/last-success.json
```

Dashboard: `http://127.0.0.1:3001/d/mcru-nms-overview`

## 2. Alert response

| Alert | ตรวจ | การแก้ |
|---|---|---|
| `McruApiDown` | `docker ps api`, `docker logs` | restart API; ตรวจ DB/disk |
| `McruDatabaseDown` | `pg_isready`, disk | restart db; ตรวจ pgdata |
| `McruHttpsDown` | `curl -k https://localhost/login` | ตรวจ caddy/web; `caddy validate` |
| `McruCriticalAlertsOpen` | `/alerts` | ack/แก้เหตุการณ์ |
| `McruHigh5xxRate` | Grafana HTTP routes | ดู API logs |
| `McruSchedulerStale` | `/api/v1/scheduler` | restart API, ตรวจ lease |
| `McruBackupStale` | `docker logs backup`, `backups/` | รัน manual backup |
| `McruTlsCertExpiring` | `openssl s_client` | ต่ออายุ cert / ACME |

## 3. Start / Stop

```powershell
# prod
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml --env-file deploy/.env.production up -d --no-build
# backup
docker compose -f deploy/docker-compose.backup.yml --env-file deploy/.env.production up -d
# monitoring
docker compose -f deploy/docker-compose.monitoring.yml --env-file deploy/.env.production up -d

# stop
docker compose -f deploy/docker-compose.monitoring.yml --env-file deploy/.env.production stop
docker compose -f deploy/docker-compose.backup.yml --env-file deploy/.env.production stop
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml --env-file deploy/.env.production stop
```

## 4. Upgrade / Rollback

```powershell
# upgrade image tags in deploy/.env.production
docker compose ... pull api web
docker compose ... up -d --no-build api web
```

Rollback: set `API_IMAGE`/`WEB_IMAGE` เป็น tag ก่อนหน้า แล้ว `up -d`  
Migration เป็น additive; image เก่าอ่าน schema ใหม่ได้

## 5. Restore

1. หยุด API
2. `createdb nms_restore`
3. `pg_restore --no-owner --no-privileges`
4. ตรวจ tables/migrations
5. สลับ `DATABASE_URL` หรือ restore ทับ
6. เริ่ม API และตรวจ `/internal/health`

รายละเอียด: [02-backup.md](02-backup.md)

## 6. Production domain / TLS

เมื่อได้ domain จริง:

1. Caddyfile.prod: ตั้ง `DOMAIN`, ACME email
2. เปลี่ยน Prometheus blackbox:
   - target `https://<domain>/login`
   - module `http_2xx` (verify cert)
3. ลบ exclusion `instance!="https://caddy/login"` ออกจาก `McruTlsCertExpiring`
4. `docker compose ... restart prometheus`
5. ตรวจ `probe_success=1` และ cert expiry

## 7. Webhook

`deploy/monitoring/alertmanager.yml` → เปลี่ยน URL เป็น Slack/Teams/มหาวิทยาลัย  
`docker compose ... restart alertmanager`

## 8. Incident contacts

| บทบาท | ชื่อ | เบอร์ |
|---|---|---|
| ผู้ดูแลระบบ | TBD | TBD |
| ผู้ดูแลเครือข่าย | TBD | TBD |
| หัวหน้างาน | TBD | TBD |

> เติมข้อมูลจริงก่อน Go-live
