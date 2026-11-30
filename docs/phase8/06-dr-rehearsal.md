# DR Restore Rehearsal — 30 Nov 2026

## 1. Scenario

กู้ระบบจาก backup จริงลง **staging DB** โดยไม่แตะ production:

- source: `backups/nms-20261129T021500Z.dump`
- target DB: `nms_restore_stage` (ใน container `mcru-nms-db-1`)
- staging API: container ชั่วคราว `mcru-nms-restore-api` port `4001`
- production stack ยังทำงานปกติ

## 2. Steps

1. copy dump เข้า DB container
2. `createdb nms_restore_stage`
3. `pg_restore --no-owner --no-privileges`
4. start API image ด้วย `DATABASE_URL` ชี้ staging
5. login admin + เรียก API
6. create/delete diagram
7. cleanup container/DB

## 3. Results

| รายการ | ผล |
|---|---|
| Restore | สำเร็จ |
| `_prisma_migrations` | 2 |
| users | 1 |
| API health | 200 |
| Login admin | ผ่าน |
| `/api/v1/diagrams` | 200, 0 รายการ |
| Create diagram | ผ่าน |
| Delete diagram | ผ่าน |
| Production impact | ไม่มี |

หลักฐาน log:

```
restore_health=200
[api] MCRU-NMS listening on :4001
login_user=admin
restore_env=production db=up version=0.1.0
created=DR rehearsal
deleted=true
```

## 4. หมายเหตุ

- Backup ที่ใช้เป็นรอบ **02:15 UTC** ที่ cron สร้างจริง
- Staging API ใช้ image production `mcru-nms-api:phase7`
- หลังทดสอบลบ container/DB staging แล้ว
- ควรทำ rehearsal นี้ทุกไตรมาส และเก็บผลในเอกสาร UAT
