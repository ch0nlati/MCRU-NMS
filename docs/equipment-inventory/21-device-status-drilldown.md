# Dashboard Device Status Drill-down

## สิ่งที่เพิ่ม

Dashboard card ต่อไปนี้คลิกได้:

- อุปกรณ์ทั้งหมด → `/devices`
- ออนไลน์ → `/devices/status?state=online`
- ออฟไลน์ → `/devices/status?state=offline`
- Warning → `/devices/status?state=warning`
- Incident / Alert → หน้าทะเบียนที่เกี่ยวข้อง

## หน้า report

`/devices/status`

- แสดงรายชื่ออุปกรณ์ตามสถานะ
- แสดง IP, ประเภท, layer, source, location
- แท็บ Online / Offline / Warning / ทั้งหมด
- Export CSV
- ตัวเลขใช้ logic เดียวกับ `/api/v1/dashboard/live`

API:

```text
GET /api/v1/dashboard/devices?state=online|offline|warning|all
GET /api/v1/dashboard/devices/export?state=...
```

## ตรวจสอบ production

```text
total: 103
online: 55
offline: 48
warning: 0
provider: prometheus
```

API filter:

```text
state=online   → 55 rows
state=offline  → 48 rows
state=warning  → 0 rows
state=all      → 103 rows
```

UI ทดสอบแล้ว:

```text
คลิก card Online → /devices/status?state=online
หัวข้อ: อุปกรณ์ออนไลน์
Export CSV: devices-online.csv
```
