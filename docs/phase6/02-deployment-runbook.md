# Phase 6 — Deployment Runbook (Production)

## 1. สถาปัตยกรรม

```
Internet/LAN
   │ 80/443
[Caddy] ── /api/* ──> [API :4000 Bun/Elysia] ──> [PostgreSQL :5432]
   │                        │
   └── /* ──> [Web :3000]   ├─ /data/config-repo (Git)
                            └─ /internal/* (ไม่เปิดผ่าน Caddy)
```

- Caddy ทำ TLS อัตโนมัติ (Let's Encrypt) และ security headers
- API/Web ไม่ publish port สู่อินเทอร์เน็ต (เฉพาะ Caddy)
- Syslog UDP เปิดเฉพาะเมื่อตั้ง `SYSLOG_UDP_PORT`

## 2. สิ่งที่ต้องเตรียม

| รายการ | ขั้นต่ำ |
|---|---|
| Docker Engine + Compose v2 | Docker 24+ |
| DNS | ชี้ `DOMAIN` มาที่เซิร์ฟเวอร์ |
| Port | 80/tcp, 443/tcp (+ 5514/udp ถ้าใช้ Syslog) |
| CPU/RAM | 2 vCPU / 4 GB (แนะนำ 4 vCPU / 8 GB) |
| Disk | 50 GB+ (traffic metadata 90 วัน) |

ไฟล์ที่ใช้: `deploy/Dockerfile.api`, `deploy/Dockerfile.web`, `deploy/docker-compose.prod.yml`, `deploy/Caddyfile`, `deploy/.env.production.example`

## 3. เตรียม env

```bash
cd greenfield
cp deploy/.env.production.example deploy/.env.production
# แก้ DOMAIN, POSTGRES_PASSWORD
openssl rand -hex 32     # MASTER_KEY (64 hex)
openssl rand -hex 24     # INTERNAL_TOKEN
```

**ห้าม commit** `deploy/.env.production` (อยู่ใน `.gitignore` แล้ว) — สำรองคู่กับ backup

## 4. Deploy ครั้งแรก

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
docker compose -f deploy/docker-compose.prod.yml ps
```

API container จะรัน `prisma migrate deploy` อัตโนมัติก่อนเริ่ม (ต้องมี migration history — ดู `docs/phase7/README.md`)

> ฐานข้อมูลเดิมที่ยังไม่มี `_prisma_migrations` แต่ schema ตรง baseline: รัน `migrate:baseline` ครั้งเดียวก่อน restart API (ห้ามรัน init SQL กับ DB ที่มีตารางแล้ว)

### ตรวจสุขภาพ

```bash
docker compose exec api bun -e "const r=await fetch('http://127.0.0.1:4000/internal/health'); console.log(await r.text())"
curl -I https://<DOMAIN>/login
```

### สร้างผู้ดูแลคนแรก (production — ไม่ใช้ seed)

```bash
docker compose exec \
  -e BOOTSTRAP_ADMIN_USERNAME=admin \
  -e BOOTSTRAP_ADMIN_PASSWORD='<รหัสยาว ≥12>' \
  -e BOOTSTRAP_ADMIN_NAME='ผู้ดูแลระบบ' \
  api bun run tools/bootstrap-admin.ts
```

> seed (`bun run --cwd packages/db seed`) มีข้อมูลตัวอย่าง/รหัส dev — **ห้ามใช้ใน production** ยกเว้น staging
> `bootstrap-admin.ts` สร้าง permission/role พื้นฐานให้อัตโนมัติ (ไม่ต้อง seed demo) — ถ้ามี admin อยู่แล้วจะไม่สร้างซ้ำ

## 5. TLS / Domain

- ตั้ง `DOMAIN=nms.example.ac.th` ใน `.env.production`
- เปิด 80/443 และให้ DNS ชี้ถูก → Caddy ขอ cert อัตโนมัติ
- ถ้าต้องใช้ cert ภายใน ให้แก้ `Caddyfile` เป็น `tls internal` (ต้องติดตั้ง CA ให้เครื่องลูกข่าย)
- `/internal/*` ถูกบล็อกที่ Caddy เสมอ

## 6. Syslog จากอุปกรณ์

```env
SYSLOG_UDP_PORT=5514
SYSLOG_TCP_PORT=0        # เปิด 5515 ถ้าต้องการ TCP
# SYSLOG_TLS_PORT=6514 + SYSLOG_TLS_CERT/KEY
```

เปิด firewall UDP 5514 จากอุปกรณ์เท่านั้น และตั้ง syslog destination มาที่เซิร์ฟเวอร์
ตรวจ: `GET /internal/health` → `syslog.running=true`, `received/parsed`

## 7. Backup / Restore

### Backup รายวัน (cron บน host)

```bash
docker exec mcru-nms-db-1 pg_dump -U nms -d nms -Fc -f /tmp/nms-$(date +%F).dump
docker cp mcru-nms-db-1:/tmp/nms-$(date +%F).dump /backup/
docker exec mcru-nms-db-1 rm -f /tmp/nms-$(date +%F).dump
```

เก็บนอกเครื่อง (S3/NAS) และทดสอบ restore ทุกไตรมาส

### Restore drill (สคริปต์พร้อมใช้)

```bash
docker compose exec api bun run tools/backup/backup-restore.mjs
```
(ต้องมี Docker socket/container name ตาม env `PG_CONTAINER`)

### Restore จริง

```bash
docker compose stop api web
docker compose exec db dropdb -U nms --if-exists nms
docker compose exec db createdb -U nms nms
docker cp /backup/nms-YYYY-MM-DD.dump mcru-nms-db-1:/tmp/nms.dump
docker compose exec db pg_restore -U nms -d nms --no-owner --no-privileges /tmp/nms.dump
docker compose start api web
```

## 8. Upgrade / Rollback

```bash
# backup ก่อนทุกครั้ง
git pull
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
# ตรวจ health + login
```

- API รัน `prisma migrate deploy` อัตโนมัติ
- ก่อนอัปเกรด: backup → ตรวจ `migrate:status` → deploy; ถ้า migration ใหม่ล้มเหลวให้ restore backup
- ถ้าต้อง rollback: `git checkout <tag>` → build ใหม่ → restore backup ถ้า schema เปลี่ยน
- แนะนำ tag image ก่อน deploy: `docker tag mcru-nms-api:latest mcru-nms-api:<version>`

## 9. Logs / Monitoring

```bash
docker compose logs -f api
docker compose logs -f web
docker compose logs -f caddy
```

- Health: `/internal/health` (ภายใน), Caddy ตรวจ web
- Scheduler: email/retention/push/SIEM ทุก 15 นาที (ดู `/admin/email`)
- แจ้งเตือน API ล่ม: ใช้ uptime monitor ภายนอกยิง `/api/v1/health` (ผ่าน Caddy)

## 10. ข้อจำกัดที่ต้องรู้

1. ใช้ Prisma Migrate แล้ว (Phase 7) — ห้าม `db push` บน production
2. PDF ใช้ Chromium + ฟอนต์ไทย (`fonts-thai-tlwg`) ที่ติดตั้งใน API image แล้ว — ตรวจสอบด้วย `docker compose exec api chromium --version`
3. TLS syslog ต้องเตรียม cert/key และ CA
4. Wazuh ต้องปรับ mapping ตามเวอร์ชัน

## 11. PDF ใน container

API image ติดตั้ง `chromium` และ `fonts-thai-tlwg` พร้อม `CHROME_PATH=/usr/bin/chromium` แล้ว
ถ้าต้องการแยก service/สเกล: เปลี่ยน `pdf.ts` ไปเรียก Gotenberg (`gotenberg/gotenberg:8`) แทน Chrome ในเครื่อง

## 12. Checklist ก่อนเปิดใช้

- [ ] เปลี่ยน `POSTGRES_PASSWORD`, `MASTER_KEY`, `INTERNAL_TOKEN`
- [ ] DNS + TLS ทำงาน
- [ ] bootstrap admin แล้วและเปลี่ยนรหัส
- [ ] ปิด port 4000/3000 จากภายนอก (compose ไม่ publish)
- [ ] ตั้ง backup รายวัน + ทดสอบ restore
- [ ] เปิด Syslog firewall เฉพาะอุปกรณ์
- [ ] ตรวจ `/internal/health` และ `/login`
- [ ] ทดสอบ `/reports` PDF (Chromium ใน image) และ Excel
- [ ] ตั้ง backup รายวัน + ทดสอบ restore
- [ ] เปิด Syslog firewall เฉพาะอุปกรณ์
