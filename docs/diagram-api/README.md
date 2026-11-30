# Network Diagram API (node-to-node)

Backend API สำหรับสร้าง/แก้ไข Network Diagram แบบ node-to-node บน **Bun + ElysiaJS + Prisma + PostgreSQL** ของ MCRU-NMS

| รายการ | ค่า |
|---|---|
| Base URL | `http://127.0.0.1:4000` (dev) |
| Prefix | `/api/v1/diagrams` |
| Auth | session cookie `nms_session` + `x-csrf-token` สำหรับ write |
| Swagger UI | `/docs` (dev; ปิดได้ด้วย `SWAGGER_ENABLED=false`) |
| OpenAPI JSON | `/docs/json` |
| สิทธิ์ | `topology.read` / `topology.write` |
| ตาราง | `network_diagrams`, `diagram_nodes`, `diagram_links` |

## แนวคิด

- Diagram หนึ่งใบมี node และ link แบบ node-to-node จริง (ไม่ผูกกับ Device เสมอ)
- Node มีตำแหน่ง `x/y` และขนาด; link อ้าง `sourceNodeId`/`targetNodeId`
- 1 คู่ node มีได้ 1 link (กัน duplicate ทั้งทิศทาง) และห้าม self-loop
- การแก้ไขทั้ง graph ใช้ `PUT /:id/graph` + `version` (optimistic concurrency)
- ทุก mutation มี audit (`diagram.*`)
- ลบ diagram → cascade node/link; ลบ node → cascade link ที่เกี่ยวข้อง

## ไฟล์

| ไฟล์ | เนื้อหา |
|---|---|
| `01-design.md` | ERD, validation, concurrency, security, sequence |
| `02-api-reference.md` | endpoint + ตัวอย่าง request/response |
| `03-openapi.md` | Swagger/OpenAPI และวิธีทดสอบ |
| `04-ui.md` | **UI editor: resize/group/auto-layout/PDF/live** |

## เริ่มใช้งาน

```powershell
# login
curl.exe -c cookies.txt -H "Content-Type: application/json" `
  -d '{\"username\":\"admin\",\"password\":\"ChangeMe!2569\"}' `
  http://127.0.0.1:4000/api/v1/auth/login

# เปิด Swagger
start http://127.0.0.1:4000/docs
```
