# Phase 7 — Prisma Migrate + Production Controls

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ (migration) + C1/C3/C4 technical controls** |
| วันที่ | 28 พฤศจิกายน 2569 |
| Migration | `20261128000000_init`, `20261128160000_diagram_groups` |
| Provider | PostgreSQL |

## ไฟล์

| ไฟล์ | เนื้อหา |
|---|---|
| `README.md` | migration/deploy |
| `02-uat-checklist.md` | checklist |
| `03-tls.md` | C1 production TLS/domain |
| `04-wazuh.md` | C3 Wazuh mapping |
| `05-syslog-tls.md` | C4 Syslog TLS |
| `06-uat-signoff.md` | UAT evidence + signature |
| `07-closure.md` | **C1/C3/C4 + UAT closure status** |
| `08-image-build.md` | **Rebuild image หลัง group/PDF/live sync** |

## 1. เปลี่ยนจาก `db push`

| ก่อน | หลัง |
|---|---|
| API container รัน `prisma db push` | รัน `prisma migrate deploy` |
| ไม่มี migration history | มี `_prisma_migrations` + SQL baseline |
| ตรวจย้อนหลังไม่ได้ | ตรวจสถานะ/rollback ตาม migration ได้ |

## 2. Migration

```
packages/db/prisma/migrations/
  20261128000000_init/
    migration.sql
  20261128160000_diagram_groups/
    migration.sql
  migration_lock.toml
```

- `20261128000000_init` สร้าง schema เริ่มต้น 48 ตาราง
- `20261128160000_diagram_groups` เพิ่ม `diagram_nodes.parentId` + FK self-relation
- ตรวจ drift กับ schema: **No difference detected**

## 3. Deployment

### ฐานข้อมูลใหม่ (แนะนำ)
```powershell
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml `
  --env-file deploy/.env.production up -d --no-build
```

API จะรัน `migrate deploy` อัตโนมัติก่อนเริ่ม

### ฐานข้อมูลเดิมที่ schema ตรงกับ baseline

ทำครั้งเดียว (ห้ามรัน init SQL กับ DB ที่มีตารางอยู่แล้ว):

```powershell
docker compose ... exec api bun run --cwd packages/db migrate:baseline
docker compose ... restart api
```

> ถ้า schema เดิมไม่ตรง baseline ให้สร้าง migration ใหม่ด้วย `migrate diff` แล้ว apply — ห้าม baseline ข้าม

### Dev

```powershell
bun run db:migrate          # deploy migration
bun run --cwd packages/db migrate:dev --name add_x
bun run db:migrate:status
```

`db:push` ยังเหลือไว้สำหรับ dev iteration เท่านั้น — ห้ามใช้ production

## 4. หลักฐาน

- Fresh DB `nms_migrate_test` → `migrate deploy` สำเร็จ (2 migrations)
- 48 tables, `_prisma_migrations` finished 2 rows
- `migrate diff` = no difference
- dev/test baseline + apply group migration แล้ว
- Docker image API มี migrations และใช้ `migrate:deploy`

## 5. Rollback

1. หยุด API
2. คืน backup ก่อน migration
3. deploy image รุ่นก่อน
4. `prisma migrate resolve --rolled-back <migration>` เฉพาะกรณีที่เหมาะสม
5. ตรวจ health/login

## 6. กฎถัดไป

- ทุก schema change ต้องมี migration ใหม่ (ไม่แก้ migration ที่ apply แล้ว)
- ใช้ expand/contract สำหรับ column ที่ production ใช้งาน
- ก่อน release: `bun run db:migrate:status` ต้องไม่มี pending/failed
- Backup ก่อน migrate production ทุกครั้ง
