# Diagram — Device Picker

## ปัญหาเดิม

หน้า `/diagrams` ไม่มีตัวเลือกอุปกรณ์ มีเพียงปุ่ม `+ Node` ที่สร้าง node เปล่า

## สิ่งที่เพิ่ม

- ช่อง **เลือกอุปกรณ์…** พร้อม datalist จาก Equipment Inventory
- ปุ่ม **+ จากอุปกรณ์**
- สร้าง node จาก:
  - ชื่ออุปกรณ์
  - ประเภท → kind
  - IP
  - `deviceId` / `deviceIp` เก็บใน `DiagramNode.metadata`
- แสดง IP ใต้ชื่อ node
- ป้องกันชื่อ node ซ้ำ

## การทดสอบ production

```text
device_options = 98
เพิ่ม CB_NDormFL2P_ASW01
has_node = true
has_ip = true
metadata = { "deviceId": "80", "deviceIp": "10.98.81.11" }
cleanup = 200
```

ทดสอบด้วย diagram ชั่วคราวและลบแล้ว

## ข้อจำกัด

- โหลดอุปกรณ์สูงสุด 100 รายการต่อครั้ง (ปัจจุบัน 98)
- หากอุปกรณ์เกิน 100 ต้องเพิ่ม pagination/search ใน picker
- ใช้ข้อมูลจากตาราง `equipment` (Equipment Inventory) ไม่ใช่ `devices` เดิม
