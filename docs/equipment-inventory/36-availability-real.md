# Availability SLA จาก Prometheus

## แหล่งข้อมูล

```text
Prometheus metric: up
ช่วงเวลา: 30 วัน
สูตร: avg(avg_over_time(up[30d])) * 100
```

## KPI

```text
Availability: 54.058%
เป้า: ≥ 99.5%
สถานะ: ไม่ผ่านเป้า
down โดยประมาณ: 19,847 นาที
```

## หน้า Dashboard

- KPI Availability แสดงค่าปัจจุบันแล้ว
- ระบุแหล่งข้อมูล “Prometheus up 30 วัน”
- ไม่แสดง “—” อีกเมื่อ Prometheus พร้อม

## รายงานประจำเดือน

- regenerate รายงาน `2026-12`
- KPI Availability ใช้ค่าเดียวกับ Dashboard
- note ระบุว่าคำนวณจาก `up` เฉลี่ยทุก target

## ข้อจำกัด

ค่านี้เป็นค่าเฉลี่ยของ target ที่ Prometheus monitor ไม่ใช่ SLA รายบริการ/WAN
โดยเฉพาะอุปกรณ์ที่ยังไม่ถูกเพิ่มเป็น target จะไม่ถูกรวม
