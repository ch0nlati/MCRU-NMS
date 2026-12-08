# Access Point / Wireless Controller Data Gap

## สถานะข้อมูลจริง

```text
devices type wireless_controller: 0
devices type access_point: 0
equipment access_point: 0
equipment wireless_controller: 0
integrations WLC: 0
```

## การแก้ไข

การ์ด Access Point / ผู้ใช้ เปลี่ยนจากข้อความลอย ๆ “รอข้อมูลจาก Wireless Controller” เป็นข้อความที่ระบุสาเหตุ:

```text
ยังไม่มีแหล่งข้อมูล Wireless Controller
ยังไม่มี AP/WLC ในทะเบียนหรือ integration
→ ตรวจสอบ Equipment Inventory
```

## สิ่งที่ต้องมีเพื่อให้มีข้อมูลจริง

เลือกอย่างใดอย่างหนึ่ง:

1. Wireless Controller ที่เปิด SNMP/API พร้อม credential
2. Import ทะเบียน AP เข้า Equipment Inventory
3. Integration กับ iMaster NCE (base URL + read-only credential)

ยังไม่สร้างตัวเลข AP จำลอง เพราะจะทำให้ Dashboard ไม่ตรงกับความจริง
