# Network Diagram API — Design

## 1. เป้าหมาย

1. สร้าง/แก้ไข Network Diagram แบบ node-to-node
2. รองรับ node หลายชนิด (router/switch/firewall/server/cloud/internet/user/storage/other)
3. จัดเก็บตำแหน่ง/ขนาดเพื่อวาดซ้ำได้
4. ป้องกันข้อมูลเสีย: self-loop, duplicate link, node ข้าม diagram
5. รองรับการบันทึกทั้ง graph ในครั้งเดียว (transaction) และ optimistic concurrency
6. มี RBAC + audit + OpenAPI/Swagger

## 2. ไม่รวมในรอบนี้

- UI editor (backend เท่านั้น; frontend ใช้ API นี้ได้)
- Real-time multi-user cursor/lock
- Auto-layout algorithm
- Version history ราย diagram (Topology snapshot มีแยกแล้ว)
- Diagram node ผูก Device แบบบังคับ

## 3. ERD

```mermaid
erDiagram
    NETWORK_DIAGRAM ||--o{ DIAGRAM_NODE : contains
    NETWORK_DIAGRAM ||--o{ DIAGRAM_LINK : contains
    DIAGRAM_NODE ||--o{ DIAGRAM_LINK : source
    DIAGRAM_NODE ||--o{ DIAGRAM_LINK : target

    NETWORK_DIAGRAM {
      uuid id PK
      string name
      string description
      enum status
      int version
      uuid createdById
      uuid updatedById
      datetime createdAt
      datetime updatedAt
    }
    DIAGRAM_NODE {
      uuid id PK
      uuid diagramId FK
      string label
      string kind
      float x
      float y
      float width
      float height
      json metadata
    }
    DIAGRAM_LINK {
      uuid id PK
      uuid diagramId FK
      uuid sourceNodeId FK
      uuid targetNodeId FK
      string label
      enum kind
      enum direction
      json style
      json metadata
    }
```

## 4. กฎข้อมูล

| กฎ | เหตุผล |
|---|---|
| `label` ไม่ว่าง/ไม่ซ้ำใน diagram | ป้องกัน node สับสน |
| `x/y` เป็นตัวเลข ±1,000,000 | กันค่า NaN/หลุด canvas |
| `width/height` > 0 | วาดได้ |
| `sourceNodeId != targetNodeId` | ห้าม self-loop |
| source/target ต้องอยู่ใน diagram เดียวกัน | referential integrity |
| 1 คู่ node มี 1 link (ไม่สนทิศ) | กัน duplicate/กลับทิศ |
| `kind` ตาม enum ที่กำหนด | ควบคุม rendering |
| bulk graph ต้องมี `id` ทุก node | ให้ link อ้างได้แน่นอน |
| `parentId` ต้องชี้ group ใน diagram เดียวกัน | group 1 ระดับ |
| ห้าม nested group / link เชื่อม group | ลดความซับซ้อนของ rendering |
| `version` ตรงกับ DB | optimistic lock |

## 5. Flow: สร้าง diagram

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Elysia API
    participant D as PostgreSQL
    C->>A: POST /api/v1/diagrams
    A->>A: requireUser + topology.write
    A->>D: insert network_diagrams(version=1)
    A->>D: insert audit_logs(diagram.create)
    A-->>C: 200 {data:{id,version,nodes:[],links:[]}}
```

## 6. Flow: บันทึกทั้ง graph

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as DB
    C->>A: PUT /:id/graph {version,nodes,links}
    A->>D: SELECT diagram FOR version
    alt version ไม่ตรง
        A-->>C: 409 problem+json
    else ตรง
        A->>A: validateNodes/validateLinks
        A->>D: BEGIN
        A->>D: DELETE links, nodes
        A->>D: INSERT nodes, links
        A->>D: UPDATE version+1
        A->>D: COMMIT
        A-->>C: 200 graph ใหม่
    end
```

## 7. Concurrency

- ทุก mutation ราย node/link เพิ่ม `version` ของ diagram
- `PATCH /diagrams/:id` และ `PUT /graph` ต้องส่ง `version` ล่าสุด
- ถ้าไม่ตรง → `409 CONFLICT`
- Client ควร reload graph แล้ว merge ก่อนบันทึก

## 8. Security

- อ่าน: `topology.read`; เขียน: `topology.write`
- CSRF header `x-csrf-token` ทุก write
- Audit ทุก mutation (`diagram.create/update/delete`, `node.*`, `link.*`, `graph.replace`)
- ไม่มี secret ใน diagram metadata (ห้ามใส่ credential)
- Swagger UI เปิดเฉพาะเมื่อ `SWAGGER_ENABLED != false`; production แนะนำปิด

## 9. Error format

ใช้ problem+json:

```json
{
  "type": "https://nms.local/errors/BAD_REQUEST",
  "title": "ข้อมูลไม่ถูกต้อง",
  "status": 400,
  "detail": "มี link ระหว่างคู่นี้อยู่แล้ว",
  "errors": []
}
```

| Status | กรณี |
|---|---|
| 400 | validation |
| 401 | ไม่ได้ login |
| 403 | ไม่มีสิทธิ์/CSRF ผิด |
| 404 | ไม่พบ diagram/node/link |
| 409 | version ชน/duplicate link |

## 10. Index/Performance

- `network_diagrams(status, updatedAt)`
- `diagram_nodes(diagramId)`
- `diagram_links(diagramId)`
- unique `(diagramId, sourceNodeId, targetNodeId)`
- จำกัด 500 nodes / 1,000 links ต่อ diagram

## 11. ไฟล์โค้ด

| ไฟล์ | หน้าที่ |
|---|---|
| `packages/db/prisma/schema.prisma` | models/enums |
| `apps/api/src/diagramService.ts` | validation, graph loader, bulk replace |
| `apps/api/src/app.ts` | routes + Swagger + RBAC/audit |
| `apps/api/src/app.test.ts` | integration tests |
