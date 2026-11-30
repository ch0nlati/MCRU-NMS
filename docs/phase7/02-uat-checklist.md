# Phase 7 — UAT / Go-live Checklist

| รายการ | ค่า |
|---|---|
| Version | Phase 7 (Prisma Migrate) |
| วันที่ | 28 พฤศจิกายน 2569 |
| สภาพแวดล้อม | local staging (`localhost`) + production image |

## 1. Migration / Deployment

- [x] baseline migration สร้างจาก schema
- [x] fresh DB `migrate deploy` สำเร็จ (48 tables)
- [x] `migrate diff` = no difference
- [x] dev/test baseline แล้ว
- [x] Docker API image มี migrations + รัน `migrate:deploy`
- [x] prod local fresh deploy ผ่าน
- [x] backup/restore prod 48 tables ตรงกัน
- [ ] production จริง: ตั้ง backup รายวัน + alert

## 2. ความปลอดภัย / TLS

- [x] local HTTPS ผ่าน (Caddy internal CA)
- [x] **C1 technical** — `Caddyfile.prod` valid, TLS 1.2/1.3 + HSTS
- [ ] **C1 external** — domain/DNS + certificate สาธารณะ
- [x] ไม่มี dev users ใน production DB
- [x] bootstrap admin + RBAC
- [ ] เปลี่ยน admin password และเก็บใน password manager
- [x] **C4 technical** — Syslog TLS TLSv1.3 + CA verify (local CA)
- [ ] **C4 external** — certificate จาก CA มหาวิทยาลัย

## 3. Integrations

- [x] **C3 technical** — Wazuh adapter + mapping + mock test
- [ ] **C3 external** — Wazuh manager จริง + field mapping ตามเวอร์ชัน
- [x] Syslog UDP
- [x] PDF ไทยบน production image
- [x] SIEM mock tests ผ่าน

## 4. Functional UAT (ผู้ว่าจ้าง)

- [ ] Login / MFA / RBAC
- [ ] Dashboard + Alert + Incident
- [ ] Device/Inventory + IPAM
- [ ] Change/CAB/Maintenance
- [ ] Reports (PDF/Excel) + lock/sign
- [ ] Legal hold/disclosure
- [ ] Topology 2A–2H (map, discovery, SNMP credential, snapshot/restore, fault impact)
- [ ] Network Diagram API (สร้าง/แก้ node-link, bulk, validation)
- [ ] Accounting/Performance KPI
- [ ] Audit chain verify

## 5. ลงนาม

| บทบาท | ชื่อ | วันที่ | ลายเซ็น |
|---|---|---|---|
| ผู้ดูแลระบบ | | | |
| ผู้ดูแลเครือข่าย | | | |
| Security Admin | | | |
| ผู้ว่าจ้าง/ผู้ตรวจรับ | | | |
