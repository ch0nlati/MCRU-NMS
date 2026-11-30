# MCRU NMS — Network Topology Module: API Specification (Phase 1)

Base: `/api/v1/topology` · Auth: session cookie + CSRF สำหรับ mutation · RBAC ตามระบบเดิม

## 1. Permissions

| Permission | ใช้กับ |
|---|---|
| `topology.read` | GET ทุก endpoint |
| `topology.write` | POST/PATCH/DELETE view/node/link/layout |
| `topology.export` | export |
| `discovery.write` | สแกน/ยืนยัน discovery |
| `credential.manage` | SNMP credential (ไม่เปิดอ่านค่าจริง) |

## 2. Views

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/views` | รายการ view + mode/default |
| POST | `/views` | สร้าง view (name, mode, filter) |
| PATCH | `/views/:id` | เปลี่ยนชื่อ/filter/default |
| DELETE | `/views/:id` | ลบ view (ไม่ลบ device/link) |
| GET | `/views/:id/graph` | graph ของ view |
| PATCH | `/views/:id/layout` | บันทึกตำแหน่ง node หลายรายการ |

### Graph response

```json
{
  "data": {
    "view": { "id": "...", "name": "Campus Physical", "mode": "physical" },
    "summary": {
      "devices": 120, "online": 110, "warning": 5, "offline": 3, "unknown": 2,
      "links": 180, "activeLinks": 170, "failedLinks": 4, "criticalAlerts": 2
    },
    "nodes": [
      {
        "id": "node-uuid", "deviceId": "dev-uuid", "kind": "device",
        "label": "core-01", "type": "core_switch", "x": 120, "y": 80,
        "status": "online", "dataOrigin": "real",
        "alertCount": 0, "interfaceCount": 24,
        "cpuPct": 21.5, "memPct": 44.0, "lastSeen": "2026-11-28T03:00:00Z"
      }
    ],
    "links": [
      {
        "id": "link-uuid", "sourceNodeId": "node1", "targetNodeId": "node2",
        "sourceInterface": "Te1/0/1", "targetInterface": "Te1/0/1",
        "media": "fiber", "layer": "l2", "kind": "trunk",
        "status": "up", "utilizationPct": 37.2, "lossPct": 0, "latencyMs": 1.4,
        "origin": "discovered", "confidence": 0.95, "verified": true,
        "lastUpdated": "2026-11-28T03:00:00Z"
      }
    ],
    "groups": []
  }
}
```

**กฎ:** ค่าที่ไม่มี = `null`; status unknown = `unknown`; ทุก node/link มี `dataOrigin`

## 3. Nodes / Links

| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/views/:id/nodes` | เพิ่ม node (device หรือ placeholder) |
| PATCH | `/nodes/:id` | แก้ label/group/collapsed |
| DELETE | `/nodes/:id` | ลบ node (ไม่ลบ device) |
| POST | `/links` | สร้าง link (manual) |
| PATCH | `/links/:id` | แก้ media/kind/verified/metadata |
| DELETE | `/links/:id` | ลบ link |
| GET | `/links/:id` | รายละเอียด + metrics ล่าสุด |
| GET | `/links/:id/metrics?from=&to=` | series utilization/loss/latency (จาก provider) |

**Validation:** source≠target, device มีจริง, interface อยู่กับ device, duplicate unique key, media/kind enum, ต้องมี `topology.write`

## 4. Summary / Search

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/summary?viewId=` | summary cards |
| GET | `/search?q=&viewId=` | name/IP/hostname |
| GET | `/devices/:id/status` | status + source + lastUpdated |
| GET | `/devices/:id/history?from=&to=` | monitoring history (จาก alert/metrics) |

## 5. Discovery

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/discovery/evidence?deviceId=&source=` | evidence ที่ค้นพบ |
| POST | `/discovery/verify` | ยืนยัน proposed links/nodes (SoD ตามระบบเดิม) |
| POST | `/discovery/import` | นำเข้า candidate/link (ต้อง verified) |
| GET | `/discovery/proposed` | รายการรอตรวจ |

**ห้าม**ส่ง SNMP community/secret ใน response; ใช้ `credentialRef` แบบ mask

## 6. Export

| Method | Path | รูปแบบ |
|---|---|---|
| GET | `/views/:id/export.svg` | SVG |
| GET | `/views/:id/export.png` | PNG (server/headless) |
| GET | `/views/:id/export.json` | graph JSON (audit) |

ทุก export เขียน audit `topology.export`

## 7. Realtime

### 7.1 SSE (เสนอ — ใช้ของเดิม)

`GET /api/v1/events/stream` ที่มีอยู่ แล้วเพิ่ม event:

```json
{ "type": "topology.node.status", "data": { "viewId": "...", "nodeId": "...", "status": "critical", "dataOrigin": "real", "alertId": "..." } }
{ "type": "topology.link.status", "data": { "linkId": "...", "status": "down", "utilizationPct": null } }
{ "type": "topology.alert", "data": { "deviceId": "...", "severity": "high" } }
```

- ส่งเฉพาะ delta ไม่ส่ง graph ทั้งก้อน
- client reconnect + GET graph ใหม่เมื่อหลุด

### 7.2 WebSocket (ถ้าอนุมัติ TBD-TOP-02)

`GET /api/v1/topology/ws` (upgrade) · message `{op:"subscribe", viewId}` · server push schema เดียวกับ SSE
**ต้องมี auth ก่อน upgrade + rate limit**

## 8. Error / Concurrency

- 401/403/404/409/422 ตาม problem+json เดิม
- layout PATCH ใช้ `If-Match: version` หรือ `expectedVersion` → 409 ถ้าชนกัน
- mutation ทุกครั้ง audit (before/after)

## 9. ตัวอย่าง Status Resolver

```ts
type TopologyStatus = "online" | "warning" | "degraded" | "critical" | "unknown";
// priority: critical > degraded > warning > online > unknown
```

- alert open/ack severity critical → critical
- interface down บางส่วน/loss/latency เกิน → degraded
- CPU/RAM/utilization เกิน warning → warning
- มี sample ล่าสุดปกติ → online
- ไม่มี sample → unknown (ห้ามเขียว)

## 10. Test Cases (ขั้นต่ำ)

1. graph ของ view ว่าง → 200 + summary 0
2. สร้าง link ซ้ำ → 409
3. link source=target → 422
4. viewer เรียก POST → 403
5. device ไม่มี metrics → unknown
6. alert critical → node critical
7. layout version ชน → 409
8. discovery ยังไม่ verify → import ไม่ได้
9. export โดยไม่มีสิทธิ์ → 403
10. SSE event เปลี่ยนสถานะ → client ได้รับภายใน 5s
