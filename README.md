# MCRU-NMS — Greenfield Run (เริ่มจากศูนย์)

โฟลเดอร์นี้คือ **โครงการใหม่จากศูนย์** ตาม `docs/prompt/MASTER-PROMPT-MCRU-NMS.md`
โดย **ไม่แตะต้องระบบเดิม** ที่ `D:\NMS_MCRU_deepseek` (โค้ด/เอกสารชุดเดิมยังอยู่ครบ)

| รายการ | ค่า |
|---|---|
| โหมด | Greenfield (MASTER-PROMPT §1.3 ข้อ ก) |
| สถานะ | **Phase 4 + 5a–5h + 6 + Topology 2A–2H + Diagram API + Phase 7 + Phase 8** |
| Migration | Prisma Migrate 2 migrations + `migrate deploy` — [`docs/phase7/README.md`](docs/phase7/README.md) |
| Operations | CI/CD + daily backup + Prometheus/Alertmanager — [`docs/phase8/README.md`](docs/phase8/README.md) |
| ขั้นถัดไป | ตั้ง domain/TLS จริง, Wazuh, Syslog TLS cert, UAT sign-off → Go-live |
| เอกสารข้อกำหนดหลัก | `docs/reference/manual.md` (คู่มือ NMS พ.ศ. 2569) |
| รูปแบบตัวเลข | **เลขอารบิก 0–9 ทั้งระบบ** (แปลงจากเลขไทยเมื่อ 28 พ.ย. 2569) |
| โมดูลใหม่ | Network Topology & Auto Discovery — **Phase 2A–2H** Map/Discovery/SNMP/History/Restore/Fault/Credential lifecycle ที่ [`docs/topology/`](docs/topology/README.md) |
| Network Diagram API | **Node-to-node CRUD + group/resize/auto-layout/PDF/live + Swagger** ที่ [`docs/diagram-api/`](docs/diagram-api/README.md) |
| บัญชีทดลอง (dev) | `netadmin` / `ChangeMe!2569` (ดู `docs/phase4/README.md`) |

## เริ่มใช้งานเร็ว

```powershell
cd D:\NMS_MCRU_deepseek\greenfield
docker compose -f deploy/docker-compose.dev.yml up -d
Copy-Item .env.example .env
bun install
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms?schema=public'
bun run db:generate
bun run db:migrate   # ใช้ Prisma Migrate (migration history)
bun run db:seed
bun run dev:api      # terminal 1 (port 4000)
bun run dev:web      # terminal 2 (port 3000)
```

เปิด http://localhost:3000 — รายละเอียดเต็มที่ `docs/phase4/README.md`

## โครงสร้าง

```
greenfield/
  apps/api        Elysia API (auth/RBAC/audit/devices/incidents/alerts/dashboard)
  apps/web        Next.js UI (login+MFA, dashboard, devices, incidents+actions, rules, MFA)
  packages/db     Prisma schema + seed + SQL baseline
  packages/shared สูตร KPI + ค่าคงที่ + เวลาไทย
  deploy/         docker-compose dev/prod/prebuilt/backup/monitoring + Dockerfiles
  .github/        CI/CD (typecheck/tests/build/publish/deploy)
  tools/          e2e smoke · PoC · traceability generator
  docs/
    reference/    คู่มือ Markdown + ภาพ
    prompt/       Master Prompt + Phase Prompts
    phase1/       Requirement (FR 137 + NFR 16 + Mapping + TBD)
    phase2/       Architecture (API 136 endpoint, ERD, Security, Deployment, ADR)
    phase3/       UI/UX 36 หน้า + Prototype + glossary
    phase4/       สถานะการพัฒนา P4a + วิธีรัน + ภาพหน้าจอ
```

## Operations

```powershell
# production images
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml --env-file deploy/.env.production up -d --no-build

# daily backup sidecar (02:15 UTC, retention 14d)
docker compose -f deploy/docker-compose.backup.yml --env-file deploy/.env.production up -d

# Prometheus 127.0.0.1:9090 + Alertmanager 127.0.0.1:9093 + Grafana 127.0.0.1:3001
docker compose -f deploy/docker-compose.monitoring.yml --env-file deploy/.env.production up -d

# load baseline (10 VUs / 30s)
docker run --rm --network mcru-nms_default -v "${PWD}/tools/load:/scripts:ro" `
  -e BASE=http://api:4000 -e USERNAME=admin -e PASSWORD="$env:ADMIN_PASSWORD" `
  -e VUS=10 -e DURATION=30s grafana/k6:0.54.0 run /scripts/k6-smoke.js
```

รายละเอียด: [`docs/phase8/`](docs/phase8/README.md)

## ลำดับการอ่าน

1. `docs/phase4/01-implementation-status.md` — สถานะล่าสุด/สิ่งที่ทำได้/ที่ยังขาด
2. `docs/phase4/README.md` — วิธีรัน + บัญชีทดลอง
3. `docs/phase3/01-ui-ux-spec.md` — UI/UX และ Prototype
4. `docs/phase2/01-system-architecture.md` — สถาปัตยกรรม
5. `docs/phase1/01-requirement-specification.md` — ข้อกำหนด 137 + NFR 16
6. `docs/phase1/03-open-questions-tbd.md` — คำถามที่ต้องตอบ (51 ข้อ)
7. `docs/phase8/README.md` — CI/CD, backup, monitoring

## ทดสอบ

```powershell
bun run typecheck
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms_test?schema=public'
$env:INTERNAL_TOKEN='test-token'; $env:NODE_ENV='test'
bun test packages apps/api
bun run e2e        # ต้องรัน API 4000 + Web 3000
```

## กติกาที่ยึด

- **Read-Only** ต่ออุปกรณ์จริง — ไม่ส่งคำสั่งเปลี่ยนค่า
- **ไม่สมมติ** IP/VLAN/จำนวน/สเปก — ใช้ `TBD`
- ทุกข้อกำหนดมีรหัสและอ้างหัวข้อคู่มือ
- ข้อมูลจริง/จำลอง/ทดสอบ แยกและติดป้าย
- Audit แบบ hash chain · RBAC ตรวจที่เซิร์ฟเวอร์ · ไม่มี secret ในโค้ด

> หมายเหตุ: ห้ามย้าย/แก้ไฟล์ใน `D:\NMS_MCRU_deepseek` (ระบบเดิม) จากโฟลเดอร์นี้ — ทั้งสองชุดแยกกันโดยสมบูรณ์
