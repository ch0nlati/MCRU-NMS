# Equipment Inventory — Installation & Test Cases

## 1. Migration

```bash
cd /opt/mcru-nms
docker compose -f deploy/docker-compose.prod.yml \
  -f deploy/docker-compose.prebuilt.yml \
  --env-file deploy/.env.production pull api
docker compose ... up -d --no-build api
```

API startup รัน `prisma migrate deploy` อัตโนมัติ

Migration:

```text
packages/db/prisma/migrations/20261201033154_equipment_inventory/
```

## 2. Seed Lookup

```bash
docker compose ... run --rm api bun run db:seed
```

สร้าง:

- equipment_types 10 รายการ
- equipment_statuses 4 รายการ
- data_sources 4 รายการ
- locations เริ่มต้น 2 รายการ

## 3. Seed ข้อมูลที่ผู้ใช้ส่ง

ผู้ใช้ส่ง **46 รายการ** (ไม่ใช่ 19) — นำเข้าครบแล้ว

```text
total: 46 · created: 46 · updated: 0
```

ไฟล์: `05-supplied-46.csv`

สถานะ `pending`, source `imported`, type `access_switch` ตามที่ระบุในเอกสาร deployment

## 4. Environment

ไม่ต้องเพิ่ม env ใหม่; ใช้ `DATABASE_URL`, `SESSION`, `MASTER_KEY`, `INTERNAL_TOKEN` เดิม

## 5. Test Cases

| ID | Test | Expected |
|---|---|---|
| EQ-01 | สร้างอุปกรณ์ถูกต้อง | 200 + audit |
| EQ-02 | ชื่อซ้ำ | 409 |
| EQ-03 | IP ซ้ำ | 409 |
| EQ-04 | IP ผิดรูปแบบ | 400 |
| EQ-05 | IPv6 | 200 |
| EQ-06 | แก้ไข version ถูก | 200 |
| EQ-07 | แก้ไข version เก่า | 409 |
| EQ-08 | Viewer สร้าง | 403 |
| EQ-09 | Viewer ลบ | 403 |
| EQ-10 | Admin ลบ | 200 + soft delete |
| EQ-11 | ดูหลังลบ | 404 |
| EQ-12 | Filter q/type/status/source | ตรงเงื่อนไข |
| EQ-13 | Sort/Pagination | ถูกต้อง |
| EQ-14 | Statistics | ตัวเลขตรง |
| EQ-15 | Import CSV ถูกต้อง | created > 0 |
| EQ-16 | Import IP ผิด | errors มี row |
| EQ-17 | Export CSV | มี header |
| EQ-18 | Export XLSX | ไฟล์ .xlsx |
| EQ-19 | Export PDF | ไฟล์ .pdf |
| EQ-20 | Audit create/update/delete | มี record |
| EQ-21 | Lookup IDs | string ไม่เป็น BigInt |
| EQ-22 | Demo badge | source=simulated |
| EQ-23 | 46 rows exact | 46/46 ผ่าน |

## 6. Test Results

- `bun test`: **99 pass / 0 fail**
- Equipment API tests: 6 tests
- Web build: ผ่าน
- API smoke: create/list/put/delete/stats 200

## 7. Production Checklist

- [x] Migration applied
- [x] Lookup seeded
- [x] 46-row CSV imported
- [x] `/inventory` smoke test
- [x] RBAC viewer/editor/admin
- [x] Export PDF/XLSX
- [x] Audit verification (API tests)
- [x] Backup production (ดำเนินการหลัง migration; ดู `07-backup.md`)
