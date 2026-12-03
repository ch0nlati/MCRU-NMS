# Performance Page — Real Data Notes

## การแก้ไข

- เปลี่ยน banner เป็น `ข้อมูลจริง — Prometheus / SNMP Exporter` เมื่อ provider เป็น prometheus
- เพิ่มกล่อง **วิธีอ่านค่าหน้านี้** อธิบาย:
  - Utilization จาก `rate(ifHCInOctets + ifHCOutOctets)` 5 นาที
  - 95th 24 ชม./30 วัน
  - Throughput และความหมายของ `—`
  - เกณฑ์สี เขียว/ส้ม/แดง และ Down
- อธิบาย Availability ว่าเป็นค่าเฉลี่ย `up` ของทุก target ยังไม่ใช่ SLA ต่อลิงก์
- แสดงเฉพาะ Interface ที่ `ifHighSpeedMbps > 0`
- เรียง Interface ตามความเร็วสูงสุดก่อน เพื่อให้ 100GE อยู่ต้นหน้า
- ลบข้อความเก่าที่บอกว่า Prometheus adapter ยังเป็นงานถัดไป

## ข้อมูล production

```text
provider: prometheus
links tracked: 102
first link: MCRU-Core-Huawei · 100GE2/0/0
speed: 100000 Mbps
current utilization: 0.3%
p95_24h: 0.4%
p95_30d: 0.4%
throughput: 0.35 Gbps
```

## หมายเหตุ

- Availability 53.34% คำนวณจาก `up` ของทุก target ที่มีอยู่ใน Prometheus
- ตัวเลขนี้จะเปลี่ยนเมื่อ scrape history ครบ
- ค่า `—` หมายถึงยังไม่มี metric/ข้อมูล ไม่ใช่ศูนย์
