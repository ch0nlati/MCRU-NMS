# Phase 2A — Interactive Topology Demo: Implementation Status

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ (Demo Data)** — พร้อมตรวจรับ Phase 2A |
| วันที่ | 28 พฤศจิกายน 2569 |
| Stack | Next.js + React Flow · Elysia + Prisma · PostgreSQL |
| ข้อมูล | **Demo ล้วน** (`origin=simulated`, `origin=demo`) — ไม่มีอุปกรณ์จริง |

## 1. สิ่งที่ส่งมอบ

### Database
- `topology_views`, `topology_groups`, `topology_nodes`, `topology_links`
- enum: mode/media/layer/kind/origin/link status
- ขยาย `DeviceType`: load_balancer, internet_gateway, virtual_machine, storage, printer, other
- Seed: 15 demo devices, 60 nodes (4 views), 16 links, 2 demo alerts

### API
- `GET /api/v1/topology/views`
- `GET /api/v1/topology/views/:id/graph` — nodes/links/groups/summary + status resolver
- `PATCH /api/v1/topology/views/:id/layout` — บันทึกตำแหน่ง node + audit + version
- Status คำนวณจาก Alert/Interface จริง (ใน demo มาจาก alert/interface seed) — ไม่สุ่มใน resolver
- ทุก node/links มี `dataOrigin`

### UI
- 4 views: Hierarchical, Physical, Logical (VLAN groups), Data Center
- React Flow: zoom/pan/drag, fit view, mini-map
- Summary cards 8 ตัว
- Search name/IP, filter type/status/group
- Device Panel: IP/type/vendor/model/location/interfaces/CPU/RAM (Unknown)/lastSeen/alerts
- Link Panel: interfaces/media/layer/kind/status/utilization/loss/latency/verified/origin
- Legend + Demo badge
- Dark/Light toggle (module-level)
- Export JSON
- Mobile layout (panel ใต้ canvas)

## 2. หลักฐาน

- Typecheck 4/4
- Tests **86/86** (เพิ่ม topology graph/layout test)
- E2E **30 screenshots**; ภาพ topology: `docs/phase4/screenshots/10-topology.png`
- Responsive 19 หน้า @390–1024 ผ่าน
- Demo counts: 15 devices, 16 links, 13 online, 1 warning, 1 down, 1 critical alert

## 3. ข้อจำกัดที่ยังไม่ทำ (Phase 2B/2C)

1. **ยังไม่มี UI เพิ่ม/แก้/ลบ device/link** — มีเพียง drag layout (API CRUD ยังไม่ทำ)
2. **ยังไม่เชื่อม monitoring metrics จริง** — utilization/loss/latency = Unknown; CPU/RAM = Unknown
3. **Discovery ยังเป็น TCP scan เดิม** — ยังไม่มี ICMP/SNMP/LLDP/CDP/ARP/MAC
4. **ไม่มี realtime SSE topology events** — ต้อง refresh/เปลี่ยน view
5. **ไม่มี historical snapshot/fault propagation**
6. **Export ยังเป็น JSON** — ยังไม่มี SVG/PNG
7. Group ยังเป็น filter/legend — ยังไม่มี collapse/expand
8. Dark mode เป็น module-level — ยังไม่จำค่า/ทั้งระบบ

## 4. Phase 2B ที่เสนอ

- Discovery adapters: ICMP, SNMP v2c/v3, LLDP/CDP, ARP/MAC
- SNMP credential encryption + evidence + verify/import
- Status resolver ต่อ metrics/Prometheus + link metrics
- SSE topology events
- Add/edit/delete UI + audit
- Export SVG/PNG
- Historical snapshot + fault propagation

## 5. วิธีตรวจรับ

```powershell
bun run db:seed
bun run dev:api
bun run dev:web
# เปิด http://localhost:3000/topology
```

1. สลับ 4 view
2. คลิก device/link ดู panel
3. ค้นหา/filter
4. ลาก node → refresh → ตำแหน่งคงอยู่
5. Export JSON
6. ตรวจ Demo badge และค่า Unknown (ไม่มีการเดา)
