# Dashboard Data Completeness

## ข้อมูลจริงที่แสดงแล้ว

```text
devices.total: 105
online: 57
offline: 48
warning: 0
interfaces: 188
traffic: 0.3% (MCRU-Core-Huawei · 100GE2/0/0)
provider: prometheus
SNMP target: up
```

- Prometheus / SNMP Exporter เชื่อมแล้ว
- Core switch 1 ตัวในอุปกรณ์
- Interface 188 รายการ และ Performance links 177 รายการ

## ข้อมูลที่ยังไม่ครบ

| ตัวชี้วัด | สถานะ | เหตุผล |
|---|---|---|
| CPU / RAM / อุณหภูมิ | ยังไม่มี | ยังไม่มี SNMP OID collector/metrics |
| Access Point / ผู้ใช้ | ยังไม่มี | ยังไม่เชื่อม Wireless Controller |
| Availability | — | ยังไม่มี metric WAN/Availability |
| MTTR | — | ยังไม่มี Incident ที่ปิด |
| NMS ตรวจพบก่อน | — | ยังไม่มี Incident |
| Incident / Alert | 0 | ยังไม่มีข้อมูลในฐานข้อมูล |

## การแก้ข้อความ

- Banner เปลี่ยนจาก “ข้อมูลจำลอง” เป็น:

```text
ข้อมูลจริง — Prometheus / SNMP Exporter · บางตัวชี้วัดยังไม่มีแหล่งข้อมูล
```

- การ์ด Core Switch เปลี่ยนเป็น:

```text
SNMP/Prometheus เชื่อมแล้ว — ยังไม่มี metric CPU/RAM/อุณหภูมิ (ต้องเพิ่ม OID/collector)
```

- เพิ่ม `NMS_DATA_ORIGINS=production` ให้ API container
- UI ใช้ provider จริงแทนการดู `dataOrigins` อย่างเดียว

## ข้อสรุป

ข้อมูลหลักที่มาจากอุปกรณ์จริงแสดงครบแล้ว แต่ยังไม่ครบทุกตัวชี้วัดตาม FCAPS
ตัวที่ยังว่างเป็นเพราะยังไม่มีแหล่งข้อมูล ไม่ใช่ค่า 0
