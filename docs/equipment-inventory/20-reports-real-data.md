# Monthly Reports — Real Data Fix

## ปัญหา

หน้า `/reports` แสดงตัวเลขเก่าจาก monthly report ที่สร้างก่อนล้างข้อมูลทดสอบ:

- traffic completeness 7.66%
- detected 100%
- security events จาก seed

## สาเหตุ

`GET /api/v1/reports/monthly` คืน **report ที่บันทึกไว้ใน `monthly_reports`** ไม่ได้ rebuild ทุกครั้ง

## การแก้ไข

1. ลบ security events ที่ `source='seed'` จำนวน 3 รายการ
2. Regenerate monthly report:
   - `2026-12`
   - `2026-11`
3. แก้ banner หน้า `/reports` จาก “ข้อมูลจำลอง” เป็น “รายงานจากฐานข้อมูล NMS”
4. เพิ่มกล่อง notes แสดงเหตุผลเมื่อตัวชี้วัดไม่มีแหล่งข้อมูล
5. แก้ performance note: `simulated` / `Prometheus` / `ยังไม่มีแหล่งข้อมูล (METRICS_PROVIDER=none)`

## ค่าจริงหลัง regenerate

ทั้ง 2026-12 และ 2026-11:

```text
availability: null
mttr: null
detected: null
p95: null
traffic_completeness: 0
rollback: null
satisfaction: null

incidents: 0
changes: 0
security events: 0
interfaces: 0
traffic_daily: 0
```

> ค่า null หมายถึงยังไม่มีแหล่งข้อมูล/ข้อมูลไม่พอ ไม่ใช่ 0
> `traffic_completeness = 0` เพราะยังไม่มี interface และข้อมูลจราจร

## Metrics provider

production ตั้ง:

```text
METRICS_PROVIDER=prometheus
PROMETHEUS_URL=http://prometheus:9090
```

แต่ยังไม่มี interface/traffic data จึงยังไม่มีค่า Availability/95th

## Backup

```text
/opt/mcru-nms/backups/nms-20261201-164242-reports-real.dump
ขนาด: 215,885 bytes
SHA256: f2d848a8be86f570085f3529255258ea3e12248f8ed88eb4c4a389f02cc7f3dd
```
