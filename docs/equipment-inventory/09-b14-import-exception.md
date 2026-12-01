# B14 Office of the President — Import Exception

## นำเข้าแล้ว 8 รายการ

IP `10.98.21.11`–`10.98.21.19`

| device_name | IP |
|---|---|
| CB_B14FL1T_ASW01 | 10.98.21.11 |
| CB_B14FL2P_ASW01 | 10.98.21.13 |
| CB_B14FL2T_ASW01 | 10.98.21.14 |
| CB_B14FL3T_ASW01 | 10.98.21.15 |
| CB_B14FL4P_ASW01 | 10.98.21.16 |
| CB_B14FL5P_ASW01 | 10.98.21.17 |
| CB_B14FL04_ASW01 | 10.98.21.18 |
| CB_B14FL04_ASW02 | 10.98.21.19 |

## แถวที่ยังไม่นำเข้า 1 รายการ

ต้นฉบับ:

```text
20  CB_B14FL1T_ASW01  Office of the President  10.98.21.12
```

สาเหตุ:

- ชื่อ `CB_B14FL1T_ASW01` ซ้ำกับแถว 19
- ฐานข้อมูลบังคับ `device_name` ไม่ซ้ำ
- ต้องยืนยันว่าชื่อที่ถูกต้องคืออะไร เช่น `CB_B14FL1T_ASW02` หรือชื่ออื่น

ยังไม่แก้ชื่อเองเพื่อรักษาข้อมูลต้นฉบับ

## สถานะรวมหลังนำเข้า

```text
equipment ทั้งหมด: 54
locations: 20
B14 rows: 8
```

ไฟล์: [08-b14-office-president.csv](08-b14-office-president.csv)
