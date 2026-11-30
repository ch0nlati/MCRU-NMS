# MCRU NMS — Network Topology & Auto Discovery (Phase 1)

> สถานะ: **Phase 1–2H เสร็จ** — Map, Discovery, SNMP, History/Diff/Restore, Fault path, Credential lifecycle (รอตรวจรับ)

| ไฟล์ | เนื้อหา |
|---|---|
| `01-requirements.md` | FR/NFR, กฎข้อมูลจริง/Demo, acceptance |
| `02-architecture.md` | สถาปัตยกรรม, Elysia vs FastAPI, SSE vs WebSocket, discovery pipeline |
| `03-data-model.md` | โมเดล View/Node/Link/Evidence/Snapshot |
| `04-api-spec.md` | REST + realtime + status resolver + test cases |
| `05-ui-wireframe.md` | NOC UI 4 โหมด, panels, dark/light, responsive |
| `06-risks-tbd.md` | TBD-TOP-01..10, risks, open questions |
| `07-gate-t1.md` | checklist อนุมัติ + Phase 2 scope |
| `08-phase2a-status.md` | **สถานะ Phase 2A + ข้อจำกัด + วิธีตรวจรับ** |
| `09-phase2b-status.md` | **Discovery evidence, monitoring status, SSE + collector contract** |
| `10-phase2c-status.md` | **SNMP v2c collector, link metrics, snapshots/diff** |
| `11-phase2d-status.md` | **LLDP walk, SNMPv3, Prometheus mapping, fault propagation** |
| `12-phase2e-status.md` | **Auto snapshot, fault highlight, credential UI, secret sanitize** |
| `13-phase2f-status.md` | **Credential delete/rotate, snapshot retention, link fault highlight** |
| `14-phase2g-status.md` | **Credential history, snapshot restore, impact path** |
| `15-phase2h-status.md` | **Snapshot diff preview, full restore, credential rotate** |

## ข้อสรุปสำคัญ

- **แนะนำคง Elysia + Prisma + Next.js + SSE** (ไม่แยก FastAPI/WebSocket เว้นแต่ผู้ว่าจ้างยืนยัน)
- ใช้ **React Flow** สำหรับ interactive map
- เริ่ม **Phase 2A: Demo Interactive Map** ก่อน แล้วจึงต่อ SNMP/LLDP
- ห้ามนำสถานะ Demo มาปนกับ Monitoring จริง; ทุก node/link ต้องมี `dataOrigin`
- SNMP credential ต้องเข้ารหัสและไม่ส่ง frontend

## เอกสารที่เกี่ยวข้อง

- ระบบเดิม: `docs/phase4/01-implementation-status.md`
- Deployment: `docs/phase6/02-deployment-runbook.md`
- คู่มือ: `docs/reference/manual.md`
