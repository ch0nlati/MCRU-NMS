# Automated Daily Backup

## 1. สถาปัตยกรรม

```
db (postgres:16)
  ↑ pg_dump
backup container (postgres:16-alpine + cron)
  ├─ /backups/nms-YYYYMMDDTHHMMSSZ.dump   (custom format)
  ├─ .dump.sha256
  ├─ last-success.json
  └─ last-success.prom  (ให้ node-exporter อ่าน)
```

- Schedule: **02:15 UTC** ทุกวัน (`BACKUP_HOUR` เปลี่ยนชั่วโมงได้)
- Retention: **14 วัน** (`BACKUP_RETENTION_DAYS`)
- เก็บนอก volume ฐานข้อมูลที่ `greenfield/backups/`
- Backup ตรวจ `pg_restore -l` ทุกครั้งก่อน mark success

## 2. เปิดใช้

```powershell
docker compose -f deploy/docker-compose.backup.yml `
  --env-file deploy/.env.production up -d
```

ตรวจ:

```powershell
docker logs mcru-nms-backup-1 --tail 20
Get-ChildItem backups
Get-Content backups/last-success.json
```

## 3. Manual backup

```powershell
docker compose -f deploy/docker-compose.backup.yml `
  --env-file deploy/.env.production run --rm `
  --entrypoint sh backup /scripts/backup.sh
```

## 4. Restore

```powershell
# 1) stop write traffic
docker compose ... stop api

# 2) restore ลง DB ใหม่ (แนะนำ)
docker exec mcru-nms-db-1 createdb -U nms nms_restore
docker cp backups/<file>.dump mcru-nms-db-1:/tmp/restore.dump
docker exec mcru-nms-db-1 pg_restore -U nms -d nms_restore \
  --no-owner --no-privileges /tmp/restore.dump

# 3) ตรวจ
docker exec mcru-nms-db-1 psql -U nms -d nms_restore -c "\dt"
```

หรือ restore ทับ DB เดิม (หยุด API ก่อน):

```bash
pg_restore -U nms -d nms --clean --if-exists --no-owner --no-privileges /tmp/restore.dump
```

## 5. ผลทดสอบ

| รายการ | ผล |
|---|---|
| dump | 113,368 bytes |
| sha256 | ตรงกับไฟล์ |
| `pg_restore -l` | ผ่าน |
| restore เข้า `nms_restore_test` | ผ่าน 48 tables / 2 migrations |
| scheduled backup จริง | `nms-20261129T021500Z.dump` (02:15 UTC) |
| DR rehearsal staging API | login/create/delete diagram ผ่าน |
| heartbeat `.prom` | มี timestamp + size |
| cron container | `daily 02:15 UTC` |

> ควรคัดลอก `backups/` ไป offsite (S3/NAS) และทดสอบ restore ทุกไตรมาส
