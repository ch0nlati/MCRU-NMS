# B6 Switch — 10.98.61.2

## อุปกรณ์

```text
sysname: CB_B6FL1DSW01
IP: 10.98.61.2
model: S5730-H48X6C
VRP: V200R021C00SPC100
role: distribution
```

## SNMP

- เพิ่ม community สำหรับ NMS
- ACL 2000 อนุญาต:
  - `10.190.0.228`
  - `10.190.1.20`
- ทดสอบ snmp_exporter:

```text
/snmp?target=10.98.61.2&module=if_mib&auth=nms_v2
→ ifAdminStatus / ifName / ifIndex
```

- Prometheus target `10.98.61.2` = `up=1`
- sync interface เข้า NMS: **79 รายการ**

## NMS ล่าสุด

```text
devices.total: 105
online: 57
offline: 48
interfaces: 188
performance links: 177
```

B6 device:

```text
name: CB_B6FL1DSW01
mgmtIp: 10.98.61.2
type: distribution_switch
layer: distribution
```

## หมายเหตุ

- ยังไม่ได้เพิ่ม SSH key/user `nms` บน B6 — ใช้ SNMP สำหรับ NMS
- SNMP ACL/community ทำงานแล้ว แต่ **ยังไม่ได้ save ลง flash** หลังเพิ่ม
- ควร save config ก่อน reboot
- Backup:

```text
/opt/mcru-nms/backups/nms-20261203-140053-b6.dump
SHA256: 94fb259f6e5b15782e794e697e8240ed7a991d9f78708313d3eed5188c1fc217
```
