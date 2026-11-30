# Gate T1 — Network Topology Module Requirement & Architecture

| รายการ | ค่า |
|---|---|
| Gate | **T1 — Requirement & Architecture** |
| Module | Network Topology & Auto Discovery |
| วันที่ | 28 พฤศจิกายน 2569 |
| สถานะ | **อนุมัติแล้ว (Phase 2A) — เริ่มพัฒนา Demo Interactive Map** |

## 1. Checklist Gate T1

| # | รายการ | สถานะ |
|---|---|---|
| 1 | Functional Requirements (TOP-FR) | ครบ |
| 2 | Non-Functional Requirements | ครบ |
| 3 | สถาปัตยกรรมและข้อขัดแย้ง Stack | วิเคราะห์แล้ว |
| 4 | Database design ข้อเสนอ | ครบ |
| 5 | API specification | ครบ |
| 6 | UI/UX wireframe 4 โหมด | ครบ |
| 7 | Risks & TBD | ครบ |
| 8 | Demo/ข้อมูลจริงแยกชัด | กำหนดกฎแล้ว |
| 9 | อนุมัติจากผู้ว่าจ้าง | **รอ** |

## 2. ข้อตัดสินใจที่ต้องอนุมัติ

1. **Stack:** คง **Elysia + Prisma + Next.js + SSE** (แนะนำ) หรือใช้ FastAPI/WebSocket ตาม Prompt
2. **Graph library:** React Flow
3. **Phase 2 scope:** Demo interactive topology ก่อน (ไม่เชื่อม SNMP/LLDP จริง)
4. **ขนาดเป้าหมาย:** 2,000 devices / 10,000 links
5. **Historical:** 90 วัน snapshot รายวัน

## 3. Phase 2 ที่เสนอ (หลังอนุมัติ)

### 2A — Demo Interactive Map (1–2 สัปดาห์)
- เพิ่ม `TopologyView/Node/Link/Group` + seed demo
- Graph API + status resolver (demo origin)
- React Flow UI 4 โหมด (เริ่ม Hierarchy/Physical)
- Device/Link panels, search/filter, dark/light, export
- Tests + screenshots

### 2B — Real Discovery (ถัดไป)
- SNMP v2c/v3 adapter + credential encryption
- LLDP/CDP/ARP/MAC/routing evidence
- Verify/import + audit
- Status จาก monitoring จริง + SSE

### 2C — Scale/History
- Snapshot/change, fault propagation, clustering/performance

## 4. Deliverables Mapping ตาม Prompt

| Prompt | เอกสาร/แผน |
|---|---|
| System Architecture | `02-architecture.md` |
| UI Design | `05-ui-wireframe.md` |
| DB Schema | `03-data-model.md` |
| API Spec | `04-api-spec.md` |
| WebSocket Spec | `04-api-spec.md` (SSE ก่อน; WS ถ้าอนุมัติ) |
| Discovery Design | `02-architecture.md`, `03-data-model.md` |
| Source Code | Phase 2 |
| Docker Config | ใช้ของเดิม (`deploy/`) |
| Installation Guide | `docs/phase6/02-deployment-runbook.md` |
| User Manual | Phase 2 |
| Test Cases | `04-api-spec.md`, Phase 2 |

## 5. เงื่อนไขก่อนเริ่ม Phase 2

- [ ] อนุมัติ Stack (Elysia/Prisma/SSE)
- [ ] อนุมัติ Phase 2A Demo scope
- [ ] ยืนยันไม่มีข้อมูลอุปกรณ์จริงใน seed
- [ ] อนุมัติ Graph library (React Flow)
- [ ] ระบุผู้รับผิดชอบ UAT

## 6. ลงนาม

| บทบาท | ชื่อ | วันที่ | ลายเซ็น |
|---|---|---|---|
| ผู้ว่าจ้าง/ผู้ตรวจรับ | | | |
| ผู้ดูแลเครือข่าย | | | |
| ผู้พัฒนา | | | |
