# Bulk Verify — 10.98.81 Batch

## ดำเนินการ

ยืนยันอุปกรณ์แบบรวมเป็นชุด เฉพาะกลุ่ม `10.98.81.*`

- ก่อนยืนยัน: pending 15 รายการ
- รายการที่ยืนยันแล้วก่อนหน้า: 3 รายการ
- เรียก `POST /api/equipment/bulk-verify`
- ผลลัพธ์: `verified: 15`
- หลังยืนยัน: pending 0 รายการ

## ผลรวม

```text
10.98.81.* ทั้งหมด: 18
verified: 18
pending: 0

Equipment ทั้งหมด: 97
verified ทั้งระบบ: 18
pending ทั้งระบบ: 79
```

## Audit

บันทึก action `equipment.bulk_verify` พร้อมรายการ IDs และจำนวนที่ยืนยัน

## Backup

```text
/opt/mcru-nms/backups/nms-20261201-111749-18verified.dump
ขนาด: 178,662 bytes
SHA256: 3ed6779545875ec77f472c9182d2734f0b32d221e31867b10e637f2b019d7d8e
```

## หมายเหตุ

ยังไม่ได้ยืนยันอีก 79 รายการที่เหลือ (B14, B1–B9, กลุ่ม 10.98.11)
