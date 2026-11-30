# Network Diagram API Reference

Base: `/api/v1/diagrams`  
Auth: `Cookie: nms_session=...`; write ต้องมี `x-csrf-token`  
`{id}`, `{nodeId}`, `{linkId}` ต้องเป็น UUID จริง — ค่าอื่นจะได้ 404 (ไม่ใช่ 500)

## 1. Endpoints

| Method | Path | สิทธิ์ | หน้าที่ |
|---|---|---|---|
| GET | `/` | topology.read | list + pagination |
| POST | `/` | topology.write | สร้าง diagram |
| GET | `/:id` | topology.read | graph เต็ม + summary |
| GET | `/:id/graph` | topology.read | graph เต็ม (alias) |
| GET | `/:id/nodes` | topology.read | รายการ node |
| GET | `/:id/links` | topology.read | รายการ link |
| PATCH | `/:id` | topology.write | เปลี่ยนชื่อ/สถานะ (ต้องมี version) |
| DELETE | `/:id` | topology.write | ลบ diagram + cascade |
| POST | `/:id/nodes` | topology.write | เพิ่ม node |
| PATCH | `/:id/nodes/:nodeId` | topology.write | แก้ node (ตำแหน่ง/kind/label) |
| DELETE | `/:id/nodes/:nodeId` | topology.write | ลบ node + link |
| POST | `/:id/links` | topology.write | เพิ่ม link node-to-node |
| PATCH | `/:id/links/:linkId` | topology.write | แก้ link |
| DELETE | `/:id/links/:linkId` | topology.write | ลบ link |
| PUT | `/:id/graph` | topology.write | แทน graph ทั้งหมด (transaction + version) |
| GET | `/:id/validate` | topology.read | ตรวจความถูกต้องแบบ read-only |

## 2. สร้าง diagram

```http
POST /api/v1/diagrams
Content-Type: application/json
x-csrf-token: <csrf>

{ "name": "MCRU Core Network", "description": "แผนผังหลัก" }
```

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "MCRU Core Network",
    "status": "draft",
    "version": 1,
    "nodes": [],
    "links": [],
    "summary": { "nodeCount": 0, "linkCount": 0, "isolatedNodeCount": 0 }
  }
}
```

## 3. เพิ่ม node

```http
POST /api/v1/diagrams/{id}/nodes
Content-Type: application/json

{
  "label": "Core Switch",
  "kind": "switch",
  "x": 320,
  "y": 120,
  "width": 160,
  "height": 64,
  "parentId": null,
  "metadata": { "vendor": "Cisco" }
}
```

`kind`: `router | switch | firewall | server | cloud | internet | user | storage | group | other`  
`parentId`: UUID ของ group (ถ้าอยู่ใน group; 1 ระดับ)

## 4. เพิ่ม link

```http
POST /api/v1/diagrams/{id}/links
Content-Type: application/json

{
  "sourceNodeId": "<core-id>",
  "targetNodeId": "<dist-id>",
  "label": "10G",
  "kind": "fiber",
  "direction": "one_way"
}
```

`kind`: `ethernet | fiber | wireless | logical | tunnel`  
`direction`: `one_way | two_way`

ข้อผิดพลาด:

```json
{ "status": 400, "detail": "ห้าม self-loop" }
{ "status": 409, "detail": "มี link ระหว่างคู่นี้อยู่แล้ว" }
```

## 5. บันทึกทั้ง graph

```http
PUT /api/v1/diagrams/{id}/graph
Content-Type: application/json

{
  "version": 7,
  "nodes": [
    { "id": "<node-a>", "label": "Group A", "kind": "group", "x": 100, "y": 60, "width": 500, "height": 300 },
    { "id": "<node-b>", "label": "Core", "kind": "switch", "x": 40, "y": 50, "parentId": "<node-a>" }
  ],
  "links": []
}
```

> bulk ต้องมี `id` ของทุก node (ใช้ UUID เดิมหรือ UUID ใหม่) เพื่อให้ link อ้างได้  
> ถ้า `version` ไม่ตรง → `409` และไม่มีการเปลี่ยนแปลงใด ๆ

## 6. ตรวจสอบ graph

```http
GET /api/v1/diagrams/{id}/validate
```

```json
{ "data": { "valid": true, "errors": [], "summary": { "nodeCount": 2, "linkCount": 1, "isolatedNodeCount": 0 } } }
```

## 7. List

```http
GET /api/v1/diagrams?page=1&pageSize=20&status=published&q=core
```

```json
{
  "data": [
    { "id": "...", "name": "MCRU Core Network", "status": "draft", "version": 7, "nodeCount": 2, "linkCount": 1 }
  ],
  "meta": { "total": 1, "page": 1, "pageSize": 20 }
}
```

## 8. Real-time events

```http
GET /api/v1/events/stream
```

เมื่อ diagram เปลี่ยน:

```json
{
  "type": "diagram.changed",
  "data": {
    "diagramId": "<uuid>",
    "version": 8,
    "action": "graph.replace",
    "actor": "netadmin"
  }
}
```

UI ใช้ event นี้แจ้ง "มีการแก้ไขจาก …" และให้ผู้ใช้โหลดเวอร์ชันใหม่ (ไม่ทับงานที่ยังไม่บันทึก)

## 9. ตัวอย่าง PowerShell (write)

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4000/api/v1/auth/login `
  -ContentType 'application/json' -Body '{"username":"admin","password":"ChangeMe!2569"}' `
  -SessionVariable s
$headers = @{ 'x-csrf-token' = $login.csrfToken }
$d = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4000/api/v1/diagrams `
  -WebSession $s -Headers $headers -ContentType 'application/json' `
  -Body '{"name":"My Diagram"}'
$d.data.id
```
