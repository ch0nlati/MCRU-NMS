# MCRU NMS — Network Topology Module: Architecture (Phase 1)

| รายการ | ค่า |
|---|---|
| Phase | 1 — Architecture (ยังไม่อนุมัติพัฒนา) |
| Stack ปัจจุบัน | Next.js 15 + TypeScript + Tailwind 4 · Elysia 1.4 + Bun · Prisma 6 + PostgreSQL 16 · SSE |
| Stack ใน Prompt | Next.js · Python FastAPI · WebSocket |

## 1. ข้อขัดแย้งที่ต้องตัดสินใจ

### D1 — Backend: Elysia (ปัจจุบัน) vs FastAPI (Prompt)

| ทางเลือก | ข้อดี | ข้อเสีย |
|---|---|---|
| **A. คง Elysia + Prisma (แนะนำ)** | ใช้ auth/RBAC/audit/DB/SSE เดิม; deploy ชุดเดียว; ไม่ต้อง sync ข้อมูลข้ามภาษา | ไม่ตรง Prompt ตรงตัว |
| B. เพิ่ม FastAPI เฉพาะ topology | ตรง Prompt; ทีม Python แยกได้ | ต้องทำ auth/CSRF/RBAC ซ้ำ, DB สองทาง, deploy/backup ซับซ้อน, เสี่ยงข้อมูลไม่ตรง |
| C. ย้ายทั้งระบบไป FastAPI | ตรง Prompt | งานมหาศาล เสี่ยง regression ทั้งระบบ |

**ข้อเสนอ:** คง Elysia + Prisma; ถ้าจำเป็นต้องใช้ Python ให้เป็น **discovery worker แบบแยก** (อ่าน DB/เขียน evidence ผ่าน internal API) ไม่ใช่ API หลัก

### D2 — Realtime: WebSocket vs SSE

| ทางเลือก | เหมาะกับ |
|---|---|
| **SSE (ปัจจุบัน, แนะนำ)** | สถานะทางเดียว server→client, ใช้ HTTP/auth เดิม, reconnect ง่าย |
| WebSocket | ต้องส่ง client→server ถี่ (collaborative drag, cursor) หรือ binary |

**ข้อเสนอ:** ใช้ SSE ช่อง `topology` สำหรับ status/link events; เพิ่ม WebSocket เฉพาะเมื่อมี collaborative editing (Phase 4)

## 2. Component Architecture

```
Next.js (Topology UI)
  ├─ Graph Renderer (React Flow)
  ├─ Summary / Filters / Panels
  └─ Realtime client (SSE)
        │ REST + SSE
Elysia API
  ├─ Topology API (views/nodes/links/layout/groups)
  ├─ Status Resolver (alerts + interfaces + metrics)
  ├─ Discovery API (scopes/candidates/evidence/verify)
  └─ Audit/RBAC
        │
Topology Engine (module)
  ├─ Link Builder / dedupe / confidence
  ├─ Layout Service (auto + manual)
  ├─ Snapshot/Change writer
  └─ Fault Propagation
        │
Discovery Engine (worker/adapters)
  ├─ ICMP / SNMP v2c/v3
  ├─ LLDP / CDP
  ├─ ARP / MAC / Routing
  └─ Evidence staging
        │
Prisma/PostgreSQL  ◄── Monitoring Engine (read)
  Devices/Interfaces/Links/Views
  Evidence/History/Credentials(encrypted)
```

## 3. Separation of Concerns

| ชั้น | รับผิดชอบ | ไม่รับผิดชอบ |
|---|---|---|
| Topology API | CRUD view/link/layout | เก็บ metric ดิบ |
| Status Resolver | คำนวณสถานะจาก monitoring | สร้าง metric เอง |
| Discovery Engine | เก็บ evidence + เสนอ | เขียน topology จริงก่อนยืนยัน |
| Monitoring Engine | SNMP/ICMP/metrics/alerts | layout/position |
| Frontend | render/Interaction | ตัดสินสถานะเอง |

## 4. Status Resolver

ลำดับความสำคัญ (สูง→ต่ำ):
1. `critical` — อุปกรณ์ down / link down / alert critical
2. `degraded` — interface down บางส่วน / packet loss สูง / latency สูง
3. `warning` — CPU/RAM/bandwidth เกินเกณฑ์ warning
4. `online` — มีข้อมูล monitoring ล่าสุดและปกติ
5. `unknown` — ไม่มีข้อมูล/ไม่ monitored

- แหล่งข้อมูล: `Alert` (open/ack), `Interface.operStatus`, metrics provider (simulated/prometheus)
- ทุก response มี `dataOrigin` และ `lastUpdated`
- ห้าม fallback เป็นสีเขียวเมื่อไม่มีข้อมูล → ใช้เทา
- ค่า threshold ต้องมาจาก alert rule/env ไม่ hardcode ใน UI

## 5. Discovery Pipeline

```
Scope (CIDR + อนุมัติ)
  → ICMP/port sweep
  → SNMP sysDescr/sysName/ifTable
  → LLDP/CDP neighbors
  → ARP/MAC/routing
  → Evidence (source, raw, confidence, collectedAt)
  → Candidate/Proposed Link (pending)
  → ผู้ดูแลตรวจสอบ → Verify/Import
  → Topology Link (verified/manual)
```

- SNMP credentials: เก็บเข้ารหัส AES-256-GCM (MASTER_KEY), ไม่ส่งกลับ frontend, ใช้เฉพาะ worker
- ทุกการสแกนต้องมี scope + ผู้อนุมัติ (SoD) ตามของเดิม
- Discovery เป็น read-only ต่ออุปกรณ์

## 6. Fault Propagation / Historical

- **Fault propagation:** สร้าง directed graph ตาม layer; เมื่อ node down ให้ BFS หา downstream; ทำเครื่องหมาย `impacted` ไม่สร้าง alert ซ้ำ; root cause มาจาก alert แรก/อุปกรณ์ต้นทาง
- **Snapshots:** เขียน `TopologySnapshot` เมื่อมี structural change หรือรายวัน; เก็บ delta (`TopologyChange`) เพื่อดูย้อนหลัง
- Retention ตามนโยบาย NMS (TBD-TOP-09)

## 7. Performance / Scale

- Graph API แยก summary/graph/detail; graph paginate ตาม view/group
- Frontend ใช้ React Flow + chỉ render node ใน viewport (clustering เมื่อ >500 nodes)
- Layout คำนวณ server สำหรับ auto; manual เก็บต่อ view
- Cache summary 5–10s; invalidate จาก event
- Load test เป้าหมาย 500 nodes / 2,000 links

## 8. Security

- RBAC: `topology.read`, `topology.write`, `topology.export`, `discovery.write`, `credential.manage`
- Audit: create/update/delete link/device/layout, verify discovery, credential rotate
- Input validation: CIDR, IP, port, type enum, position bounds
- ไม่มี SNMP community/v3 secret ใน API response/log
- CSRF สำหรับ mutation ตามระบบเดิม
- Export ต้อง audit

## 9. Technology Decisions (เสนอ)

| ส่วน | เลือก | เหตุผล |
|---|---|---|
| Graph UI | **@xyflow/react (React Flow)** | drag/drop, custom node/edge, เหมาะ topology |
| State | React state + server fetch | ไม่เพิ่ม state library ใน Phase 2 |
| Auto layout | ELK.js (ภายหลัง) | hierarchical/layered |
| Realtime | SSE | ใช้ของเดิม |
| Testing | Playwright + bun test | ตามระบบเดิม |

## 10. สถาปัตยกรรมที่ยังไม่ตัดสิน

ดู `06-risks-tbd.md` — TBD-TOP-01..10 ต้องอนุมัติก่อน Phase 2
