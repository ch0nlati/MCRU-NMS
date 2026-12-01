# Production Backup

## Backup ล่าสุด

```text
Path:   /opt/mcru-nms/backups/nms-20261201-105706.dump
Format: PostgreSQL custom (-Fc)
Size:   175,540 bytes
SHA256: 8564a8b731bc687dc232531397e529005e7b83e5fc4d38087ec03cf5641facda
Mode:   600 (chonlati)
```

คำสั่งที่ใช้:

```bash
docker exec mcru-nms-db-1 pg_dump -U nms -d nms -Fc > /opt/mcru-nms/backups/nms-$(date +%Y%m%d-%H%M%S).dump
```

## Restore (ทดสอบในฐานข้อมูลแยกก่อน)

```bash
docker exec -i mcru-nms-db-1 pg_restore -U nms -d nms_restore --clean --if-exists < backup.dump
```

ห้าม restore ทับฐานข้อมูล production โดยไม่สำรองข้อมูลปัจจุบันก่อน

## ข้อควรปฏิบัติ

- เก็บสำเนานอก server (offsite)
- ตรวจสอบ backup รายสัปดาห์
- จำกัดสิทธิ์ไฟล์ 600
- ห้าม commit ไฟล์ dump เข้า Git
