# Phase 6 — Production/UAT Validation (Phase 2H build)

| รายการ | ค่า |
|---|---|
| วันที่ | 28 พฤศจิกายน 2569 |
| Docker | 29.8.1 · Compose project `mcru-nms` |
| Images | `mcru-nms-api:phase7`, `mcru-nms-web:phase7` |
| สภาพแวดล้อม | local staging (`DOMAIN=localhost`) — TLS internal CA |

## 1. ผลตรวจ

| ตรวจ | ผล | หลักฐาน |
|---|---|---|
| API image | ผ่าน | 2.44 GB, `/usr/bin/chromium`, `net-snmp` |
| Web image | ผ่าน | standalone, `/login` 200 |
| HTTPS/TLS | ผ่าน local | `https://localhost/login` 200; HTTP → 308 |
| Caddy headers | ผ่าน | `X-Frame-Options: DENY`, CSP/Permissions-Policy |
| Internal path blocked | ผ่าน | `/internal/health` = 404 ผ่าน Caddy |
| Bootstrap RBAC | ผ่าน | `tools/bootstrap-admin.ts` สร้าง permission/role ได้เอง |
| Bootstrap admin | ผ่าน | users=1, super_admin, 47 permissions |
| Login prod | ผ่าน | 200 + session/CSRF |
| **Prisma Migrate** | **ผ่าน** | fresh DB: 48 tables, `_prisma_migrations` finished, status up to date |
| Backup/restore | ผ่าน | 48 tables, users=1 ตรงกัน |
| PDF ไทย | ผ่าน | `/tmp/pdf-smoke.pdf` 47,889 bytes `%PDF-` |
| Syslog UDP | ผ่าน | host 5516 → API 5516/udp |
| **Syslog TLS (C4)** | **ผ่าน local CA** | TLSv1.3 + CA verify, `received.tls=1` |
| **Caddy HSTS (C1)** | **ผ่าน** | `max-age=31536000; includeSubDomains` |
| **Wazuh mapping (C3)** | **ผ่าน mock** | level 12 → critical, agent → device, idempotent |
| Dev users | ไม่มี | production มีเฉพาะ admin |

## 2. สิ่งที่แก้ระหว่างตรวจ

- Docker API image ขาด `node_modules/@mcru/db` ที่ root → bootstrap จาก tools ไม่ได้; เพิ่ม symlink `@mcru/db`, `@mcru/shared` ที่ root
- Compose syslog mapping ผิด (Caddy 5514 แต่ API ฟัง 5516) → ย้าย port ไป API
- Bootstrap production ไม่มี role/permission → `bootstrap-admin.ts` สร้าง RBAC พื้นฐานก่อนสร้าง admin
- เพิ่ม `deploy/docker-compose.prebuilt.yml` สำหรับ deploy image ที่ pin แล้ว

## 3. คำสั่ง

```powershell
# 1) build image
docker build -f deploy/Dockerfile.api -t mcru-nms-api:phase7 .
docker build -f deploy/Dockerfile.web -t mcru-nms-web:phase7 --build-arg API_INTERNAL_URL=http://api:4000 .

# 2) start (ใช้ image ที่ build แล้ว)
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml --env-file deploy/.env.production up -d --no-build

# 3) bootstrap ครั้งแรก
docker compose ... exec api env BOOTSTRAP_ADMIN_USERNAME=admin BOOTSTRAP_ADMIN_PASSWORD='<strong>' bun run tools/bootstrap-admin.ts

# 4) PDF smoke
docker compose ... exec api bun run tools/pdf-smoke.ts

# 5) backup/restore prod
$env:PG_CONTAINER='mcru-nms-db-1'; $env:PG_DB='nms'; bun run backup:drill
```

## 4. ยังต้องทำก่อน production จริง

1. **C1**: ตั้ง `DOMAIN`/DNS จริง + certificate สาธารณะ (ตอนนี้ localhost/internal CA)
2. **C3**: Wazuh จริง + field mapping
3. **C4**: Syslog TLS cert/CA (UDP ผ่านแล้ว)
4. เปลี่ยน admin password และเก็บใน password manager
5. backup รายวันจริง (script ผ่านแล้ว)
6. UAT sign-off ตาม `docs/phase7/02-uat-checklist.md`

> หมายเหตุ: `.env.production` และรหัส admin อยู่ในเครื่อง local เท่านั้น (`.tmp/prod-admin-password.txt`) ไม่ commit

