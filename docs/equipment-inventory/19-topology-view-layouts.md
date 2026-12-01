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

Layout hash หลังแก้:

```text
กายภาพ    596869361fa4a5d8a72f9368914a8511
ตรรกะ     f59810097b367a139eeefe06decfb47c
ศูนย์ข้อมูล 80b3808dd38ed92bda1aec8c8bb81bad
ลำดับชั้น   d2a78b591d5750a2bb2480235b9dad4a
```

UI transform ตัวอย่าง:

```text
กายภาพ:    translate(1550px, 4080px)
ตรรกะ:     translate(290px, 80px)
ศูนย์ข้อมูล: translate(80px, 170px)
ลำดับชั้น:  translate(60px, 60px)
```

## Backup

ก่อนแก้:

```text
/opt/mcru-nms/backups/nms-20261201-151914-pre-topology-layout.dump
SHA256: 97bec188a08aa0ad791a60704b4c4cdb76ccbbcef73bd027ed53c1304858bd58
```

หลังแก้:

```text
/opt/mcru-nms/backups/nms-20261201-151948-topology-layouts.dump
SHA256: 49718cd69cdbe5036d337e0ee0de46ccfa9dcd946d4981a5997aaa68d0e0c0e9
```

## ข้อจำกัด

- topology links ยังมี 0 รายการ
- node ทั้งหมดเป็น access_switch และยังไม่มี locationText
- layout ใช้ IP/ชื่ออุปกรณ์ในการจัดกลุ่ม
