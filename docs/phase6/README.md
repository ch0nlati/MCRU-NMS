# Phase 6 — Testing & Deployment

| ไฟล์ | เนื้อหา |
|---|---|
| `01-test-report.md` | ผลทดสอบ typecheck/unit/E2E/security/load/backup/Docker + ข้อบกพร่องที่แก้ |
| `02-deployment-runbook.md` | ขั้นตอนติดตั้ง production, env, TLS, backup/restore, upgrade/rollback |
| `03-gate6-report.md` | สรุป Gate 6 และเงื่อนไขก่อนใช้งานจริง |
| `04-prod-uat-report.md` | **Production/UAT validation (images phase7, TLS local, migration, backup, PDF)** |

## คำสั่งหลัก

```powershell
bun test packages apps/api      # 91 tests
bun run typecheck               # 4 packages
bun run e2e                     # 31 screenshots
bun run e2e:responsive          # 20 pages @390–1024
bun run security:check          # 20 checks
bun run load:test               # autocannon 5s
bun run backup:drill            # pg_dump → restore → ตรวจจำนวนแถว
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
# หรือใช้ image ที่ pin แล้ว
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml --env-file deploy/.env.production up -d --no-build
```
