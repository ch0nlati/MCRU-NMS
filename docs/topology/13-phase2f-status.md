# Phase 2F — Credential Lifecycle, Snapshot Retention, Link Fault Highlight

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ** |
| วันที่ | 28 พฤศจิกายน 2569 |

## 1. Credential Lifecycle

- `PUT /devices/:id/snmp-credential` = สร้าง/rotate (เขียนทับค่าเดิม)
- `DELETE /devices/:id/snmp-credential` = ลบ credential ทั้งหมด (community/v3/level/version) + audit
- UI `/discovery`: ปุ่ม **บันทึก / Collect / ลบ**
- ยังคง sanitize — API ส่งเฉพาะ `snmpConfigured`

## 2. Snapshot Retention

- `TOPOLOGY_SNAPSHOT_RETENTION_DAYS` (default 90)
- `TOPOLOGY_SNAPSHOT_KEEP` (default 10 ต่อ view)
- Scheduler `topology-snapshot` เรียก `pruneTopologySnapshots` หลังสร้าง snapshot รายวัน
- Manual: `POST /api/v1/topology/snapshots/prune` `{days, keep}`
- Snapshot ที่ใหม่กว่า cutoff หรืออยู่ใน latest N จะไม่ถูกลบ

## 3. Fault Highlight บนเส้นเชื่อม

- Graph API คำนวณ BFS จาก critical node และ mark `link.impacted=true`
- UI: edge เป็นเส้นประสีส้ม + animated
- Link Panel แสดง "Impacted by upstream failure"
- Summary เพิ่ม `impactedLinks`

## 4. หลักฐาน

- Typecheck 4/4
- Tests **91/91** (เพิ่ม credential delete, prune retention, impacted links)
- E2E **31 ภาพ** · responsive **20 หน้า @390–1024**
- Demo graph: `impacted=1`, `impactedLinks=1`
- Scheduler: `views=4 created=3 deleted=0` (รอบแรก) / หลังรอบถัดไป `created=0`

## 5. ข้อจำกัด

1. Snapshot เก็บเฉพาะโครงสร้าง ไม่เก็บ monitoring history
2. Fault highlight อ้างทิศทาง link; topology ที่มี loop/ทิศผิดจะคลาดเคลื่อน
3. SNMPv3/LLDP ยังไม่ทดสอบ hardware
4. Credential rotate ไม่มีปุ่มแยก (ใช้บันทึกทับ) และไม่มีประวัติ credential
5. Retention เป็นแบบนับจำนวนต่อ view; ยังไม่มี partition

## 6. ตรวจรับ

1. `/discovery` → บันทึก credential → Collect → ลบ credential
2. `/topology` → ดูเส้นประสีส้ม + Link Panel "Impacted"
3. `/topology/history` → snapshot; `POST /topology/snapshots/prune` ตรวจการลบ
4. `/admin/scheduler` → `lastSnapshotResult` (created/deleted)
