# Availability KPI Drill-down

## หน้า

```text
/kpi/availability
```

เข้าจาก Dashboard:

```text
ตัวชี้วัดเดือนนี้ → Availability → ดูรายละเอียด target →
```

## API

```text
GET /api/v1/kpi/availability/targets
```

## ข้อมูลต่อ target

- Device (ถ้าพบใน NMS)
- IP / instance
- Job
- Availability 30 วัน
- Downtime 30 วัน (นาที)
- สถานะล่าสุด Online/Offline

## สูตร

```text
ต่อ target: avg_over_time(up[30d]) × 100
รวม: avg(avg_over_time(up[30d])) × 100
Downtime: (100 - availability) / 100 × 43200 นาที
```

## ค่าที่ตรวจ

```text
Availability เฉลี่ย: 55.458%
Target ทั้งหมด: 108
Online ตอนนี้: 60
Offline ตอนนี้: 48
```

## ตัวกรอง

- ค้นหา Device / IP / Instance / Job
- ทั้งหมด
- Offline ตอนนี้
- ต่ำกว่าเป้า 99.5%

## หมายเหตุ

- ตัวเลข 117 อุปกรณ์ใน Dashboard คืออุปกรณ์ในทะเบียน NMS
- Availability 108 targets คือ target ที่ Prometheus monitor เท่านั้น
- อุปกรณ์ที่ไม่มี target จะไม่ถูกนับใน Availability
