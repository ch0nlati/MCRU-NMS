# MCRU-NMS — Deployment Architecture (Phase 2)

| รายการ | ค่า |
|---|---|
| เป้าหมาย | ติดตั้งบน Ubuntu Server + Docker Engine/Compose (+ Portainer) ในศูนย์ข้อมูลเดิม |
| สถานะ | **เสร็จ — รออนุมัติ Gate 2** |
| อ้างอิง | `01-system-architecture.md`, `04-security-architecture.md`; TBD-INF-01/02/03/07 |

---

## 1. สภาพแวดล้อม

| สภาพแวดล้อม | วัตถุประสงค์ | ข้อมูล | การเข้าถึง |
|---|---|---|---|
| `dev` | พัฒนาบนเครื่องเดียว | ข้อมูลจำลอง (`sim-*`), SNMP simulator | localhost |
| `test` | ทดสอบก่อนขึ้นจริง + UAT | ข้อมูลจำลอง/อุปกรณ์ lab | เครือข่ายภายใน |
| `production` | ใช้งานจริง | ข้อมูลจริงเท่านั้น | ภายใน/VPN (TBD-INF-03) |

**ค่าควบคุม:** `NMS_ENV=development|test|production`, `NMS_DATA_ORIGINS=simulated|test|production`
**ห้าม:** ขึ้น production ด้วย `NMS_DATA_ORIGINS != production` หรือมีข้อมูล `sim-*`

---

## 2. Compose Topology

### 2.1 Services

| Service | Image/Base | Profile | Networks | Volumes | พอร์ต host | หมายเหตุ |
|---|---|---|---|---|---|---|
| `caddy` | caddy:2-alpine | core | frontend | caddy_data, certs | 80, 443 | TLS + reverse proxy |
| `web` | build (Next.js standalone) | core | frontend | — | — | read-only rootfs |
| `api` | build (Bun/Elysia) | core | frontend, backend | — | — | secrets: db, redis, master key, internal token |
| `worker-alerts` | build (Bun) | core | backend | — | — | SMTP secret |
| `worker-jobs` | build (Bun) | core | backend | prom_rules (rw), snmp_auth (ro) | — | เขียน rule file + อ่าน credential |
| `migrate` | build (Bun) | core (one-shot) | backend | — | — | รันก่อน api |
| `postgres` | postgres:17-alpine | core | backend | pg_data | — | secrets: 3 role passwords |
| `redis` | redis:7-alpine | core | backend | redis_data | — | requirepass, AOF |
| `snmptrapd` | build (ingest) | core | host | — | 162/udp | host network |
| `syslog-receiver` | build (ingest) | syslog | host | — | 514/udp,tcp | host network |
| `redis-host-bridge` | alpine/socat | core | backend | — | 127.0.0.1:16379 | ให้ ingest ถึง Redis |
| `prometheus` | prom/prometheus | bundled-monitoring | backend | prom_data, prom_rules (ro) | — | retention 45d |
| `alertmanager` | prom/alertmanager | bundled-monitoring | backend | am_data | — | webhook → api |
| `snmp-exporter` | prom/snmp-exporter | bundled-monitoring | backend | snmp.yml, snmp_auth (ro) | — | uid เดียวกับ worker-jobs |
| `blackbox-exporter` | prom/blackbox-exporter | bundled-monitoring | backend | blackbox.yml | — | NET_RAW |
| `grafana` | grafana/grafana-oss | bundled-monitoring | frontend, backend | grafana_data | — | path `/grafana/` |
| `oxidized` | oxidized | config-backup (P3) | backend | oxidized_data, git repo | — | ต้องมี SSH credential |
| `gotenberg` | gotenberg/gotenberg | reporting (P3) | backend | — | — | PDF ฟอนต์ไทย |
| `snmpsim` | tandrup/snmpsim | dev | backend | snmpsim data | — | **ห้ามใน production** |

> รายละเอียด image tag/เวอร์ชันล็อกใน `.env` + lockfile; ห้ามใช้ `latest` ใน production

### 2.2 Networks

| Network | ใช้โดย | การเข้าถึงภายนอก |
|---|---|---|
| `frontend` | caddy, web, api, grafana | ผ่าน caddy 443 เท่านั้น |
| `backend` | api, workers, postgres, redis, prometheus, alertmanager, exporters, oxidized, gotenberg, migrate | ไม่มี |
| `host` | snmptrapd, syslog | 162/514 (firewall allow-list) |

### 2.3 Volumes

`pg_data` · `redis_data` · `prom_data` · `am_data` · `grafana_data` · `caddy_data` · `caddy_config` · `prom_rules` (tmpfs) · `snmp_auth` (tmpfs 0700) · `oxidized_data` · `git_configs`

### 2.4 Secrets (Docker secrets)

`nms_migrate_db_password` · `nms_app_db_password` · `nms_readonly_db_password` · `nms_redis_password` · `nms_master_key` · `nms_internal_token` · `nms_smtp_password` · `nms_grafana_admin_password` · `nms_trap_community` · `nms_trap_v3_users`

**ข้อกำหนด:** สร้างด้วยสคริปต์ครั้งแรก, ห้าม commit, หมุนเวียนตามนโยบาย, `chmod 600`

---

## 3. ลำดับการติดตั้ง (Install Sequence)

1. **เตรียม Host:** Ubuntu Server (TBD-INF-01), NTP sync, firewall, Docker Engine + Compose, user ไม่ใช่ root, SSH key
2. **วางไฟล์:** checkout/deploy bundle ที่ `/opt/mcru-nms`, ตั้งสิทธิ์โฟลเดอร์ secret
3. **สร้าง Secret:** `scripts/generate-secrets.sh` → เก็บสำรองในที่ปลอดภัย (offline)
4. **ตั้งค่า `.env`:** hostname, env, TBDs (SMTP, Prometheus URL ถ้าใช้ของเดิม)
5. **สร้างฐานข้อมูล:** `docker compose up -d postgres redis` → รอ healthy
6. **Migration:** `docker compose run --rm migrate`
7. **เริ่ม core:** `up -d caddy web api worker-alerts worker-jobs`
8. **สร้างผู้ดูแลคนแรก:** CLI `api create-admin` (ครั้งเดียว) + บังคับเปลี่ยนรหัส/เปิด MFA
9. **Monitoring:** ถ้าไม่มีของเดิม → `--profile bundled-monitoring up -d`; ถ้ามี → ตั้ง `PROMETHEUS_URL`
10. **Trap/Syslog:** เปิด service + ตั้ง firewall allow-list + ทดสอบส่ง trap/syslog
11. **เชื่อมระบบเดิม:** ตั้ง integration (SIEM/Wazuh, Auth, WordPress) + ทดสอบอ่าน
12. **ตรวจรับ:** health ทุก service, หน้า login, checklist, สร้างอุปกรณ์จำลอง 1 ตัว, ทดสอบแจ้งเตือน
13. **Hardening:** ปิดพอร์ตที่ไม่ใช้, ตั้ง backup, dead man's switch, ตรวจ audit chain

**เกณฑ์ผ่าน:** ติดตั้งใหม่บน Test ได้ตามลำดับนี้โดยไม่ต้องแก้เอกสาร และใช้เวลา ≤ 1 วันทำการ (ไม่รวมรอ TBD)

---

## 4. Configuration

| ตัวแปร | ตัวอย่าง | หมายเหตุ |
|---|---|---|
| `NMS_ENV` | `production` | ควบคุม banner/พฤติกรรม |
| `NMS_DATA_ORIGINS` | `production` | กันข้อมูลจำลอง |
| `NMS_HOSTNAME` | `nms.example.internal` | ใช้กับ Caddy/TLS |
| `NMS_TLS` | `internal` หรือ `acme` | CA ภายใน/Let's Encrypt |
| `DATABASE_URL` | จาก secret | ห้าม hardcode |
| `REDIS_URL` | จาก secret | — |
| `PROMETHEUS_URL` | `http://prometheus:9090` | ถ้าใช้ของเดิมใส่ URL |
| `INTERNAL_TOKEN` | จาก secret | webhook |
| `SMTP_*` | จาก secret/env | — |
| `TZ` | `Asia/Bangkok` | แสดงผล |
| `RETENTION_*` | ตาม §5 | — |

**ลำดับความสำคัญ:** Docker secret > env > ค่าเริ่มต้นในโค้ด (และค่าที่อนุญาตใน DB settings สำหรับ SLA/เกณฑ์)

---

## 5. Backup และ Restore

| ข้อมูล | วิธี | ความถี่ | เก็บ | RPO/RTO |
|---|---|---|---|---|
| PostgreSQL | `pg_dump` รายวัน + WAL archive (ถ้าตั้ง) | วันละครั้ง | 30 วัน + รายเดือน 12 เดือน | 24 ชม. / 4 ชม. |
| Prometheus | snapshot (optional) | สัปดาห์ | 4 สัปดาห์ | — (ข้อมูลวัดซ้ำได้) |
| Config backup (Git) | push ไป remote สำรอง | ทุก commit | ตามนโยบาย | — |
| Secrets | สำรองแบบ offline (sealed) | เมื่อเปลี่ยน | ในตู้เซฟ | — |
| Reports/ไฟล์ | ตาม volume + backup | วันละครั้ง | 5 ปี | — |

**ขั้นตอน Restore (สรุป):**

1. หยุด api/worker (คง postgres)
2. สร้าง DB ใหม่/กู้จาก dump ล่าสุด
3. `migrate deploy` ให้ตรงเวอร์ชัน
4. ตรวจ `audit_anchors` + ตรวจ hash chain
5. เริ่ม service + ทดสอบ login/รายงาน
6. บันทึกผลใน `Restore Log` + Audit

**ทดสอบ:** อย่างน้อยภาคการศึกษาละครั้ง (NFR-09) และก่อน Go-Live

---

## 6. Upgrade และ Rollback

1. อ่าน release note + migration
2. สำรอง DB + config
3. ดึง image ใหม่ (tag เจาะจง) → `migrate` → rolling ทีละ service
4. ตรวจ health + smoke test
5. ถ้าล้มเหลว: rollback image + restore DB (ต้องมี migration ที่ย้อนกลับได้หรือ backup)

**ข้อห้าม:** ห้ามอัปเกรดข้าม major โดยไม่มีแผน; ห้ามรัน migration ที่ทำลายข้อมูลโดยไม่มี backup

---

## 7. HA / ความต่อเนื่อง

**ระยะแรก (P4):** single node + backup + dead man's switch — ยอมรับ downtime ระหว่างกู้คืน (RTO 4 ชม.)

**เส้นทาง HA (อนาคต):**

| องค์ประกอบ | แนวทาง |
|---|---|
| PostgreSQL | primary + standby (streaming replication) + failover tool |
| Redis | AOF + replica/sentinel (ถ้าจำเป็น) |
| Prometheus | Prometheus คู่ ( scrape ซ้ำ) + query federate |
| Caddy/Web | 2 เครื่อง + Keepalived VIP (สถาปัตยกรรมเดิมของมหาวิทยาลัย) |
| NMS API | หลาย replica หลัง Caddy |
| Trap/Syslog | 2 ตัวรับ + queue กลาง |

**หมายเหตุ:** การทำ HA ต้องมีทรัพยากรเพิ่ม (TBD-INF-02) และทดสอบ failover จริง (CHK-05)

---

## 8. Self-Monitoring และ Dead Man's Switch

| รายการ | วิธี |
|---|---|
| Health ทุก service | `/internal/health` + Docker healthcheck |
| Worker heartbeat | Redis key + Prometheus metric `nms_worker_last_seen` |
| คิว lags | metric `nms_queue_depth`, `nms_ingest_lag_seconds` |
| DB/disk | exporter มาตรฐาน + alert |
| Dead Man's Switch | บริการภายนอกเรียก `/internal/health` ทุก 1–5 นาที; ขาด → แจ้งอีเมล/LINE |
| Alert ตัวเอง | Alertmanager rule สำหรับ NMS + ช่องทางภายนอก |
| Audit chain | งานตรวจรายวัน + แจ้งเมื่อขาด |

**หลัก:** NMS ต้องแจ้งได้ว่า "ตัวเองกำลังมีปัญหา" ไม่ใช่เงียบหาย

---

## 9. Runbook ย่อ (เหตุที่พบบ่อย)

| อาการ | ตรวจ | การแก้ |
|---|---|---|
| หน้าเว็บ 502 | `docker compose ps`, caddy log | เริ่ม web/api, ตรวจ network |
| ไม่มีข้อมูลกราฟ | Prometheus targets, exporter log | ตรวจ SNMP credential/target/ไฟล์ auth |
| Alert ไม่เข้า | Alertmanager → API log, token | ตรวจ webhook/token/IP |
| Trap ไม่เข้า | `tcpdump 162`, snmptrapd log | ตรวจ firewall/host network/queue |
| รายงาน PDF ฟอนต์เพี้ยน | Gotenberg log, font mount | ติดตั้งฟอนต์ไทย/แก้ template |
| DB เต็ม | disk, retention job | ลบตามนโยบาย + ขยาย + ตรวจ partition |
| Audit chain ขาด | `/admin/audit/verify` | เก็บหลักฐาน + แจ้งผู้ดูแล + กู้จาก backup |

---

## 10. เกณฑ์ตรวจรับ Phase 2 (Deployment)

- [ ] services/profiles/networks/volumes/secrets ครบและสอดคล้อง security
- [ ] ลำดับติดตั้งทำซ้ำได้ และมี first-admin/MFA
- [ ] backup/restore + ทดสอบกู้คืน
- [ ] upgrade/rollback มีขั้นตอนและข้อห้าม
- [ ] HA path ระบุชัดว่าอะไรทำ/ไม่ทำในระยะแรก
- [ ] self-monitoring + dead man's switch
- [ ] runbook ครอบเหตุที่พบบ่อย
