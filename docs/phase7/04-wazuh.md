# C3 — Wazuh Field Mapping

| รายการ | สถานะ |
|---|---|
| Wazuh adapter (JWT + alerts) | **ผ่าน** — mock manager test |
| Field mapping | **ผ่าน** — level/title/agent/src/idempotent |
| Wazuh manager จริง | **รอ external** — ต้องมี URL/read-only user |

## 1. การเชื่อม

Integration fields:

| Field | ค่า |
|---|---|
| `type` | `wazuh` |
| `baseUrl` | `https://wazuh.example:55000/security/alerts` |
| `authMode` | `wazuh` |
| `username` | read-only user |
| `password` | เข้ารหัสด้วย `MASTER_KEY` |

API เรียก:
1. `POST /security/user/authenticate?raw=true` (Basic)
2. `GET baseUrl` (Bearer JWT)

## 2. Mapping

| Wazuh field | SecurityEvent |
|---|---|
| `data.affected_items[].id` | `externalId` = `<integrationId>:<id>` |
| `rule.level` ≥12 | `severity=critical` |
| `rule.level` 8–11 | `high` |
| `rule.level` 4–7 | `medium` |
| `rule.level` <4 | `low` |
| `rule.description` | `title` |
| `agent.name` | `deviceId` (match Device.name) + `description agent=` |
| `srcip` | `description src=` |
| `timestamp` | `description time=` |
| `type` | `source=wazuh` |

## 3. Test ที่ผ่าน

Mock Wazuh manager:
- Basic auth → token
- `data.affected_items` 1 รายการ
- `rule.level=12`, `agent.name` ตรง Device
- ผล: `created=1`, event severity `critical`, deviceId ตรง, description มี agent/src
- sync ซ้ำ: `updated=1`, ไม่สร้าง duplicate

ไฟล์ test: `apps/api/src/siem.test.ts`

## 4. สิ่งที่ต้องทำกับ Wazuh จริง

1. เปิด Wazuh API 55000 + read-only user
2. ตั้ง Integration ใน `/security` (หรือ API)
3. กด sync / รอ scheduler 15 นาที
4. ตรวจ `security_events` ว่ามี `externalId` ขึ้นต้นด้วย integration id
5. ปรับ `baseUrl` path ตาม Wazuh version (4.x ใช้ `/security/alerts`)

> C3 จะปิดสมบูรณ์เมื่อทดสอบกับ Wazuh manager จริงของมหาวิทยาลัย — adapter/mapping พร้อมและมี mock test แล้ว
