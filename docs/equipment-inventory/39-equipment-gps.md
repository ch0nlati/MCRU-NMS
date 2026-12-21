# Equipment Inventory — GPS Location

## การเปลี่ยนแปลง

คอลัมน์ `ตำแหน่ง` เดิมถูกเปลี่ยนเป็น `ตำแหน่ง GPS` และเพิ่มพิกัดต่ออุปกรณ์:

```text
latitude  DOUBLE PRECISION NULL
longitude DOUBLE PRECISION NULL
```

## การใช้งาน

1. เปิด `/inventory`
2. คลิก `ระบุตำแหน่ง GPS` ในคอลัมน์ตำแหน่ง GPS
3. กรอก latitude / longitude (WGS84)
4. หรือคลิก `ใช้ตำแหน่งปัจจุบันจากเบราว์เซอร์`
5. กดบันทึก

เมื่อมีพิกัดแล้ว ตารางจะแสดง:

```text
13.756331, 100.501765
```

และคลิกเพื่อเปิด Google Maps ได้

## การตรวจสอบ

- latitude ต้องอยู่ระหว่าง -90 ถึง 90
- longitude ต้องอยู่ระหว่าง -180 ถึง 180
- ต้องระบุทั้งสองค่าหรือเว้นทั้งสองค่า
- พิกัดถูกบันทึกใน equipment และ audit log
- CSV/Excel export มีคอลัมน์ latitude/longitude
- PDF export แสดงตำแหน่ง GPS
- รองรับ import คอลัมน์ latitude/longitude

## หมายเหตุ

ยังไม่ได้เดาพิกัด GPS ของอุปกรณ์เดิม — ผู้ใช้ต้องระบุเองหรือใช้ปุ่มตำแหน่งปัจจุบัน
