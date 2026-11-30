# MCRU-NMS — รายงาน Gate 3 (Phase 3: UI/UX Design)

| รายการ | ค่า |
|---|---|
| โหมด | Greenfield (ต่อจาก Gate 2 ที่อนุมัติแล้ว) |
| Phase | 3 — UI/UX Design |
| วันที่ | 27 พฤศจิกายน 2569 |
| สถานะ | **เสร็จเชิงออกแบบ — รอผู้ใช้งานจริงทดลองและอนุมัติ Gate 3** |

---

## 1. สิ่งที่ทำเสร็จ

1. ออกแบบ **Information Architecture** และเมนูตาม FCAPS
2. ออกแบบ **Layout/Navigation** (Topbar, Sidebar, PageHeader, Toast, Drawer)
3. กำหนด **Design Tokens** (สี 15, typography 5 ระดับ, spacing/radius/elevation)
4. กำหนด **Component Library 20 องค์ประกอบ** (Stepper, SLA, Diff, Impact, Empty, Error ฯลฯ)
5. จัดทำ **Screen Inventory 36 หน้า** พร้อมวัตถุประสงค์/สิทธิ์/FR
6. ออกแบบ **หน้าสำคัญ 8 หน้า** ละเอียด (Dashboard, Incident, Change, Checklist, Monthly Report, Security, Topology, Analysis)
7. กำหนด **กติกาการโต้ตอบ/แสดงข้อมูล** (optimistic lock, validation, วันที่ พ.ศ., หน่วย, provenance)
8. ออกแบบ **การพิมพ์** แบบ ก/ข/ง และรายงาน ค (A4, หัวกระดาษ, ช่องลงนาม)
9. กำหนด **Responsive** ถึง 390 px และ **Accessibility**
10. สร้าง **Prototype HTML** ใช้งานได้จริง 4 หน้า + ภาพหน้าจอ 4 ภาพ
11. จัดทำ **Glossary ภาษาไทย** (บทบาท, สถานะ, KPI, ปุ่ม, ข้อความว่าง, ข้อความยืนยัน)

---

## 2. ไฟล์ที่ส่งมอบ

| ไฟล์ | เนื้อหา |
|---|---|
| `docs/phase3/01-ui-ux-spec.md` | IA, layout, tokens, components, 36 หน้า, หน้าสำคัญ, print, responsive, a11y |
| `docs/phase3/02-labels-th.md` | Glossary ภาษาไทย + ข้อความมาตรฐาน |
| `docs/phase3/prototype/index.html` | Prototype (Dashboard / Incident / Change / Checklist) — เปิดในเบราว์เซอร์ |
| `docs/phase3/prototype/preview-dashboard.png` | ภาพหน้าจอ Dashboard |
| `docs/phase3/prototype/preview-incident.png` | ภาพหน้าจอ Incident |
| `docs/phase3/prototype/preview-change.png` | ภาพหน้าจอ Change |
| `docs/phase3/prototype/preview-checklist.png` | ภาพหน้าจอ Checklist |
| `docs/phase3/03-gate3-report.md` | รายงานนี้ |

---

## 3. ตัวเลขสำคัญ

| รายการ | ค่า |
|---|---|
| หน้าจอใน inventory | 36 |
| หน้าจอที่ออกแบบละเอียด | 8 |
| Component | 20 |
| Design token (สี) | 15 |
| Prototype view | 4 |
| Glossary | ~90 คำ |
| ข้อความมาตรฐาน (empty/confirm) | 13 |

---

## 4. ผลตรวจเกณฑ์รับ Phase 3

| เกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| ครบ 36 หน้า + ทุกหน้าอ้างคู่มือ | ✅ | `01-ui-ux-spec.md` §6 |
| หน้าสำคัญ 8 หน้ารายละเอียดครบ | ✅ | §7 |
| Design tokens + components | ✅ | §4–§5 |
| loading/empty/error + ข้อความ "รออะไร" | ✅ | §7, §9, `02-labels-th.md` §8 |
| Print CSS ก/ข/ง/ค | ✅ (spec) | §10 + prototype print style |
| Responsive ถึง 390 px | ✅ (spec) | §11 |
| Accessibility | ✅ (spec) | §12 |
| Prototype ให้ทดลอง | ✅ | `prototype/index.html` + ภาพ 4 ภาพ |
| Glossary | ✅ | `02-labels-th.md` |
| ผู้ใช้จริงทดลอง + ความเห็นเป็นลายลักษณ์อักษร | **ยังไม่มี** | ต้องให้หัวหน้างาน/ผู้ปฏิบัติงานทดลอง |

---

## 5. สิ่งที่ต้องให้ผู้ใช้จริงยืนยัน (ก่อนหรือระหว่าง P4)

| # | ประเด็น | ผลต่อการพัฒนา |
|---|---|---|
| 1 | ตราสัญลักษณ์/หัวกระดาษ/ช่องลงนาม (TBD-UX-01) | แบบฟอร์มพิมพ์และรายงาน |
| 2 | การแสดง IP ในผัง (TBD-UX-02) | สิทธิ์/หน้าจอ Topology |
| 3 | ต้องการเมนู "งานของฉัน" หรือไม่ | โครงเมนู/หน้าจอ |
| 4 | โหมด NOC เต็มจอ/หมุนอัตโนมัติ | Dashboard P3 |
| 5 | ความหนาแน่นของตารางบนมือถือ (การ์ด vs ตาราง) | Responsive |

---

## 6. ผลการทดลองเบื้องต้น (โดยทีมออกแบบ)

- Prototype เปิดได้ด้วยเบราว์เซอร์ ไม่ต้องติดตั้ง; ภาพหน้าจอเรนเดอร์ที่ 1440×1300 สำเร็จ
- ตรวจด้วยตา: Dashboard 16 องค์ประกอบครบตามที่ออกแบบ; Incident มี Stepper/SLA/แบบ ก; Change มี SoD/backup gate; Checklist บังคับยืนยันครบ 9 ข้อก่อนลงนาม
- **ยังไม่ใช่ UAT** — ต้องให้ผู้ปฏิบัติงานจริงทดลองและบันทึกความเห็น

---

## 7. ความเสี่ยง/ข้อจำกัด

| # | เรื่อง | ผลกระทบ | มาตรการ |
|---|---|---|---|
| 1 | ยังไม่มีผลทดลองจากผู้ใช้จริง | อาจต้องปรับโครงหน้า/คำศัพท์ | ทดลองก่อนเริ่ม P4 หรือทำ P4 โครงพื้นฐานไปพร้อมปรับ |
| 2 | ฟอนต์ไทย/หัวกระดาษราชการยังไม่ยืนยัน | งานพิมพ์ | TBD-UX-01 + ใช้ฟอนต์ OFL (Noto/Sarabun) |
| 3 | ข้อมูลจำลองอาจทำให้เข้าใจว่ามีข้อมูลจริง | เข้าใจผิด | แถบสีม่วง + OriginBadge ทุกจุด |
| 4 | หน้าจอที่ยังไม่ละเอียด (IPAM, Traffic, Legal, Security บางส่วน) | ต้องออกแบบเพิ่มใน P5 | ระบุใน UI spec แล้ว |

---

## 8. ข้อเสนอ

**อนุมัติ Gate 3 แบบมีเงื่อนไข:**

1. รับ UI spec, tokens, inventory 36 หน้า และ prototype
2. ให้หัวหน้างาน/ผู้ปฏิบัติงานทดลอง prototype และให้ความเห็น (แบบฟอร์มสั้น 5 ข้อ)
3. เริ่ม Phase 4 — Core Development ได้ โดยเริ่มจาก Platform/Auth/Inventory/Monitoring/Incident ตามลำดับในสถาปัตยกรรม
4. ปรับ UI ตามความเห็นได้ระหว่าง P4 โดยไม่ถือเป็นการเปลี่ยนขอบเขต (ไม่กระทบ FR)

---

## 9. ขั้นถัดไป (Phase 4 — Core Development)

| ลำดับ | ชิ้นงาน |
|---|---|
| 1 | โครง repo + typecheck/test/CI + Docker dev |
| 2 | Auth/RBAC/Audit/MFA |
| 3 | Inventory + Discovery (allow-list) |
| 4 | Metrics pipeline + Dashboard + Device Detail |
| 5 | Alert Engine + Incident workflow + SLA |
| 6 | Topology + Performance พื้นฐาน |
| 7 | Checklist ข้อ 1–4, 6 |
| 8 | E2E smoke + Traceability อัปเดต |
