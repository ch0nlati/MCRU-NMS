# Swagger / OpenAPI

## 1. เปิดใช้งาน

Elysia ใช้ `@elysiajs/swagger` สร้างเอกสารจาก TypeBox schema ของทุก route โดยอัตโนมัติ

- Swagger UI: `http://127.0.0.1:4000/docs`
- OpenAPI JSON: `http://127.0.0.1:4000/docs/json`
- ปิดใน production: `SWAGGER_ENABLED=false`

## 2. Authentication

OpenAPI ใช้ cookie scheme:

```yaml
components:
  securitySchemes:
    cookieAuth:
      type: apiKey
      in: cookie
      name: nms_session
security:
  - cookieAuth: []
```

หมายเหตุ: Swagger UI ทดสอบ write ต้องมี `x-csrf-token` จาก response login ด้วย (Swagger ไม่ได้แนบ header นี้ให้อัตโนมัติ) แนะนำใช้ curl/Postman สำหรับ mutation

## 3. ตรวจ spec

```powershell
curl.exe -s http://127.0.0.1:4000/docs/json -o openapi.json
$spec = Get-Content openapi.json -Raw | ConvertFrom-Json
$spec.paths.PSObject.Properties.Name | Where-Object { $_ -like '*diagrams*' }
```

ผลที่ควรได้:

```text
/api/v1/diagrams
/api/v1/diagrams/{id}
/api/v1/diagrams/{id}/graph
/api/v1/diagrams/{id}/nodes
/api/v1/diagrams/{id}/links
/api/v1/diagrams/{id}/nodes/{nodeId}
/api/v1/diagrams/{id}/links/{linkId}
/api/v1/diagrams/{id}/validate
```

## 4. Eden (optional)

ถ้าต้องการใช้ Eden client type-safe:

```ts
import { treaty } from "@elysiajs/eden";
import type { App } from "../../apps/api/src/app";

const api = treaty<App>("http://127.0.0.1:4000");
const { data } = await api.api.v1.diagrams.get();
```

> ต้อง export type `App` จาก `createApp()` และเพิ่ม `@elysiajs/eden` ฝั่ง client; ปัจจุบัน Swagger/OpenAPI ถูกใช้เป็น contract หลัก

## 5. Validation

- Body/query ตรวจด้วย TypeBox ที่ route
- Business validation อยู่ใน `diagramService.ts` (self-loop, duplicate, node ข้าม diagram, version)
- Error ใช้ `application/problem+json` ตาม RFC 7807
