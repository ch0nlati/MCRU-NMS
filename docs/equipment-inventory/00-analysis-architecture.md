# Network Equipment Inventory — Analysis & Architecture

## 1. แหล่งข้อกำหนด

- คู่มือ `docs/reference/manual.md`
  - 4.2.2 ข้อ 1 — จัดทำบัญชีอุปกรณ์: ชื่อ ตำแหน่ง หมายเลข IP รุ่น และพอร์ตเชื่อมต่อสำคัญ
  - 4.2.3 — บริหารหมายเลข IP/VLAN เวอร์ชันซอฟต์แวร์ ค่าคอนฟิก ผังการเชื่อมต่อ สำรองค่าคอนฟิก และบันทึกการเปลี่ยนแปลง
- สเปกผู้ใช้: Network Equipment Inventory Management

## 2. แนวทางที่เลือก

**เพิ่มเป็นโมดูลใน MCRU-NMS เดิม**

- ใช้ Authentication / Session / CSRF / RBAC / Audit เดิม
- เพิ่มตาราง `equipment*` แยกจาก `devices` เดิม
- เพิ่ม API `/api/equipment`
- เพิ่มหน้า `/inventory`
- ไม่แก้หรือลบข้อมูล `devices` เดิม
- Soft delete เฉพาะ equipment ใหม่

เหตุผล: ไม่ทำลาย topology/alert/incident ที่อ้างอิง `devices` เดิม และส่งมอบได้เร็วกว่าแยก stack ใหม่

## 3. Gap ระหว่างระบบเดิมกับสเปก

| Requirement | ระบบเดิม | สิ่งที่ต้องเพิ่ม |
|---|---|---|
| BIGINT ID | UUID | ตาราง equipment ใหม่ |
| Lookup tables | enum/string | equipment_types/statuses/sources/locations |
| Soft delete | ไม่มี | deleted_at |
| Create/Delete | ไม่มี UI/delete | ฟอร์ม + DELETE soft |
| Filter/Sort/Pagination | บางส่วน | API + UI ครบ |
| Statistics | ไม่มี | `/api/equipment/statistics` |
| Import/Export | ไม่มี | CSV/XLSX/PDF |
| Audit | มี audit chain | ใช้ entityType=equipment |
| Roles | admin/netadmin/operator/viewer | map เป็น Administrator/Editor/Viewer |
| 19 demo rows | 65 rows ใน production | รอ CSV 19 รายการจากผู้ใช้ |

## 4. Database Design

### 4.1 ตารางหลัก

```text
equipment_types
  id BIGINT PK
  code VARCHAR(50) UNIQUE
  name_th VARCHAR(100)
  sort_order INT

equipment_statuses
  id BIGINT PK
  code VARCHAR(30) UNIQUE   -- manual, verified, pending, rejected
  name_th VARCHAR(100)

data_sources
  id BIGINT PK
  code VARCHAR(50) UNIQUE   -- manual, imported, api, simulated
  name_th VARCHAR(100)

locations
  id BIGINT PK
  name VARCHAR(255) UNIQUE
  building VARCHAR(150) NULL
  floor VARCHAR(50) NULL

equipment
  id BIGINT PK
  device_name VARCHAR(150) UNIQUE
  device_type_id BIGINT FK -> equipment_types
  ip_address VARCHAR(45) UNIQUE
  status_id BIGINT FK -> equipment_statuses
  source_id BIGINT FK -> data_sources
  location_id BIGINT NULL FK -> locations
  description TEXT NULL
  model VARCHAR(100) NULL
  serial_number VARCHAR(100) NULL
  firmware_version VARCHAR(100) NULL
  vlan_id INT NULL
  port_info TEXT NULL
  created_by UUID NULL FK -> users
  updated_by UUID NULL FK -> users
  version INT DEFAULT 1
  created_at TIMESTAMPTZ
  updated_at TIMESTAMPTZ
  deleted_at TIMESTAMPTZ NULL
```

Indexes:

- `equipment(device_type_id)`
- `equipment(status_id)`
- `equipment(source_id)`
- `equipment(location_id)`
- `equipment(deleted_at)`
- `equipment(updated_at)`
- unique `device_name`, `ip_address`

Audit: ใช้ `audit_logs` เดิม โดย `entity_type = 'equipment'`, `entity_id = equipment.id::text`

### 4.2 ER Diagram

```mermaid
erDiagram
  EQUIPMENT_TYPES ||--o{ EQUIPMENT : type
  EQUIPMENT_STATUSES ||--o{ EQUIPMENT : status
  DATA_SOURCES ||--o{ EQUIPMENT : source
  LOCATIONS ||--o{ EQUIPMENT : location
  USERS ||--o{ EQUIPMENT : created_by
  USERS ||--o{ EQUIPMENT : updated_by
  EQUIPMENT ||--o{ AUDIT_LOGS : history

  EQUIPMENT {
    bigint id PK
    varchar device_name UK
    bigint device_type_id FK
    varchar ip_address UK
    bigint status_id FK
    bigint source_id FK
    bigint location_id FK
    text description
    varchar model
    varchar serial_number
    varchar firmware_version
    int vlan_id
    text port_info
    int version
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at
  }
```

## 5. API

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/api/equipment` | inventory.read |
| GET | `/api/equipment/statistics` | inventory.read |
| GET | `/api/equipment/types` | inventory.read |
| GET | `/api/equipment/statuses` | inventory.read |
| GET | `/api/equipment/sources` | inventory.read |
| GET | `/api/equipment/locations` | inventory.read |
| GET | `/api/equipment/:id` | inventory.read |
| POST | `/api/equipment` | inventory.write |
| PUT | `/api/equipment/:id` | inventory.write |
| DELETE | `/api/equipment/:id` | super_admin |
| GET | `/api/equipment/export` | inventory.read |
| POST | `/api/equipment/import` | inventory.write |

Validation:

- name required, max 150, unique (excluding soft-deleted? ใช้ unique global)
- IP ต้องเป็น IPv4/IPv6 (`node:net` isIP)
- type/status/source ต้องมีใน lookup
- version ต้องตรงกับการแก้ไขล่าสุด
- duplicate → 409

## 6. UI

- `/inventory`
- Summary cards 8 ใบ
- ตาราง + search/filter/sort/pagination
- ฟอร์มเพิ่ม/แก้ไข
- ดูรายละเอียด
- ลบพร้อม confirm
- Import CSV/XLSX และ Export CSV/XLSX/PDF
- Sidebar navigation
- ป้าย `Demo/Simulated` ตาม source

## 7. RBAC Mapping

| สเปก | role เดิม |
|---|---|
| Administrator | super_admin |
| Editor | network_admin, operator |
| Viewer | management |
| Auditor | security_admin (read) |

## 8. ข้อมูลตัวอย่าง

ผู้ใช้ส่งทะเบียนจริง **46 รายการ** (IP `10.98.11.10`–`10.98.11.55`) แทนชุด 19 รายการเดิม

ข้อมูลที่ให้มา:

- ชื่ออุปกรณ์
- ตำแหน่ง
- IP

ฟิลด์ที่ไม่ระบุใช้ `access_switch` / `pending` / `imported` และเก็บชื่อ/IP/ตำแหน่งตามต้นฉบับ

ไฟล์: `docs/equipment-inventory/05-supplied-46.csv`

## 9. Test Plan

- CRUD + duplicate name/IP
- IPv4/IPv6 validation
- Filter/sort/pagination
- Import validation errors
- Export row counts
- RBAC viewer/editor/admin
- Soft delete + audit
- 19 sample rows exact match

## 10. สถานะ

- Phase 1: วิเคราะห์คู่มือ/ช่องว่าง ✅
- Phase 2: Architecture/ERD ✅ (เอกสารนี้)
- Phase 3: Schema/API ✅
- Phase 4: UI ✅
- Phase 7: 46 rows seeded/verified ✅
- Production migration/deploy ✅
