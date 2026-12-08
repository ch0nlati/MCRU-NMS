# Interface Drill-down

## เพิ่มหน้า

```text
/devices/[deviceId]/interfaces
```

เข้าจาก Dashboard:

```text
การ์ด “ปริมาณการใช้ 24 ชม.”
→ ดูรายละเอียด Interface ทั้งหมด →
```

## ข้อมูลที่แสดง

- ชื่ออุปกรณ์, IP, type, layer, status
- จำนวน Interface (เฉพาะความเร็ว > 0)
- Oper Status Up
- Utilization สูงสุด
- ตารางต่อ Interface:
  - ifName
  - alias
  - speed
  - oper status
  - utilization ปัจจุบัน
  - throughput
  - 95th 24 ชม.
  - 95th 30 วัน
  - sparkline 24 ชม.
  - note เมื่อไม่มีข้อมูล

## API

```text
GET /api/v1/performance/links?deviceId=<uuid>
```

- กรองเฉพาะ interface ของอุปกรณ์นั้น
- ยังใช้ข้อมูลจริงจาก Prometheus / SNMP

## ตรวจสอบ production

```text
device: MCRU-Core-Huawei
interfaces: 102
หน้าโหลดได้
ลิงก์จาก Dashboard ทำงาน
```
