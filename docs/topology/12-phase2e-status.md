# Phase 2E — Auto Snapshot, Fault Highlight, Credential UI

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ** |
| วันที่ | 28 พฤศจิกายน 2569 |

## 1. Auto Snapshot

- `snapshotIfDue(24h)` ตรวจทุก view; ถ้าไม่มี snapshot ภายใน 24 ชม. → สร้าง reason `scheduled`
- Scheduler: `TOPOLOGY_SNAPSHOT_CHECK_MS` (default 300,000 ms) + lease `topology-snapshot`
- Snapshot อัตโนมัติเมื่อ **verify proposed link** ที่อยู่ใน view (reason `link.verify`)
- UI `/topology/history` แสดง snapshot + เทียบกับก่อนหน้า
- `/admin/scheduler` แสดง `lastSnapshotAt/lastSnapshotResult`

ผลทดสอบ: `views=4 created=3` (view ที่ยังไม่มี snapshot)

## 2. Fault Highlight บนแผนที่

- Graph API คำนวณ BFS จาก node `critical` ตาม link direction
- เพิ่ม `impacted=true` + `impactRoot` ใน node; summary `impacted`
- UI:
  - node ที่ได้รับผลกระทบมี **ring สีส้ม**
  - summary card "Impacted"
  - Device Panel แสดง "Impacted by: <root>"
  - critical node ยังแสดง Fault impact count

## 3. SNMP Credential UI

- `/discovery` มีฟอร์ม:
  -เลือกอุปกรณ์
  - v2c (community) หรือ v3 (username/authKey/privKey/securityLevel)
  - บันทึก (เข้ารหัส) + ปุ่ม Collect
- `GET /devices` / `/devices/:id` **ไม่ส่ง encrypted fields** — ส่งเฉพาะ `snmpConfigured`
- แก้ช่องโหว่เดิมที่ Device API อาจส่ง `snmpCommunityEnc` ออกไป (sanitize ทุก endpoint)

## 4. หลักฐาน

- Typecheck 4/4
- Tests **90/90**
- E2E **31 ภาพ** · responsive **20 หน้า**
- Scheduler: `lastSnapshotResult views=4 created=3`, `lastTopologyResult devices=19 changes=0`
- Discovery page แสดง SNMP Credential + Proposed Link + Evidence

## 5. ข้อจำกัด

1. Snapshot ยังไม่เก็บ monitoring status ในอดีต (เก็บเฉพาะโครงสร้าง)
2. Fault highlight ใช้ link direction; อุปกรณ์ที่ไม่มี link ขาเข้าจะไม่ถูก mark
3. SNMPv3/LLDP ยังทดสอบกับอุปกรณ์จริงไม่ได้
4. Credential ยังไม่มี rotate/delete UI
5. ยังไม่มี auto snapshot ก่อน/หลัง layout change (เฉพาะ verify/รายวัน)

## 6. ตรวจรับ

1. `/discovery` → ตั้ง credential (demo) → Collect
2. `/topology` → คลิก node สีแดง → Fault impact / ดู ring ส้ม
3. กด Snapshot → `/topology/history`
4. `/admin/scheduler` → ดู snapshot result
