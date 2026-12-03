# Security — Real Data Notes

## ข้อมูลจริง

```text
security_events: 0
open security_events: 0
high/critical: 0
vulnerabilities: 0
devices checked by posture: 117
```

- `0` คือยังไม่มีระเบียนใน NMS/ยังไม่เชื่อม SIEM
- ไม่ได้หมายความว่าองค์กรไม่มีเหตุการณ์
- Posture ตรวจเฉพาะข้อมูล SNMP/ทะเบียนอุปกรณ์

## Findings

พบ `2` รายการจากอุปกรณ์ที่ตั้ง SNMP ไว้:

```text
CB_B6FL1DSW01  high  ยังใช้ SNMPv2c (ควรเป็น v3)
MCRU-Core-Huawei high ยังใช้ SNMPv2c (ควรเป็น v3)
```

## สิ่งที่แก้

- Banner เปลี่ยนเป็น `ข้อมูลจริง — Security Events / SNMP Posture · ยังไม่มีแหล่ง SIEM`
- เพิ่มคำอธิบายขอบเขตข้อมูล `0`
- แสดงจำนวนอุปกรณ์ที่ posture ตรวจ (`117`)
- เพิ่มข้อความเมื่อยังไม่มีเหตุการณ์ความปลอดภัย
- เพิ่ม `ช่องโหว่เปิด`
