# Equipment Inventory API

Base: same-origin `/api/equipment` — ต้องมี session cookie และ CSRF สำหรับ POST/PUT/DELETE

## Authentication

ใช้ session cookie `nms_session` และ header `x-csrf-token`

| Role | Read | Create/Update | Delete |
|---|---|---|---|
| Viewer | ✅ | ❌ | ❌ |
| Editor (`network_admin`, `operator`) | ✅ | ✅ | ❌ |
| Administrator (`super_admin`) | ✅ | ✅ | ✅ |

## Endpoints

### GET `/api/equipment`

Query:

| Name | ค่า |
|---|---|
| `q` | ชื่อหรือ IP |
| `type` | code เช่น `core_switch` |
| `status` | `manual/verified/pending/rejected` |
| `source` | `manual/imported/api/simulated` |
| `location` | ชื่อตำแหน่ง |
| `page` | เริ่ม 1 |
| `pageSize` | 1–100 |
| `sortBy` | `name/type/ip/status/source/location/updatedAt` |
| `sortDir` | `asc/desc` |

Response:

```json
{
  "data": [
    {
      "id": "1",
      "deviceName": "core-sw-01",
      "deviceType": "core_switch",
      "deviceTypeName": "สวิตช์หลัก",
      "ipAddress": "192.0.2.10",
      "status": "verified",
      "statusName": "ยืนยันแล้ว",
      "source": "manual",
      "sourceName": "บันทึกโดยผู้ใช้งาน",
      "location": "ศูนย์ข้อมูล",
      "version": 1,
      "updatedAt": "2026-12-01T..."
    }
  ],
  "meta": { "total": 1, "page": 1, "pageSize": 20, "totalPages": 1 }
}
```

### GET `/api/equipment/:id`

คืนข้อมูลอุปกรณ์; ไม่พบ/ถูกลบ → 404

### POST `/api/equipment`

```json
{
  "deviceName": "core-sw-01",
  "deviceType": "core_switch",
  "ipAddress": "192.0.2.10",
  "status": "manual",
  "source": "manual",
  "location": "ศูนย์ข้อมูล",
  "description": "",
  "model": "",
  "serialNumber": "",
  "firmwareVersion": "",
  "vlanId": 10,
  "portInfo": "Gi1/0/1 uplink"
}
```

Validation:

- ชื่อห้ามว่าง/ซ้ำ → 409
- IP ต้องเป็น IPv4 หรือ IPv6 → 400
- type/status/source ต้องมีใน lookup
- duplicate IP → 409

### PUT `/api/equipment/:id`

ต้องส่ง `version` เดิม; ถ้าไม่ตรง → 409 (optimistic locking)

### DELETE `/api/equipment/:id`

- เฉพาะ `super_admin`
- Soft delete (`deleted_at`)
- เขียน audit

### GET `/api/equipment/statistics`

```json
{
  "data": {
    "total": 0,
    "switches": 0,
    "firewalls": 0,
    "accessPoints": 0,
    "servers": 0,
    "verified": 0,
    "pending": 0,
    "simulated": 0,
    "byType": [],
    "byStatus": [],
    "bySource": []
  }
}
```

### GET `/api/equipment/types|statuses|sources|locations`

Lookup IDs เป็น string (BigInt-safe)

### GET `/api/equipment/export?format=csv|xlsx|pdf`

- CSV UTF-8 BOM
- XLSX
- PDF (Chrome headless)
- ใช้ filter เดียวกับ list

### POST `/api/equipment/import`

### POST `/api/equipment/bulk-verify`

ยืนยันอุปกรณ์หลายรายการพร้อมกัน

```json
{ "ids": ["89", "90", "91"] }
```

- Permission: `inventory.write`
- สูงสุด 200 รายการ
- เปลี่ยนสถานะเป็น `verified`
- เพิ่ม version และเขียน audit `equipment.bulk_verify`
- Response: `{ "data": { "verified": 3 } }`

```json
{
  "filename": "equipment.csv",
  "csv": "device_name,device_type,ip_address,status,source,location\n..."
}
```

หรือ XLSX:

```json
{ "filename": "equipment.xlsx", "contentBase64": "..." }
```

Response:

```json
{ "data": { "created": 1, "errors": [{ "row": 2, "message": "IP ไม่ถูกต้อง" }] } }
```

## Error Format

ใช้ problem+json:

```json
{
  "type": "https://nms.local/errors/CONFLICT",
  "title": "ชื่ออุปกรณ์หรือ IP นี้มีอยู่แล้ว",
  "status": 409,
  "errors": []
}
```
