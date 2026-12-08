# WLC AP Drill-down

## หน้า

```text
/wlc/aps?state=offline
/wlc/aps?state=online
/wlc/aps?state=all
```

เข้าจาก Dashboard:

```text
การ์ด Access Point / ผู้ใช้
→ คลิกจำนวน AP หลุด หรือ “ดูรายละเอียด AP”
```

## ข้อมูล

- AP name
- MAC
- Site
- IP
- Model
- State (`nor` = online, `fault`/`idle` = offline)

## API

```text
GET /api/v1/wlc/aps?state=offline
```

## Snapshot

- Collector อ่าน `display ap all` จาก WLC ACC1
- เก็บใน `wlc_ap_snapshots`
- แทนที่ทั้งชุดทุกครั้งที่ collector ทำงาน
- รันทุก 5 นาที

## ผลตรวจ

```text
AP ทั้งหมด: 741
Online: 681
Offline: 60
หน้า /wlc/aps?state=offline แสดงรายการ AP ได้
```
