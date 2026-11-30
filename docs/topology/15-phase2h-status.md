# Phase 2H — Snapshot Diff Preview, Full Restore, Credential Rotate

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ** |
| วันที่ | 28 พฤศจิกายน 2569 |

## 1. Snapshot Diff Preview

- `GET /topology/snapshots/:id/diff?against=<id>`
  - คืน `nodes.added/removed` (id, label, deviceId)
  - คืน `links.added/removed`
  - คืน `summary` (nodesAdded/Removed, linksAdded/Removed)
- UI `/topology/history` ปุ่ม **ดู diff** เปิด modal แสดงสรุป + รายการ
- แก้ semantics: `from` = snapshot เก่า, `to` = snapshot ใหม่

## 2. Full Restore

- `POST /topology/snapshots/:id/restore` body `{mode}`
  - `merge` (default): คืน layout + สร้าง node/link ที่ขาด; ไม่ลบของปัจจุบัน
  - `replace`: เหมือน merge + ลบ node/link ที่ไม่อยู่ใน snapshot
- คืนค่า: updatedNodes/createdNodes/restoredLinks/createdLinks/deletedNodes/deletedLinks
- ตรวจ device/group ที่ยังมีอยู่ก่อนสร้าง (กัน FK)
- audit `topology.snapshot.restore` พร้อม counts
- UI ปุ่ม **Restore** (merge) และ **Full** (replace + confirm)

## 3. Credential Rotate UI

- ปุ่ม **Rotate** (เฉพาะอุปกรณ์ที่ตั้งค่าแล้ว) → confirm → เขียนทับ credential เดิม
- ใช้ `PUT` เดิม; audit ยังเป็น `device.snmp_credential.set` (มี history)
- ปุ่ม บันทึก / Rotate / Collect / ลบ ครบ

## 4. หลักฐาน

- Typecheck 4/4
- Tests **91/91**
- E2E **31 ภาพ** · responsive **20 หน้า @390–1024**
- Full restore test: ลบ node/link → merge restore → createdNodes=1, createdLinks=1
- Diff API: summary ทำงาน; UI modal
- Responsive fix: discovery 640px ไม่ overflow

## 5. ข้อจำกัด

1. Full restore ใช้ snapshot IDs; ถ้า node ถูกสร้างใหม่คนละ id จะพยายาม match ด้วย deviceId
2. Snapshot ไม่เก็บ interface/credentials จึง restore link แบบไม่มี interface
3. Diff เปรียบเทียบโครงสร้างเท่านั้น (ไม่รวม monitoring)
4. Full restore เป็น destructive — มี confirm แต่ยังไม่มี preview บังคับก่อน

## 6. ตรวจรับ

1. `/topology/history` → **ดู diff** → ดูสรุปเพิ่ม/ลบ
2. **Restore** (merge) → กลับแผนที่
3. **Full** (replace) → ตรวจว่า node/link ที่ไม่อยู่ใน snapshot ถูกลบ
4. `/discovery` → **Rotate** credential → ดู history
