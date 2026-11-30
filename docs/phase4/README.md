# MCRU-NMS — วิธีรันในเครื่องพัฒนา (Phase 4 / P4a)

> ใช้สำหรับพัฒนาและตรวจรับเท่านั้น — **ห้ามใช้ค่าตัวอย่างนี้ใน Production**

## 1. สิ่งที่ต้องมี

- Bun ≥ 1.4
- Docker Desktop / Docker Engine (มี Compose)
- Chrome (สำหรับ E2E) — ค่าเริ่มต้น `C:\Program Files\Google\Chrome\Application\chrome.exe`

## 2. เริ่มฐานข้อมูล

```powershell
cd D:\NMS_MCRU_deepseek\greenfield
docker compose -f deploy/docker-compose.dev.yml up -d
# PostgreSQL: 127.0.0.1:55432 (nms/nms) · Redis: 127.0.0.1:56379
```

## 3. ตั้งค่าและติดตั้ง

```powershell
Copy-Item .env.example .env
bun install
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms?schema=public'
bun run db:generate
bun run db:push
bun run db:seed
```

> `db:generate` ต้อง **หยุด API ก่อน** เพราะ Windows ล็อกไฟล์ query engine

## 4. รัน API และเว็บ

```powershell
# terminal 1
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms?schema=public'
$env:INTERNAL_TOKEN='dev-internal-token-change-me'
$env:MASTER_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
$env:PORT='4000'
bun run dev:api

# terminal 2
$env:API_INTERNAL_URL='http://127.0.0.1:4000'
bun run dev:web
```

เปิด http://localhost:3000 (หน้าเพิ่ม: `/rules`, `/account/mfa`)

> `MASTER_KEY` ใช้เข้ารหัส TOTP secret — ต้องเป็น hex 64 ตัวอักษร และห้ามใช้ค่าตัวอย่างนี้ใน Production

## 5. บัญชีตัวอย่าง (dev เท่านั้น)

| ผู้ใช้ | รหัสผ่าน | บทบาท |
|---|---|---|
| `admin` | `ChangeMe!2569` | ผู้ดูแลระบบ + ผู้อนุมัติ |
| `netadmin` | `ChangeMe!2569` | ผู้ดูแลเครือข่าย + ผู้อนุมัติ |
| `operator` | `ChangeMe!2569` | ผู้ปฏิบัติงาน |
| `viewer` | `ChangeMe!2569` | ผู้บริหาร/อ่านอย่างเดียว |

เปลี่ยนด้วย `SEED_PASSWORD` ก่อน seed และ **ห้ามใช้รหัสนี้ในระบบจริง**

## 6. ทดสอบ

```powershell
# เตรียม DB ทดสอบครั้งแรก
docker exec mcru-nms-dev-pg psql -U nms -d nms -c "CREATE DATABASE nms_test"
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms_test?schema=public'
bun run db:push
bun run db:seed

# unit + integration
$env:INTERNAL_TOKEN='test-token'
$env:NODE_ENV='test'
bun test packages apps/api

# E2E (ต้องรัน API 4000 + Web 3000 ก่อน)
bun run e2e

# ตรวจ responsive 390–1024 และบันทึกภาพมือถือ
bun run e2e:responsive
```

## 7. โครงสร้างที่เกี่ยวข้อง

```
apps/api       Elysia API (auth/RBAC/audit/devices/incidents/alerts/dashboard)
apps/web       Next.js UI (login, dashboard, devices, incidents, incident detail)
packages/db    Prisma schema + seed + SQL baseline (migrations/0001_init.sql)
packages/shared สูตร KPI + ค่าคงที่ + เวลาไทย
deploy/        docker-compose.dev.yml
tools/         e2e smoke, PoC
docs/phase4/   สถานะการพัฒนา + ภาพหน้าจอ
```

## 8. ข้อจำกัดที่ต้องทราบ

- P4b–P4i: MFA, Incident, Rules, Discovery, Topology, Checklist, Performance, Realtime, Maintenance, Config, Change, Git/CAB/IPAM, Encryption/Retention, Notifications, Email, Scheduler lease, IPAM scan
- Phase 5a: `/accounting` (metadata 90 วัน), `/security` (ทะเบียน 7 ขั้น + posture), `/reports` (8 หัวข้อ/7 KPI + submit hash)
- Phase 5b: `/legal` (Hold/Disclosure + SHA-256), `/admin/integrations` (SIEM/Wazuh read-only), PDF/Excel (ต้องมี Chrome — ตั้ง `CHROME_PATH`)
- Phase 5c: `/admin/users` (สร้าง/ปิด/รีเซ็ต MFA), `/admin/audit` (viewer+verify), ฟอร์มสร้างเกณฑ์ใน `/rules`, Disclosure หลาย dataTypes (JSON), PDF เลขหนังสือ/ช่องลงนาม
- Phase 5d: `/security/assets` (ทะเบียนช่องโหว่ + Firewall review), SIEM sync ตาม scheduler (`SIEM_SYNC_INTERVAL_MS`)
- Phase 5e: รับ Syslog auth failures ผ่าน `POST /internal/security/auth-failures`, นำเข้า Firewall Hit Count ใน `/security/assets`
- Phase 5f: Syslog **UDP listener** (`SYSLOG_UDP_PORT`), `/reports/weekly` (สรุป 7 วัน), health มี `syslog` counters
- Phase 5g: Syslog **TCP/TLS** (`SYSLOG_TCP_PORT`, `SYSLOG_TLS_PORT` + cert/key), `/reports/annual` (12 เดือน), parser เพิ่ม sudo/Invalid user
- Phase 5h: Integration **authMode bearer/basic/wazuh** (Wazuh JWT), weekly/annual **submit + hash lock**
- Email: ไม่ตั้ง `SMTP_URL` = โหมด log; ตั้งแล้วส่ง SMTP จริง (HTML)
- Remote Git: `CONFIG_GIT_REMOTE` + retry; scheduler push ซ้ำและแจ้งเตือน
- IPAM: `/ipam` → "ตรวจความขัดแย้ง"
- CAB: risk high ต้องอนุมัติ 2 คน (ต้องมีบัญชี approver 2 คน)
- IPAM ตรวจช่วง IP/กันซ้ำ แต่ยังไม่มี import/export
- ยังไม่มี Accounting/Security/Reports — Phase 5
- ข้อมูลทั้งหมดเป็นข้อมูลจำลอง (`sim-*`, IP ตาม RFC 5737)
- MFA ยังไม่มี recovery code; SSE ใช้แทน WebSocket ในรอบนี้ (ADR-026)
