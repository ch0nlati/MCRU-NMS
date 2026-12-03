# IPAM / Accounting — Real Data Cleanup

## IPAM

ลบ subnet จำลอง/ข้อมูลทดสอบ:

```text
192.0.2.0/24
192.168.10.0/24
203.0.113.0/24
10.98.11.0/23 (ชื่อ “ดดด”)
```

แก้ CIDR ที่มี host bits:

```text
10.98.10.1/23 → 10.98.10.0/23
```

สร้าง subnet จากอุปกรณ์จริง:

```text
10.98.10.0/23  (ครอบคลุม 10.98.10-11)
10.98.21.0/24
10.98.61.0/24
10.98.81.0/24
```

เพิ่ม IP ของอุปกรณ์จริง:

```text
ip_addresses: 105
```

- ไม่แสดง subnet จำลองแล้ว
- Gateway/VLAN ที่ไม่มีข้อมูลแสดง `—`

## Accounting

- นับเฉพาะ Interface ที่ `ifHighSpeedMbps > 0`
- ขอบเขต: 177 interfaces
- `0%` หมายถึงยังไม่มี `traffic_daily` ใน 90 วัน ไม่ใช่อุปกรณ์ล่ม
- เพิ่มข้อความแจ้งเมื่อยังไม่มีข้อมูลจราจรรายวัน
- เปลี่ยน banner เป็นข้อมูลจริง

## ตรวจสอบ production

```text
ipam banner: ข้อมูลจริง — Subnet/IP จากอุปกรณ์ที่ลงทะเบียนใน NMS
subnet จริง: 10.98.61.0/24 = มี
subnet จำลอง 192.168.10.0/24 = ไม่มี
accounting interfaces: 177
accounting note: มี
accounting empty state: มี
```

## Backup

```text
/opt/mcru-nms/backups/nms-20261203-142141-ipam.dump
SHA256: 152403ef7895c7b592292d7e16f50feb7cfd2dce332d50d93fe2129be3317bca
```
