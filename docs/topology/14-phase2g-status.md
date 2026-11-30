# Phase 2G — Credential History, Snapshot Restore, Impact Path

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ** |
| วันที่ | 28 พฤศจิกายน 2569 |

## 1. Credential Audit/History

- `GET /api/v1/devices/:id/credential-history` (inventory.read)
  - อ่าน `audit_log` action `device.snmp_credential.*`
  - แสดง set/delete/rotate, actor, เวลา, metadata (version/port/securityLevel)
  - **ไม่คืน secret/community**
- UI `/discovery` แสดง 5 รายการล่าสุดใต้ฟอร์ม
- Test ยืนยันว่า history ไม่มี community

## 2. Snapshot Restore

- `POST /api/v1/topology/snapshots/:id/restore` (topology.write)
- คืนค่า **layout**: x/y/label/groupId ของ node ที่ยังมีอยู่ใน view
- ไม่ลบ node/link ปัจจุบัน; bump view.version; audit `topology.snapshot.restore`
- UI `/topology/history` → ปุ่ม **Restore layout**
- Test: ย้าย node → restore → ตำแหน่งกลับเป็นค่าใน snapshot

## 3. Impact Path

- Impact API คืน `affected[].path` (root → … → ปลายทาง)
- UI Fault impact แสดงเส้นทาง เช่น `core-01 → access-02 → ap-02`
- Link ที่ได้รับผลมี `impactRoot` และแสดงใน Link Panel

## 4. หลักฐาน

- Typecheck 4/4
- Tests **91/91**
- E2E **31 ภาพ** · responsive **20 หน้า @390–1024**
- Demo: `impacted=1`, `impactedLinks=1`, path 2 hop
- Restore: node กลับตำแหน่ง 33,44 ตาม snapshot

## 5. ข้อจำกัด

1. Restore เฉพาะ layout — ไม่กู้ node/link ที่ถูกลบ
2. Credential history อ่านจาก audit log (retention ของ audit ตามระบบ)
3. Impact path ใช้ link direction; loop ถูกตัดด้วย visited
4. ยังไม่มี preview diff ก่อน restore

## 6. ตรวจรับ

1. `/discovery` → บันทึก/ลบ credential → ดูประวัติ
2. `/topology/history` → Restore layout → กลับแผนที่
3. `/topology` → คลิก node แดง → Fault impact แสดง path
4. ตรวจ audit: `topology.snapshot.restore`
