# Equipment GPS Map

## หน้าแผนที่

```text
/inventory/map
```

เข้าจากหน้า Equipment Inventory ปุ่ม `แผนที่ GPS →`

## แสดงผล

- ตำแหน่งอุปกรณ์ทุกตัวที่มี latitude/longitude
- OpenStreetMap tile ผ่าน Leaflet
- marker คลิกดู popup: ชื่ออุปกรณ์, ประเภท, สถานะ, IP, สถานที่, พิกัด GPS
- รายการด้านซ้ายค้นหาและเลือกอุปกรณ์
- ปุ่ม `เปิดใน Google Maps →` เปิดพิกัดใน Google Maps

## API

```text
GET /api/equipment/gps
```

คืนเฉพาะอุปกรณ์ที่ยังไม่ถูกลบและมีพิกัดครบทั้ง latitude/longitude

## ข้อมูลปัจจุบัน

```text
FIREWALL
IP: 10.98.0.1
พิกัด: 13.6203088, 99.5879068
สถานที่: Computer Center
```

อุปกรณ์อื่นจะแสดงในแผนที่เมื่อมีการระบุพิกัด GPS ใน Equipment Inventory
