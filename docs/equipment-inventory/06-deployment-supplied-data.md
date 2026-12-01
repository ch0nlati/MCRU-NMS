# Equipment Inventory — Deployment & Supplied Dataset

## ชุดข้อมูลที่ได้รับล่าสุด

ผู้ใช้ส่งทะเบียนอุปกรณ์ **46 รายการ** (IP `10.98.11.10`–`10.98.11.55`)

คอลัมน์ที่ให้มา:

- device_name
- location
- ip_address

ฟิลด์ที่ไม่ได้ระบุ ใช้ค่าดังนี้:

| Field | Value | เหตุผล |
|---|---|---|
| device_type | `access_switch` | ชื่ออุปกรณ์ทั้งหมดลงท้าย `_ASW` |
| status | `pending` | ยังไม่ได้รับการยืนยัน |
| source | `imported` | นำเข้าจากรายการที่ผู้ใช้ให้ |
| model/serial/firmware/vlan/port | null | ไม่มีข้อมูลต้นฉบับ |

> ชื่ออุปกรณ์, IP และตำแหน่ง ถูกเก็บตามต้นฉบับ; ตัดช่องว่างหัว/ท้ายของ location เท่านั้น

## ไฟล์ต้นทาง

📄 [05-supplied-46.csv](05-supplied-46.csv)

## Production Migration

Migration:

```text
20261201033154_equipment_inventory
```

ผลบน server:

```text
Applying migration `20261201033154_equipment_inventory`
All migrations have been successfully applied.
```

## Seed Result

```json
{"total":46,"created":46,"updated":0}
```

## Container images

```text
harbor.mcru.ac.th/mcrunetwork/mcru-nms-api:phase7
digest sha256:601c3923b896f22e60fd3e9864921836ab18425c5e28dac30e91ea4e4530018d

harbor.mcru.ac.th/mcrunetwork/mcru-nms-web:phase7
digest sha256:eb2780c7d2dd50b9db705863d3eedc22c942d225f0be4718a9f87b67bf1e8ead
```

## Verification

- `/inventory` โหลดได้
- Summary: 46 รายการ
- ตารางแสดง 20 จาก 46 (หน้าแรก)
- สถานะรอตรวจสอบ
- Lookup types/statuses/sources seeded
- API health 200

## ข้อสังเกต

- โมดูล equipment แยกจาก `devices` เดิม
- ข้อมูล 46 รายการนี้ไม่ใช่ข้อมูล simulated จึงไม่มีป้าย Demo
- ยังไม่มีข้อมูล 19 รายการชุดเดิม; ใช้ชุด 46 รายการล่าสุดตามที่ผู้ใช้ส่ง
