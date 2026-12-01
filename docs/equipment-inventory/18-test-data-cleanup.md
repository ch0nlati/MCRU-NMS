# Test Data Cleanup

## ดำเนินการ

ลบ devices ที่ `origin IN ('simulated','test')`

- `demo-*` 15
- `disc-*` 46
- `sim-*` 4
- รวม 65

ลบข้อมูลลูกที่เกี่ยวข้อง:

- incidents / alerts
- changes
- vulnerabilities
- maintenance windows
- firewall reviews
- security events
- discovery evidence
- IP addresses
- topology nodes
- interfaces / config backups (cascade)

## ผลลัพธ์

```text
devices ทั้งหมด: 71
remaining test names (demo-/disc-/sim-): 0
interfaces: 0
topology_nodes: 0
equipment inventory: 98 (ไม่ถูกแตะ)
```

## ผลกระทบ

- หน้า `/devices` เหลือเฉพาะข้อมูลจริง 71 รายการ
- หน้า `/performance` จะไม่มี interface ให้ติดตาม เพราะ interfaces ทั้ง 38 รายการ belonged to test devices
- หน้า topology จะว่างจาก test nodes
- ข้อมูล Equipment Inventory 98 รายการยังอยู่ครบ

## Backup

ก่อนลบ:

```text
/opt/mcru-nms/backups/nms-20261201-120927-pre-test-cleanup.dump
ขนาด: 190,787 bytes
SHA256: 2ff7458421b4ec3edb09294424e8acf5a6be12f97c36a82c2e92e47267097a78
```

หลังลบ:

```text
/opt/mcru-nms/backups/nms-20261201-120941-clean71.dump
ขนาด: 169,172 bytes
SHA256: 88304a19b20622c1061ef550c4868756236f33ceede44b1c365be10fb6f881d3
```

## กู้คืน

ใช้ backup ก่อนลบหากต้องการนำข้อมูลทดสอบกลับมา
