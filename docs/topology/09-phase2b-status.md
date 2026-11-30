# Phase 2B — Discovery Evidence + Monitoring Status + SSE

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ (Collector contract)** — รอตรวจรับ Phase 2B |
| วันที่ | 28 พฤศจิกายน 2569 |
| ข้อมูล | Demo devices (simulated) — ไม่มีอุปกรณ์จริง |

## 1. สิ่งที่ส่งมอบ

### Discovery Evidence
- โมเดล `discovery_evidence` (source: icmp/snmp/lldp/cdp/arp/mac/routing, payload, confidence, collectedAt)
- `POST /internal/discovery/evidence` (Bearer INTERNAL_TOKEN) — collector ส่ง LLDP/CDP/SNMP/ARP/MAC/routing
- LLDP/CDP payload ที่มี `neighbors` → สร้าง **proposed topology link** (`origin=discovered`, `verified=false`, confidence, metadata)
- Dedupe link ที่มีอยู่แล้ว
- `GET /api/v1/discovery/evidence` (inventory.read)
- `GET /api/v1/discovery/proposed` (topology.read)
- `POST /api/v1/discovery/proposed/:id/verify|reject` (topology.write + audit)

### Monitoring Status
- Status Resolver กลาง (`topologyStatus.ts`) ใช้ Alert + Interface + `getDeviceHealth` (metrics provider)
- Graph API ใช้ resolver เดียวกัน; เพิ่ม `monitoring` provider ใน response
- Scheduler ตรวจสถานะทุก 30s (`TOPOLOGY_STATUS_INTERVAL_MS`) + lease `topology-monitor`
- เปลี่ยนสถานะ → publish `topology.node.status`
- `/api/v1/admin/scheduler` แสดง `lastTopologyAt/lastTopologyResult`

### SSE / UI
- Topology Workspace เปิด `EventSource /api/v1/events/stream`
- รับ `topology.node.status` → อัปเดตสี node แบบ realtime (ไม่ reload)
- รับ `topology.link.discovered|verified|rejected` → reload graph
- `/discovery` แสดง Proposed Links + Evidence + ปุ่มยืนยัน/ปฏิเสธ
- Seed demo: evidence 1 รายการ + proposed link 1 รายการ (LLDP)

## 2. หลักฐาน

- Typecheck 4/4
- Tests: **87/87** (เพิ่ม evidence→proposed→verify)
- E2E 30 ภาพ · responsive 19 หน้า
- Scheduler: `devices=19 changes=0` (ทำงานทุก 30s)
- Graph: monitoring=simulated, nodes=15, links=17 (มี proposed เพิ่ม)

## 3. ข้อจำกัด (Phase 2C)

1. **ยังไม่มี SNMP poller/LLDP collector ในตัว** — ต้องมี collector ภายนอกส่งเข้า internal API
2. ยังไม่มี SNMP credential vault/rotation (collector ถือ credential เอง)
3. Link metrics (utilization/loss/latency) ยัง Unknown — ต้องเชื่อม Prometheus/SNMP metric adapter
4. ยังไม่มี UI add/edit/delete device/link
5. ยังไม่มี Historical Topology/Fault Propagation
6. Export ยังเป็น JSON (SVG/PNG ยังไม่ทำ)

## 4. Collector Contract (ตัวอย่าง)

```http
POST /internal/discovery/evidence
Authorization: Bearer <INTERNAL_TOKEN>
Content-Type: application/json

{
  "source": "lldp",
  "deviceId": "<core-uuid>",
  "confidence": 0.9,
  "payload": {
    "localInterface": "Gi0/1",
    "neighbors": [
      { "deviceId": "<access-uuid>", "remoteInterface": "Gi0/2" }
    ]
  }
}
```

ต้องมี collector ที่รัน `snmpwalk`/LLDP (เช่น lldpd) แล้ว map เป็น JSON ตาม contract นี้
**ห้ามส่ง community/credential ใน payload**

## 5. ตรวจรับ

1. `/discovery` → เห็น Proposed Link (demo-dist-02 ↔ demo-ap-01)
2. กด **ยืนยัน** → link verified; `/topology` เห็นเส้นเชื่อม
3. เปิด `/topology` หลายหน้าต่าง → เมื่อ scheduler เปลี่ยนสถานะ หน้าอื่นอัปเดตโดยไม่ refresh
4. `GET /api/v1/admin/scheduler` → ดู `lastTopologyAt`
