# Dashboard Data Consistency Fix

## อาการ

หน้า Dashboard แสดงข้อมูลขัดกัน:

- สถานะการเชื่อมต่อ: `เชื่อมแล้ว (prometheus)`
- การ์ดลิงก์/24 ชม.: `รอเชื่อม Collector`
- Availability: `รอคำนวณจาก Polling`

## สาเหตุ

- Prometheus เชื่อมได้จริง (`healthy=true`)
- แต่ `interfaces` ในฐานข้อมูล = 0
- จึงไม่มี `traffic`/time-series และ Availability
- UI แสดงข้อความ “รอเชื่อม Collector” ทั้งที่เชื่อมแล้ว

## การแก้ไข

API `/api/v1/dashboard/live` เพิ่ม:

```json
{ "interfaces": { "count": 0 } }
```

UI ใช้สถานะจริง:

- Prometheus เชื่อมแล้ว + interface 0:
  > เชื่อม Prometheus แล้ว แต่ยังไม่มี Interface ในทะเบียน (0) — เพิ่มอุปกรณ์/Interface ก่อน
- Prometheus เชื่อมแล้ว + มี interface แต่ไม่มี time-series:
  > เชื่อม Prometheus แล้ว แต่ยังไม่มี time-series จาก Interface
- ยังไม่เชื่อม:
  > รอเชื่อม Collector (Prometheus + blackbox_exporter)
- Availability ไม่มี metric:
  > ยังไม่มี metric Availability/WAN ใน Prometheus

## ตรวจสอบ production

```text
provider: prometheus
healthy: true
traffic: null
interfaces: { count: 0 }
devices: { total: 103, online: 55, offline: 48, warning: 0 }
```

UI ตรวจแล้ว:

```text
has_interface_note=true
has_availability_note=true
still_waiting_collector=false
```

## หมายเหตุ

ตัวเลข Online 55 / Offline 48 มาจาก Prometheus `up` metric
แต่ยังไม่มี Interface/Traffic data สำหรับกราฟ Utilization/Availability
