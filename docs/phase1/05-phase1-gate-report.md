# MCRU-NMS — รายงาน Gate 1 (Phase 1: Requirement Assessment)

| รายการ | ค่า |
|---|---|
| โหมด | **Greenfield** (เริ่มจากศูนย์ — ไม่แตะระบบเดิมใน `D:\NMS_MCRU_deepseek`) |
| Phase | 1 — Requirement Assessment |
| วันที่ | 27 พฤศจิกายน 2569 |
| ผู้จัดทำ | AI Coding Agent (บทบาท System Architect / Network Engineer / QA) |
| สถานะ | **เสร็จ — หยุดรออนุมัติ Gate 1** |

---

## 1. สิ่งที่ทำเสร็จในรอบนี้

1. แปลง/ตรวจคู่มือเป็น Markdown ที่ค้นหาได้ (`docs/reference/manual.md` + ภาพ 8 ภาพ) และจัดทำ **ดัชนีหัวข้อ ตาราง ภาพ ภาคผนวก** ครบทั้ง 5 บท
2. ระบุ **ช่องว่าง/ความกำกวม 20 รายการ** (GAP-01…GAP-20) พร้อมข้อเสนอการตีความ โดยไม่แก้คู่มือ
3. จัดทำ **Mapping 6 คอลัมน์** ครบ 6 กระบวนการ (4.2.1–4.2.6) + งานประจำ 5 รอบ (ตาราง 2.2) + สูตร/วิเคราะห์ + Checklist 9 ข้อ + รายงาน 8 หัวข้อ + เงื่อนไข 11 ข้อ + KPI 7 ตัว
4. แตก **Functional Requirements 137 ข้อ** พร้อมรหัส (INV/FM/PM/CM/AM/SM/ALR/CHK/DSH/TOP/RPT/INT/ADM) และ Priority/Phase
5. ระบุ **NFR 16 ข้อ** พร้อมวิธีตรวจ
6. จัดทำ **ทะเบียน TBD 51 ข้อ** (🔴 11 / 🟠 26 / 🟢 14) พร้อมผลกระทบ ตัวเลือก และข้อเสนอ
7. ตรวจว่า **ช่องว่างที่ Prompt รอบก่อนตกหล่น 18 ข้อ** ถูกปิดในข้อกำหนดครบ (ข้อ 10 ของ Requirement Spec)
8. จัดทำ **Traceability Matrix เริ่มต้น** 137 แถว (Markdown + CSV)
9. ระบุ **เกณฑ์ตรวจรับ Phase 1** และตรวจตนเองครบทุกข้อ

---

## 2. ไฟล์ที่ส่งมอบ

| ไฟล์ | เนื้อหา | จำนวนบรรทัด |
|---|---|---|
| `docs/phase1/00-manual-index.md` | ดัชนีคู่มือ + ทะเบียนตาราง/ภาพ + ช่องว่าง 20 รายการ + ข้อสังเกตเชิงเทคนิค | ดูในไฟล์ |
| `docs/phase1/01-requirement-specification.md` | ขอบเขต บทบาท FR 137 NFR 16 ฟอร์ม สถานะ ค่าเริ่มต้น การปิดช่องว่าง เกณฑ์ตรวจรับ | ดูในไฟล์ |
| `docs/phase1/02-manual-to-system-mapping.md` | Mapping 6 กระบวนการ + งานประจำ + สูตร + Checklist + รายงาน + เงื่อนไข + KPI | ดูในไฟล์ |
| `docs/phase1/03-open-questions-tbd.md` | TBD 51 ข้อ + รายการที่บล็อก Phase 2 | ดูในไฟล์ |
| `docs/phase1/04-traceability.md` | Traceability 137 FR (เริ่มต้น) | สร้างอัตโนมัติ |
| `docs/phase1/04-traceability.csv` | ฉบับ CSV (UTF-8 BOM) สำหรับ Excel | สร้างอัตโนมัติ |
| `docs/phase1/05-phase1-gate-report.md` | รายงานนี้ | — |
| `tools/gen-traceability.ps1` | สคริปต์สร้าง Traceability จากตาราง FR (รันซ้ำได้) | — |

---

## 3. ตัวเลขสำคัญ

| รายการ | ค่า |
|---|---|
| Functional Requirements | **137** (M 89 · S 43 · C 5) |
| แยกตามระยะ | P2 57 · P3 77 · P4 3 |
| Non-Functional Requirements | 16 |
| TBD | 51 (🔴 11 · 🟠 26 · 🟢 14) |
| ช่องว่างในคู่มือ (GAP) | 20 |
| กระบวนการที่ Mapping ครบ | 6/6 |
| งานประจำที่ Mapping ครบ | 5/5 รอบ |
| ฟอร์ม/รายงาน | 4/4 ภาคผนวก |
| KPI | 7/7 ตัว |
| ช่องว่างจาก Prompt รอบก่อนที่ปิดแล้ว | 18/18 |

---

## 4. ผลตรวจเกณฑ์รับ Phase 1 (Self-check)

| เกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| ดัชนีคู่มือครบ + ช่องว่างครบ | ✅ | `00-manual-index.md` §1–§5 |
| Mapping ครบ 6 กระบวนการ + งานประจำ + สูตร + Checklist + รายงาน + KPI | ✅ | `02-manual-to-system-mapping.md` ส่วน A–H |
| FR มีรหัสและที่มาทุกข้อ | ✅ | `01-...md` §5, `04-traceability.md` |
| NFR ครบและมีวิธีตรวจ | ✅ | `01-...md` §8 |
| TBD มีคำถาม/ผลกระทบ/ข้อเสนอ/ความเร่งด่วน | ✅ | `03-...md` ทั้งไฟล์ |
| ช่องว่าง 18 ข้อถูกปิด | ✅ | `01-...md` §10 |
| Traceability ครบทุก FR | ✅ | 137 แถว (ตรวจด้วยสคริปต์) |
| ไม่มี IP/VLAN/จำนวน/สเปกที่สมมติ | ✅ | ใช้ `TBD-...` ทุกจุด |
| ไม่เขียนโค้ด/ไม่ออกแบบฐานข้อมูล/ไม่เลือกเทคโนโลยีใหม่ | ✅ | ไม่มีไฟล์โค้ดใน `apps/`, `packages/` |
| รายงาน Gate 1 | ✅ | ไฟล์นี้ |

**การตรวจด้วยเครื่องมือ:** `tools/gen-traceability.ps1` parse ตาราง FR ได้ 137 รายการ ตรงกับที่ประกาศใน Requirement Spec (ไม่มีแถวเสียรูป)

---

## 5. สิ่งที่ยังไม่ทำ (โดยเจตนา — ตาม Gate)

- System Architecture / Network Architecture / Deployment — **Phase 2**
- Database Design / ERD / API Specification — **Phase 2**
- UI/UX และหน้าจอ — **Phase 3**
- Source Code, Docker, Migration — **Phase 4 เป็นต้นไป**
- การเชื่อมต่ออุปกรณ์จริงหรือสแกนเครือข่าย — **ยังไม่ทำและจะไม่ทำจนได้รับอนุญาต**

---

## 6. ความเสี่ยงและประเด็นที่ต้องตัดสินใจ

| # | ความเสี่ยง/ประเด็น | ผลกระทบ | ข้อเสนอ |
|---|---|---|---|
| 1 | TBD 🔴 11 ข้อ (NET/DEV/INT/INF/ORG) ยังไม่ตอบ | Phase 2 ต้องออกแบบบนสมมติฐาน | ตอบชุดแรกก่อนเริ่ม P2 (ดู §7) |
| 2 | คู่มือไม่มีข้อมูล IP/VLAN/จำนวนอุปกรณ์/ยี่ห้อรุ่น | Sizing และ SNMP Profile ทำไม่ได้ | ใช้ TBD + สำรวจหน้างาน |
| 3 | ยังไม่ยืนยันว่ามี Prometheus/SIEM API/ระบบ Auth API | อาจต้องสร้าง adapter เพิ่ม | PoC ใน Phase 2 |
| 4 | ผู้ปฏิบัติงานมีจำนวนจำกัด (5.1) | ภาระงานและเวร | On-call + Automation |
| 5 | การตีความ ifSpeed → ifHighSpeed (GAP-01) | ตัวเลข Utilization ผิดหากไม่แก้ | ยืนยันการตีความใน Gate 1 |
| 6 | ขอบเขต Accounting (TBD-SCOPE-01/02) | อาจกลายเป็นระบบเก็บข้อมูลจราจรหลักโดยไม่ตั้งใจ | ยืนยัน "ไม่ทำซ้ำ" ตามข้อเสนอ |

---

## 7. TBD ที่ต้องตอบก่อน Phase 2 (ขั้นต่ำ)

| กลุ่ม | TBD |
|---|---|
| ขนาดเครือข่าย | TBD-NET-01, TBD-NET-02, TBD-NET-03 |
| อุปกรณ์/SNMP | TBD-DEV-01, TBD-DEV-02 |
| Integration | TBD-INT-01, TBD-INT-03, TBD-INT-07 |
| เวลาราชการ | TBD-ORG-02 |
| โครงสร้างพื้นฐาน | TBD-INF-01, TBD-INF-02 |
| กฎหมาย/ข้อมูล | TBD-LEGAL-03 |

> ข้ออื่น (🟠/🟢) ตอบก่อนพัฒนาโมดูลนั้นได้ และไม่บล็อกการเริ่ม Phase 2

---

## 8. สิ่งที่ขออนุมัติ

1. **อนุมัติ Gate 1** — ยอมรับ Requirement Specification, Mapping, TBD Register และ Traceability ฉบับนี้
2. **ยืนยันข้อเสนอขอบเขต 3 ข้อ** (TBD-SCOPE-01/02/03): NMS ไม่เป็นที่เก็บข้อมูลจราจรหลัก, ไม่สร้าง/ระงับบัญชีเอง, NMS เก็บ Incident ทางเทคนิคและเชื่อมกับระบบบริการออนไลน์
3. **ยืนยันการเพิ่มสิทธิ์ Approver** ใน RBAC และหลัก SoD
4. **ยืนยันการตีความ GAP-01** (ใช้ `ifHighSpeed` กับพอร์ต > 4.29 Gbps)

---

## 9. ขั้นถัดไป (เมื่ออนุมัติ)

**Phase 2 — System Architecture** จะส่งมอบ:

- System Context / Component Diagram และ Data Flow
- Network Architecture (ตำแหน่ง NMS, Management VLAN, ทิศทางเชื่อมอุปกรณ์)
- Database Design (ERD + Retention + Index)
- API Specification (endpoint + สิทธิ์ + error model)
- Security Architecture (Threat Model, RBAC Matrix, PDPA, แผนทดสอบ)
- Deployment Architecture (Docker Compose, Backup/Restore, Self-monitoring)
- ADR + PoC ความเสี่ยงสูง (SNMPv3/exporter, Alertmanager webhook, ฟอนต์ไทย PDF, Prisma migration)
- ตาราง Mapping FR → component → table → endpoint

**เงื่อนไข:** ต้องตอบ TBD กลุ่ม 🔴 อย่างน้อย 6 ข้อใน §7 มิฉะนั้น Phase 2 จะถูกทำเครื่องหมายว่า "อยู่บนสมมติฐาน" และต้องทบทวนเมื่อได้คำตอบ
