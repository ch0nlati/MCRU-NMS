# Monthly Report — Real Data Fix

## ปัญหาที่พบ

- `traffic_completeness = 0%` แต่ `missingDays = 0`
- KPI 95th = `—`
- Section 3 Top 95th ว่าง
- ข้อความบอกว่า “Availability/95th ต้องมี Prometheus” ทั้งที่ Prometheus เชื่อมแล้ว

## สาเหตุ

- `trafficCompleteness` เดิมนับ Interface ทั้งหมด รวม LoopBack/Console
- Report builder ไม่ดึง P95 จาก Prometheus สำหรับ provider `prometheus`
- Report ที่เก็บใน `monthly_reports` เป็นข้อมูลรุ่นก่อนแก้

## การแก้ไข

- Accounting นับเฉพาะ `ifHighSpeedMbps > 0`
- Report builder คำนวณ 95th จาก Prometheus สำหรับ Core/Distribution 5 ลิงก์แรก
- Regenerate รายงาน `2026-12`

## ผลลัพธ์จริง

```text
p95: 0.4% (ผ่าน ≤70%)
traffic completeness: 0%
expected: 15,930 วัน-ลิงก์
present: 0
missing: 15,930
interfaces: 177
Availability: — (ยังไม่มี SLA metric)
Top 95th:
  MCRU-Core-Huawei / 100GE2/0/0 0.4%
  MCRU-Core-Huawei / 100GE2/0/1 0.3%
  MCRU-Core-Huawei / 100GE2/0/2 0.0%
```

`0%` ของ traffic completeness เป็นค่าจริง เพราะยังไม่มี `traffic_daily`
ไม่ใช่ `missingDays = 0`

## หมายเหตุ

- Availability ยังไม่มี metric ระดับ SLA
- ต้องมี Daily Traffic Collector เพื่อให้ completeness > 0
- Report notes ระบุข้อจำกัดแล้ว
