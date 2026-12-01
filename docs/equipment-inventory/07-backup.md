# Production Backup

## Backup ล่าสุด (หลังแก้รายงาน)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-164242-reports-real.dump
Size:   215,885 bytes
SHA256: f2d848a8be86f570085f3529255258ea3e12248f8ed88eb4c4a389f02cc7f3dd
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (หลัง topology final)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-152701-topology-final.dump
Size:   199,328 bytes
SHA256: c781a87a86c1234ac3d879f1da0ea80c092513ff6309b1870bdddbcf506d654e
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (หลังจัด layout topology)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-151948-topology-layouts.dump
Size:   193,060 bytes
SHA256: 49718cd69cdbe5036d337e0ee0de46ccfa9dcd946d4981a5997aaa68d0e0c0e9
Mode:   600 (chonlati)
```

## Backup ก่อนจัด layout

```text
Path:   /opt/mcru-nms/backups/nms-20261201-151914-pre-topology-layout.dump
Size:   191,578 bytes
SHA256: 97bec188a08aa0ad791a60704b4c4cdb76ccbbcef73bd027ed53c1304858bd58
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (หลังลบ test data)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-120941-clean71.dump
Size:   169,172 bytes
SHA256: 88304a19b20622c1061ef550c4868756236f33ceede44b1c365be10fb6f881d3
Mode:   600 (chonlati)
```

## Backup ก่อนลบ test data

```text
Path:   /opt/mcru-nms/backups/nms-20261201-120927-pre-test-cleanup.dump
Size:   190,787 bytes
SHA256: 2ff7458421b4ec3edb09294424e8acf5a6be12f97c36a82c2e92e47267097a78
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (หลังสร้าง Loopback diagram)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-114519-loopback.dump
Size:   183,676 bytes
SHA256: dfa26ee3faf28972c14c6ee01a294aa8d845fa5f0d31540917bde6b3d76c4963
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (98 verified)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-113142-98verified.dump
Size:   181,429 bytes
SHA256: 93bfda8cf48295b940ff2f5e3b8a19924be961404e455a76746ffe89cc2527ea
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (หลัง bulk verify 18)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-111749-18verified.dump
Size:   178,662 bytes
SHA256: 3ed6779545875ec77f472c9182d2734f0b32d221e31867b10e637f2b019d7d8e
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (97 rows)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-110651-97.dump
Size:   177,274 bytes
SHA256: 24cbae436fa55ba8ee1789fb8c536bb1131e98fc6193e99526a2bf3e094cdd23
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (79 rows)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-110535-79.dump
Size:   176,882 bytes
SHA256: c0ff2148655ea2b523705077f3b52d0c749306471d61ad53ead8ea5168e51c07
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (55 rows)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-110237-55.dump
Size:   176,376 bytes
SHA256: b62e1d4b42e6a90a7679ecea5300f8271f654a93c231efec927d7e46eb8cb2b5
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (54 rows)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-110149-54.dump
Size:   176,347 bytes
SHA256: 7b77ea6be1e09139b00f1e7c05c4d739bfcf7aec5da80737e1ee7e8ed23d5164
Mode:   600 (chonlati)
```

## Backup ก่อนหน้า (46 rows)

```text
Path:   /opt/mcru-nms/backups/nms-20261201-105706.dump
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
