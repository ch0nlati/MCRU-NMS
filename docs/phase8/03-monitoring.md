# Monitoring & Alerts

## 1. Metrics endpoint

```
GET /internal/metrics   (Prometheus text; internal Docker network only)
```

ไม่ถูก expose ผ่าน Caddy — Prometheus scrape `api:4000`

ตัวอย่าง metrics:

| Metric | Type | ความหมาย |
|---|---|---|
| `mcru_http_requests_total` | counter | request ตาม method/route/status |
| `mcru_http_5xx_total` | counter | 5xx ทั้งหมด |
| `mcru_db_up` | gauge | DB reachable |
| `mcru_open_alerts` | gauge | alert open/ack/suppressed |
| `mcru_critical_alerts` | gauge | critical open/ack |
| `mcru_uptime_seconds` | gauge | process uptime |
| `mcru_scheduler_last_topology_timestamp` | gauge | scheduler last run |
| `mcru_backup_last_success_timestamp_seconds` | gauge | backup heartbeat |
| `mcru_backup_last_size_bytes` | gauge | ขนาด backup |

## 2. เปิด monitoring

```powershell
docker compose -f deploy/docker-compose.monitoring.yml --env-file deploy/.env.production up -d
```

- Prometheus: `http://127.0.0.1:9090`
- Alertmanager: `http://127.0.0.1:9093`
- Grafana: `http://127.0.0.1:3001` (admin / `GRAFANA_ADMIN_PASSWORD`)
- Node Exporter (textfile): ภายใน network
- Blackbox Exporter: probe HTTPS `https://caddy/login`

![Grafana overview](05-grafana-overview.png)

## 3. Alert rules (8)

| Alert | เงื่อนไข | ระดับ |
|---|---|---|
| `McruApiDown` | `up{job="mcru-api"} == 0` 2m | critical |
| `McruDatabaseDown` | `mcru_db_up == 0` 1m | critical |
| `McruCriticalAlertsOpen` | `mcru_critical_alerts > 0` 5m | warning |
| `McruHigh5xxRate` | 5xx ratio > 5% 10m | warning |
| `McruSchedulerStale` | topology check เก่า > 30m | warning |
| `McruBackupStale` | backup เก่า > 36h | critical |
| `McruHttpsDown` | blackbox probe fail 2m | critical |
| `McruTlsCertExpiring` | cert เหลือ < 14 วัน | warning |

> Local self-signed cert ของ Caddy อายุ 12 ชั่วโมงและ renew อัตโนมัติ จึง exclude target `https://caddy/login` จาก `McruTlsCertExpiring`; เมื่อใช้ domain จริงให้เปลี่ยน target เป็น `https://<domain>/login`, เปลี่ยน module เป็น `http_2xx` และเอา exclusion ออก

## 4. Grafana

- URL: `http://127.0.0.1:3001`
- Dashboard: `MCRU-NMS Overview` (11 panels)
- Datasource: Prometheus (provisioned)
- ตั้งรหัสผ่านด้วย `GRAFANA_ADMIN_PASSWORD` ก่อนใช้จริง
- Dashboard เป็น read-only จาก provisioning
- รหัสผ่านมีผลตอนสร้าง volume ครั้งแรก; ถ้ามี volume เดิมให้ reset:
  `docker exec mcru-nms-monitoring-grafana-1 grafana cli admin reset-admin-password "<password>"`

## 5. Webhook

`deploy/monitoring/alertmanager.yml` ตั้ง default เป็น **local alert sink** สำหรับ UAT:

```yaml
url: http://alert-sink:9095/alerts
```

- `alert-sink` เป็น Python container รับ JSON แล้ว log
- ตรวจ:`docker logs mcru-nms-monitoring-alert-sink-1`
- Production: เปลี่ยน URL เป็น Slack/Teams/webhook ของมหาวิทยาลัย แล้ว restart alertmanager

ทดสอบส่ง alert:

```powershell
# POST synthetic alert เข้า Alertmanager แล้วดู log ของ alert-sink
curl.exe -s -X POST -H "Content-Type: application/json" `
  --data-binary "@alert.json" http://127.0.0.1:9093/api/v2/alerts
docker logs mcru-nms-monitoring-alert-sink-1 --tail 10
```

ผลทดสอบ: Alertmanager ส่ง payload `firing` ถึง sink (`HTTP POST /alerts 200`) ภายใน `group_wait` 30s

## 6. ผลตรวจ

- Prometheus target `mcru-api` = **UP**
- `mcru_db_up` = **1**
- `mcru_backup_last_success_timestamp_seconds` scrape ผ่าน node-exporter
- Blackbox probe `probe_success=1`, HTTP 200
- Grafana dashboard `mcru-nms-overview` 11 panels
- Promtool: **8 rules valid**
- Alertmanager config valid

## 7. ข้อจำกัด

- Prometheus/Alertmanager เก็บข้อมูลใน Docker volume local
- Webhook ต้องตั้งค่าจริงก่อนใช้งาน production
- Grafana dashboard เป็น read-only จาก provisioning
- Metrics เป็น in-memory → reset เมื่อ API restart
