# Topology View Layouts

## ปัญหา

ผู้ใช้คลิก tab view ใดก็ได้ผลเหมือนกัน

## สาเหตุ

- view ทั้ง 4 มี 103 nodes เหมือนกัน
- view `กายภาพ`, `ตรรกะ`, `ศูนย์ข้อมูล` มีพิกัด x/y **ชุดเดียวกันทั้งหมด**
- UI/API เปลี่ยน view ถูกต้อง แต่ข้อมูลตำแหน่งเหมือนกัน จึงเห็นภาพเดียวกัน

## การแก้ไข

จัด layout ตาม mode:

| View | Layout |
|---|---|
| ลำดับชั้น | คงเดิม (tree) |
| กายภาพ | แยก band ตาม /24 ของ IP |
| ตรรกะ | เรียงตามชื่ออุปกรณ์ 10 คอลัมน์ |
| ศูนย์ข้อมูล | แยกคอลัมน์ตาม /24 แบบ rack |

เพิ่ม `fitView` remount key ตาม view + จำนวน node เพื่อให้ทุก view zoom ให้เห็นทั้งผังหลังสลับ tab

## ตรวจสอบ

Layout hash หลังแก้ (ทั้ง 4 view ต่างกัน):

```text
กายภาพ     85dc4581ee90d278fa697bd0f8c5e042  max_y=1480
ตรรกะ      f59810097b367a139eeefe06decfb47c  max_y=1080
ศูนย์ข้อมูล  d7f0b81d2d0455d6cf93f51079c8b2d9  max_y=1780
ลำดับชั้น    44d2610f86fb1051bc9d4f85b709645b  max_y=1210
```

UI transform ตัวอย่าง:

```text
กายภาพ:    translate(1550px, 4080px)  (ก่อน compact)
ตรรกะ:     translate(290px, 80px)
ศูนย์ข้อมูล: translate(80px, 170px)
ลำดับชั้น:  translate(60px, 60px)
```

หลัง compact + fitView ทุก view แสดงทั้งผังใน viewport

## Backup

ก่อนแก้:

```text
/opt/mcru-nms/backups/nms-20261201-151914-pre-topology-layout.dump
SHA256: 97bec188a08aa0ad791a60704b4c4cdb76ccbbcef73bd027ed53c1304858bd58
```

หลังแก้รอบแรก:

```text
/opt/mcru-nms/backups/nms-20261201-151948-topology-layouts.dump
SHA256: 49718cd69cdbe5036d337e0ee0de46ccfa9dcd946d4981a5997aaa68d0e0c0e9
```

หลัง compact/final:

```text
/opt/mcru-nms/backups/nms-20261201-152701-topology-final.dump
SHA256: c781a87a86c1234ac3d879f1da0ea80c092513ff6309b1870bdddbcf506d654e
```

## ข้อจำกัด

- topology links ยังมี 0 รายการ
- node ทั้งหมดเป็น access_switch และยังไม่มี locationText
- layout ใช้ IP/ชื่ออุปกรณ์ในการจัดกลุ่ม
