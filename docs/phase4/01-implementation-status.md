# MCRU-NMS — Implementation Status (Phase 4, P4a → P4b)

| รายการ | ค่า |
|---|---|
| รอบ | **Phase 4 (P4a–P4i) + Phase 5a–5h** |
| วันที่ | 28 พฤศจิกายน 2569 |
| ขอบเขต | ทุกส่วนก่อนหน้า + **Wazuh JWT auth, weekly/annual submit + hash lock** + UI 28 หน้า + tests + E2E |
| สถานะ | **รันได้จริงในเครื่องพัฒนา — รอตรวจรับ P4b** |
| หลักฐาน | `docs/phase4/screenshots/` (6 ภาพ) · ผลทดสอบในเอกสารนี้ |

---

## 1. สิ่งที่ส่งมอบ

### 1.1 โค้ดและโครงสร้าง

| ส่วน | รายละเอียด |
|---|---|
| `apps/api` | Elysia API: auth + MFA (TOTP), RBAC, audit chain, devices, incidents + workflow/RCA/MTTR, alerts + rules + parent suppression, dashboard, internal webhook, health |
| `apps/web` | Next.js: login (รวมขั้น MFA), dashboard, devices, incidents, incident detail + actions, rules, account/mfa |
| `packages/shared` | สูตร KPI + ค่าคงที่ + เวลาไทย |
| `packages/db` | Prisma schema (auth/inventory/alert/incident/RCA/audit), seed, SQL baseline |
| `deploy/docker-compose.dev.yml` | PostgreSQL 16 + Redis 7 |
| `tools/e2e/smoke.mjs` | E2E Chrome: login → dashboard → devices → incidents → detail → rules → MFA |

### 1.2 API ที่ใช้งานได้

**Auth/MFA**
- `POST /api/v1/auth/login` (รองรับ `mfaRequired`)
- `POST /api/v1/auth/mfa/verify` · `POST /auth/mfa/enroll` · `POST /auth/mfa/confirm`
- `POST /auth/logout` · `GET /auth/me`

**Inventory**
- `GET/POST /devices` · `GET/PATCH /devices/:id` · `POST /devices/:id/verify`

**Fault / Incident**
- `GET/POST /incidents` · `GET /incidents/:id` (steps + SLA + responseMinutes + RCA)
- `POST /incidents/:id/assess`
- `POST /incidents/:id/investigation/complete`
- `POST /incidents/:id/resolution/complete`
- `POST /incidents/:id/verification/complete`
- `POST /incidents/:id/close` (บังคับช่องภาคผนวก ก)
- `POST /incidents/:id/rca`
- `GET /kpi/mttr?month=YYYY-MM`

**Alert / Rules**
- `GET /alerts` · `POST /alerts/:id/ack`
- `GET/POST /rules` · `POST /rules/:id/approve` · `POST /rules/:id/reject`
- `POST /internal/alerts` (dedup + ระงับลูกเมื่อแม่แจ้งเตือน + token)

**ระบบ**
- `GET /dashboard/summary` · `GET /admin/audit` · `POST /admin/audit/verify` · `GET /internal/health`

**Discovery / Topology / Checklist (P4c)**
- `GET/POST /discovery/scopes` · `POST /discovery/scopes/:id/approve` · `POST /discovery/scopes/:id/scan` · `POST /discovery/candidates/:id/import`
- `GET /topology` (ต้นไม้ Core → Distribution → Access + จำนวนแจ้งเตือน/พอร์ต)
- `GET /checklist/today` · `POST /checklist/:runId/items/:no/confirm` · `POST /checklist/:runId/sign` · `GET /checklist/history`

**Collector / Performance / Realtime (P4d)**
- `GET /dashboard/live` — สถานะออนไลน์/ออฟไลน์/traffic/AP/availability จาก Metrics Provider
- `GET /performance/links` — Utilization 24 ชม., 95th 24 ชม./30 วัน, Throughput ต่อ Interface (simulated หรือ Prometheus)
- `GET /performance/aps` — AP/ผู้ใช้ (จำลองหรือ WLC)
- `GET /kpi/availability?month=` — Availability ตามสูตร 3.2.2
- `GET /events/stream` (SSE) · `GET /events/status` — Realtime แจ้งเตือน/อัปเดต

**Maintenance / Config / Change (P4e)**
- `GET/POST /maintenance-windows` · `DELETE /maintenance-windows/:id` — ระงับ Alert ในช่วงที่กำหนด
- `POST /configs` · `GET /configs` · `GET /configs/:id` · `GET /configs/diff?from=&to=` — Backup + SHA-256 + Diff
- `GET/POST /changes` · `GET /changes/:id` · `submit` · `approve` · `reject` · `backup` · `start` · `test` · `rollback`

**Git / CAB / IPAM (P4f)**
- `POST /internal/configs/:deviceId` — Oxidized hook (Bearer INTERNAL_TOKEN) → Git commit + ConfigBackup
- Change approve หลายระดับ: `required_approvals` (high = 2), `change_approvals` กันอนุมัติซ้ำ/อนุมัติเอง
- `GET/POST /ipam/subnets` · `GET /ipam/subnets/:id` · `POST /ipam/subnets/:id/addresses` · `PATCH/DELETE /ipam/addresses/:id`

**Encryption / Retention / Notifications / CSV (P4g)**
- Config content เข้ารหัส AES-256-GCM ก่อนเก็บ DB (`enc:`), ถอดเมื่ออ่าน/diff
- `POST /internal/config/retention` — ลบ Backup เก่าตามอายุ เก็บเวอร์ชันล่าสุดต่ออุปกรณ์
- `GET /notifications` · `POST /notifications/:id/read` · `POST /notifications/read-all`
- `GET /ipam/export` (CSV) · `POST /ipam/import` (CSV)

**Email / Remote Git / Scheduler (P4h)**
- `POST /internal/email/process` — ประมวลผล outbox (Bearer) · `GET/POST /admin/email-outbox` + `POST /admin/email/process`
- `GET /admin/scheduler` — สถานะ scheduler
- Config Git push ไป `CONFIG_GIT_REMOTE` และบันทึก `git_pushed`
- Scheduler ใน API process: email ทุก 30s, retention ทุก 1 ชม. (ตั้งค่าได้)

**SMTP / Retry / Lease / IPAM Scan (P4i)**
- `deliverMail` ส่ง SMTP จริง (nodemailer) + HTML template; ทดสอบกับ mock SMTP
- Git push retry (`CONFIG_GIT_RETRY`) + `pushPendingConfigs` รอบ scheduler + แจ้งเตือนเมื่อล้มเหลว
- `withLease` (ตาราง `scheduler_leases`) กัน scheduler ทำงานซ้ำหลาย instance
- `POST /ipam/scan` — ตรวจอุปกรณ์นอก Subnet/สร้าง IP ที่ขาด/หา IP ซ้ำ/ผูกผิด

**Phase 5a — Accounting / Security / Reports**
- `POST /internal/traffic/daily` (Bearer) · `GET /accounting/traffic|completeness|storage` · `GET /accounting/export`
- `GET/POST /security/events` · `PATCH /security/events/:id` · `POST /security/events/:id/advance` · `GET /security/posture|summary`
- `GET /reports/monthly?month=` · `POST /reports/monthly/generate` · `PATCH /reports/monthly/:month` · `POST /reports/monthly/:month/submit` · `GET /reports/monthly/:month/export.csv` · `GET /reports` · `export.xlsx` · `export.pdf`

**Phase 5b — Legal / SIEM / PDF**
- `GET/POST /legal/holds` · `POST /legal/holds/:id/approve|release`
- `GET/POST /legal/disclosures` · `approve|reject|deliver` · `GET /legal/disclosures/:id/export`
- `POST /internal/traffic/retention` — ลบข้อมูลเก่าโดยไม่แตะช่วง Legal Hold
- `GET/POST /integrations` · `POST /integrations/:id/sync` (SIEM/Wazuh read-only)

**Phase 5c — Admin / Disclosure หลายประเภท / PDF ราชการ**
- `GET/POST /users` · `PATCH /users/:id` · `reset-mfa` · `reset-password` · `GET /roles`
- Disclosure export รองรับ `traffic/incidents/security/audit` (CSV เมื่อ traffic เดียว, JSON เมื่อหลายประเภท) + hash
- Report `official` (เลขที่หนังสือ/ผู้ลงนาม/ตำแหน่ง) และ PDF แสดงช่องลงนาม

**Phase 5d — Vulnerability / Firewall / SIEM scheduler**
- `GET/POST /security/vulnerabilities` · `PATCH /security/vulnerabilities/:id`
- `GET/POST /security/firewall-reviews` · `PATCH` · `POST /:id/submit` (ล็อกหลังส่ง)
- Scheduler ซิงก์ Integration ที่เปิดทุก 15 นาที (`SIEM_SYNC_INTERVAL_MS`) พร้อม lease และสถานะ

**Phase 5e — Syslog auth failures / Firewall hit count**
- `POST /internal/security/auth-failures` (Bearer) — นับตาม IP/window, เกินเกณฑ์สร้าง SecurityEvent + dedupe
- `POST /security/firewall-reviews/:id/rules` — นำเข้า Hit Count, คำนวณกฎไม่ได้ใช้, ล็อกหลัง submit
- Security summary เพิ่ม `authFailures24h`

**Phase 5f — Syslog UDP listener / Weekly report**
- UDP listener (`SYSLOG_UDP_PORT`, ไม่ตั้ง = ปิด) แปลง sshd/PAM/generic → `ingestAuthFailures` ทุก 2 วินาที
- `/internal/health` แสดง `syslog{received,parsed,pending}`; ยังคงรับผ่าน `POST /internal/security/auth-failures`
- `GET /reports/weekly?week=YYYY-Www` สรุป 7 วัน + KPI 4 ตัว (ไม่เก็บ/lock); UI `/reports/weekly`

**Phase 5g — Syslog TCP/TLS / Annual report**
- TCP (`SYSLOG_TCP_PORT`) และ TLS (`SYSLOG_TLS_PORT` + `SYSLOG_TLS_CERT/KEY`) ใช้ parser/ingest ชุดเดียวกับ UDP
- Parser เพิ่ม `Invalid user`, `keyboard-interactive`, sudo/PAM
- `GET /reports/annual?year=YYYY` สรุป 12 เดือน + KPI 3 ตัว; UI `/reports/annual`

**Phase 5h — Wazuh auth / report lock**
- Integration `authMode=bearer|basic|wazuh`; Wazuh ขอ JWT จาก `/security/user/authenticate` ด้วย Basic → Bearer; password เข้ารหัส
- `POST /reports/weekly/:week/submit` · `POST /reports/annual/:year/submit` — hash + lock (`period_reports`)
- GET weekly/annual แสดง `status/hash/submittedAt`

### 1.3 หน้าจอ

1. `/login` — เข้าสู่ระบบ + ขั้นกรอกรหัส MFA
2. `/` — Dashboard
3. `/devices` — ทะเบียนอุปกรณ์
4. `/incidents` — ทะเบียนเหตุ
5. `/incidents/[id]` — แบบ ก + ขั้นตอน + SLA + **ปุ่มดำเนินการตามขั้น** + RCA
6. `/rules` — เกณฑ์แจ้งเตือน + อนุมัติ (SoD)
7. `/account/mfa` — ลงทะเบียน/เปิด MFA
8. `/discovery` — ขออนุมัติช่วง IP, สแกน, นำเข้าอุปกรณ์
9. `/topology` — ผัง 3 ระดับจาก Parent/Child
10. `/checklist` — ตรวจประจำวัน 9 ข้อ + ลงนาม
11. `/performance` — Utilization/95th/Availability + sparkline
12. `/changes` — ทะเบียน Change + ฟอร์มขอเปลี่ยนแปลง
13. `/changes/[id]` — รายละเอียด + อนุมัติ/เริ่ม/ทดสอบ/Rollback + Backup/Diff
14. `/maintenance` — Maintenance Window (สร้าง/ลบ/สถานะกำลังใช้งาน)
15. `/ipam` — Subnet/VLAN + ทะเบียน IP + ผูกอุปกรณ์ + import/export CSV
16. `/notifications` — การแจ้งเตือนในระบบ (CAB/ผลอนุมัติ)
17. `/admin/email` — Email outbox + สถานะ Scheduler (admin)
18. `/accounting` — บัญชีจราจร/ความครบถ้วน/พื้นที่ + export
19. `/security` — ทะเบียนเหตุการณ์ 7 ขั้น + posture อุปกรณ์
20. `/reports` — รายงานเดือน 8 หัวข้อ/7 KPI + submit/print/PDF/Excel/CSV
21. `/legal` — Legal Hold/Disclosure (admin/security)
22. `/admin/integrations` — SIEM/Wazuh connector (admin)
23. `/admin/users` — จัดการผู้ใช้/บทบาท/รีเซ็ต MFA-รหัสผ่าน (admin)
24. `/admin/audit` — Audit viewer + ตรวจ hash chain
25. `/security/assets` — ทะเบียนช่องโหว่ + Firewall review
26. `/reports/weekly` — สรุปรายสัปดาห์ (RPT-05)
27. `/reports/annual` — สรุปรายปี 12 เดือน (RPT-04)
28. หน้า Error/404 ของ Next

---

## 2. ผลทดสอบ

| ชุด | ผล | หลักฐาน |
|---|---|---|
| Unit — สูตร KPI (shared) | **10/10 ผ่าน** | `bun test packages/shared` |
| Unit — CIDR Allow-list | **5/5 ผ่าน** | `apps/api/src/cidr.test.ts` |
| Unit — Metrics provider | **5/5 ผ่าน** | `apps/api/src/metrics.test.ts` |
| Unit — Prometheus adapter (mock) | **3/3 ผ่าน** | `apps/api/src/prometheus.test.ts` |
| Integration — API + PostgreSQL | **75/75 ผ่าน** | `bun test apps/api` |
| รวมทั้งหมด | **85/85 ผ่าน** | 7 ไฟล์ทดสอบ |
| Typecheck | **4/4 workspace ผ่าน** | `bun run typecheck` |
| Production build (web) | ผ่าน (8 routes) | `next build` |
| E2E (Chrome) | ผ่าน 6 หน้า | `tools/e2e/smoke.mjs` + `screenshots/` |
| Responsive (390–1024, 5 หน้า) | ผ่าน — ไม่มี horizontal overflow | `bun run e2e:responsive` |
| PoC 95th (PostgreSQL) | ผ่าน | `tools/poc/p95.sql` |

**กรณีทดสอบที่เพิ่มใน P4b**

- MFA: enroll → confirm → login ต้องยืนยัน → session ใช้งานได้; รหัสผิด → 401 และยังไม่ปลดล็อก
- Incident: assess → investigation → resolution → verification → close → RCA → MTTR
- SLA: 7 ขั้นมี target/actual/overdue; responseMinutes คำนวณได้
- Rules: ผู้เสนออนุมัติเอง → 403; admin อนุมัติ → approved
- Alert: ระงับลูกเมื่ออุปกรณ์แม่มีการแจ้งเตือน (`suppressed`)
- Audit: chain ตรวจผ่านหลังรันทั้งชุด (แก้ FK ที่ทำให้ hash เปลี่ยน)
- Responsive: หน้า Devices/Incidents เปลี่ยนเป็นการ์ดที่จอ < 768 px และ header wrap — ตรวจ 390/480/640/768/856/1024 ทุกหน้าไม่ล้นแนวนอน (`screenshots/08-devices-mobile.png`, `09-incidents-mobile.png`)
- Discovery: อนุมัติช่วง IP (SoD) → สแกน TCP localhost → นำเข้าเป็นอุปกรณ์สถานะ "ค้นพบ"
- Checklist: ลงนามก่อนยืนยันครบ → 422; ยืนยัน 9 ข้อ → ลงนามได้; ลงนามซ้ำ → 409
- Topology: คืนต้นไม้ Core → Distribution → Access พร้อมจำนวนแจ้งเตือน
- Performance: 3 links, 95th 24 ชม./30 วัน, Availability ≥ 99.5%, interface down ไม่แสดงค่าจราจร
- Realtime: SSE ส่ง `hello` และ Dashboard ได้ toast "มีการแจ้งเตือนใหม่" หลังยิง Alert (ทดสอบผ่าน E2E)
- Maintenance: ช่วงที่ครอบเวลาปัจจุบันระงับ Alert และบันทึกเหตุผล; Prometheus adapter ทดสอบด้วย mock (query/query_range/95th/availability)
- Config: อัปโหลดได้ SHA-256 ถูกต้อง + diff เพิ่ม/ลบ; Change: draft → submit → อนุมัติ (SoD) → แนบ backup → start → test pass → completed
- Git: อัปโหลด/แคปเจอร์ได้ commit hash (40 hex) และเก็บใน `git_commit`
- CAB: Change risk high ต้องอนุมัติ 2 คน; อนุมัติซ้ำคนเดิม → 409; ยังไม่ครบ → ยัง pending
- IPAM: IP นอกช่วง → 400, IP ซ้ำ → 409, ผูกอุปกรณ์ได้
- Encryption: DB เก็บ `enc:` ไม่ใช่ plaintext; GET/diff ถอดรหัสได้
- Retention: ลบเวอร์ชันเก่าตามอายุและเก็บล่าสุดตาม `keepLatest`
- Notifications: ส่งเฉพาะผู้อนุมัติ (admin) ไม่ส่ง operator; อ่านแล้วลด unread
- IPAM CSV: import สร้าง subnet/address และ export กลับได้
- Remote Git: push commit ไป bare repo ได้ และ `rev-parse main` ตรงกับ commit
- Email: Change submit สร้าง outbox ถึง admin@mcru.local; process แล้วเป็น `sent`
- Scheduler: รายงาน started=false ใน test, started=true ใน dev และประมวลผล outbox/retention ตามรอบ
- SMTP: mock SMTP server ได้รับอีเมล HTML จริง; template escape `<script>`
- Lease: งานที่สองถูกบล็อกระหว่างถือ lease และรันได้เมื่อ lease หมดอายุ
- Git: push ล้มเหลว (retry 2 ครั้ง) ไม่ throw; `pushPendingConfigs` push สำเร็จภายหลังและอัปเดต `git_pushed`
- IPAM scan: พบอุปกรณ์นอก Subnet และสร้าง IP ที่ขาดพร้อมผูกอุปกรณ์
- Accounting: นำเข้าข้อมูลรายวัน, completeness 90 วัน, storage/forecast, BigInt เป็น string
- Security: สร้างเหตุการณ์ + ธงกฎหมาย/PDPA + เลื่อนขั้น + posture (SNMPv2c/default community)
- Reports: 7 KPI, บังคับข้อเสนอก่อน submit, hash + ล็อก, export CSV
- Legal: Hold ต้องอนุมัติโดยคนอื่น, จำกัด 183 วัน/ครั้งและ 730 วันต่อคดี; Disclosure approve → deliver พร้อม SHA-256
- Retention: แถวที่ติด Hold ไม่ถูกลบ; ปล่อย Hold แล้วจึงลบ
- SIEM: sync จาก mock API สร้าง 1 เหตุการณ์ และ sync ซ้ำอัปเดตแทนการเพิ่ม
- Export: XLSX ขึ้นต้น PK, PDF ขึ้นต้น %PDF
- Admin users: สร้างผู้ใช้/ปิดใช้งาน/รีเซ็ต MFA (ล้าง session) และกันปิดบัญชีตัวเอง (400)
- Audit viewer: ตรวจ chain ผ่าน UI + แสดง seq/action/hash
- Disclosure multi-type ส่งมอบเป็น JSON (traffic/incidents/security/audit) พร้อม hash
- Vulnerability: สร้าง/ปิดพร้อม resolvedAt + Audit; Firewall review submit แล้วแก้ไม่ได้ (409)
- SIEM scheduler: `syncEnabledIntegrations` ซิงก์เฉพาะที่เปิดและ dedupe
- Auth failures: 3 ครั้งไม่สร้าง, 6 ครั้งสร้าง 1 เหตุการณ์, รอบถัดไป dedupe; summary นับ 24 ชม.
- Hit Count: กฎ 3 ข้อ (hits 0,0,42) → unused 2; submit แล้ว import ซ้ำได้ 409
- Syslog UDP: ส่ง 6 บรรทัด sshd → health received/parsed 6 → เกิด SecurityEvent 1 รายการ
- Weekly: ช่วง 7 วัน, KPI 4 ตัว, week ผิดรูปได้ 400
- TCP: ส่ง 6 บรรทัดทาง TCP → parsed 6 → เกิด SecurityEvent 1; health แสดง udp/tcp/tls
- Annual: 12 เดือน, KPI 3, year ผิดรูปได้ 400
- Wazuh auth: Basic → token → Bearer สำเร็จ; password ถูกเข้ารหัส/มาสก์
- Weekly lock: submit ได้ hash 64, GET เห็น submitted, submit ซ้ำ 409

---

## 3. สถานะข้อกำหนด (เฉพาะที่เริ่มทำ)

| FR | สถานะ | หมายเหตุ |
|---|---|---|
| ADM-01 RBAC | **partial→good** | API guard + หน้าจัดการผู้ใช้/บทบาท + reset MFA/รหัสผ่าน |
| ADM-02 Audit | **partial→good** | hash chain + verify + Audit viewer UI; การเขียนยังแยก transaction |
| ADM-05 MFA | **partial** | TOTP enroll/confirm/verify + เข้ารหัส secret; ยังไม่มี recovery code/reset UI |
| ADM-07 Session | **partial** | cookie + pendingMfa + expiry |
| ADM-09 Health | **partial** | `/internal/health` + DB |
| ADM-10 Provenance | **partial** | origin + badge + banner |
| INV-01/02/05/08 | **partial** | CRUD + filter + seed; UI ยังเพิ่มไม่ได้ |
| INV-04 Interface | **partial** | อ่านจาก DB |
| INV-06 Parent/Child | **partial** | โมเดล + ใช้ในการระงับแจ้งเตือน/Topology |
| INV-03 Discovery | **partial→good** | Allow-list + อนุมัติ SoD + TCP probe + นำเข้า; ยังไม่ตรวจ SNMP/LLDP |
| TOP-01/03 | **partial** | ผัง 3 ชั้นจาก Parent/Child + จำนวนแจ้งเตือน; ยังไม่มี Utilization overlay/LLDP/export |
| CHK-01/02 | **partial** | 9 ข้อ + เติมผลจากข้อมูลจริง (ข้อ 2/4) + ยืนยัน + ลงนาม; ยังไม่ครบทุกแหล่งข้อมูล |
| PM-01/02/06 | **partial** | มี Metrics Provider + interface metrics; ยังไม่อ่าน SNMP จริง |
| PM-03/04/05 | **partial** | มี Utilization/95th/Availability จากผู้ให้ข้อมูล; Prometheus adapter ยังไม่ map label |
| PM-07 AP | **partial** | simulated AP/clients; รอ WLC จริง |
| DSH-02 live | **partial** | Dashboard ใช้ข้อมูล live (online/offline/traffic/AP/availability) |
| DSH-05 realtime | **partial** | ใช้ SSE (ADR-026) — ไม่ใช่ WebSocket |
| ALR-04 maintenance | **partial→good** | Maintenance Window ระงับ Alert พร้อมเหตุผล + Audit |
| CM-01 Change request | **partial** | ฟอร์ม/API ครบฟิลด์บังคับ + เลข CHG |
| CM-02 Approval | **partial→good** | SoD + อนุมัติหลายระดับ (high = 2) + กันอนุมัติซ้ำ; ยังไม่มี CAB meeting/แจ้งเตือน |
| CM-03 Backup gate | **partial** | บังคับแนบ Config Backup ก่อน start + SHA-256 + Git commit |
| CM-04 Test/close | **partial** | test pass/fail + registryUpdated + rollback |
| CM-05 Config diff | **partial→good** | line diff + Git store + **encryption at-rest/retention**; Git ยัง plaintext |
| INV-07 IPAM/VLAN | **partial→good** | Subnet/VLAN + IP registry + CSV + **conflict scan** |
| CAB notification | **partial→good** | in-app + **อีเมล SMTP จริง/HTML** (ทดสอบ mock); ยังไม่มี template ต่อหน่วยงาน |
| Remote Git | **partial→good** | push + retry + `git_pushed` + retry รอบ scheduler; auth พึ่ง environment |
| Scheduler | **partial→good** | email/retention/push + lease กันซ้ำหลาย instance (ทดสอบ DB เดียว) |
| AM-03/04 | **partial** | TrafficDaily + completeness 90 วัน + storage forecast |
| AM-09/10 | **partial** | Audit การ export/ingest + Metadata only (ไม่เก็บเนื้อหา) |
| SM-03/04/05 | **partial** | ทะเบียน 7 ขั้น + กำหนดรายงาน/ทบทวน + ธงกฎหมาย/PDPA |
| SM-09 | **partial** | ตรวจ SNMPv2c/community เริ่มต้น/Mgmt exposure จากทะเบียน |
| RPT-01/02 | **partial** | รายงาน 8 หัวข้อ + 7 KPI + ข้อเสนอ + กำหนดส่ง |
| RPT-07/10 | **partial→good** | CSV/print/PDF/Excel + เลขหนังสือ/ช่องลงนาม + ล็อก hash; ตราครุฑ/ลายเซ็นดิจิทัลยังไม่ทำ |
| RPT-06 | **partial** | PDF มีช่องลงนาม; แบบ ภ.ก/ข ยังไม่ตรง فرمราชการ |
| RPT-05 | **partial→good** | สรุปสัปดาห์ 7 วัน/KPI 4 + **submit hash lock** |
| AM-05 Legal Hold | **partial→good** | Hold ≤183 วัน/ครั้ง, รวม ≤730/คดี, retention เคารพ Hold |
| AM-06 Disclosure | **partial→good** | ขอ→อนุมัติ→ส่งมอบ+HASH+ผู้รับ + หลาย dataTypes (JSON); ยังไม่มีลายเซ็นดิจิทัล |
| SM-01/02 SIEM | **partial→good** | Connector read-only + scheduler + **Wazuh JWT (Basic→Bearer)** + password เข้ารหัส; mapping ต้องปรับตามเวอร์ชัน |
| SM-07/08 Firewall/Vuln | **partial→good** | ทะเบียนช่องโหว่ + รีวิว Firewall + นำเข้า Hit Count (คำนวณกฎไม่ได้ใช้) |
| SM-10 Auth failures | **partial→good** | UDP/TCP/TLS listener (sshd/PAM/sudo) + internal API + dedupe; TLS ต้องมี cert |
| RPT-04 | **partial→good** | สรุปรายปี 12 เดือน/KPI 3 + **submit hash lock** |
| FM-06 Incident form | **partial** | ฟิลด์ + close validation + UI actions |
| FM-07 Intake | **partial** | manual + webhook alert; ยังไม่ auto-open incident |
| FM-08 Workflow | **partial→good** | ครบ 1–6 ผ่าน API/UI; ขั้น 7 เป็นบันทึก RCA |
| FM-09 Severity | **complete** | 4 ระดับ |
| FM-10 SLA times | **complete** | target/actual/overdue ต่อขั้น |
| FM-11 Critical response | **partial** | computed elapsed; ยังไม่คำนวณเวลาราชการ/วันหยุดจริง |
| FM-12 RCA | **partial** | บันทึก + dueAt 7 วัน; ยังไม่มี approve/ติดตาม |
| FM-15 NMS-detected | **complete** | field + แสดงผล |
| FM-16 MTTR | **complete** | endpoint + by severity |
| FM-17 Alert↔Incident | **partial** | โมเดลเชื่อม; ยังไม่ auto-link |
| ALR-01 Rules | **partial** | API สร้าง/อนุมัติ + หน้า list/approve; ยังไม่มีฟอร์มสร้าง |
| ALR-02 Rule SoD | **complete** | ปฏิเสธการอนุมัติตัวเอง + Audit |
| ALR-04 Dedup/Suppression | **partial** | fingerprint + parent suppression; maintenance window ยังไม่มี |
| ALR-05 Ack | **complete** | + Audit |
| DSH-01/02/04 | **partial** | Dashboard ใช้งานได้ |
| DSH-05 Realtime | **not started** | P4c (WebSocket) |
| TOP/PM/CHK/CM/AM/SM/RPT | **not started** | P4c–P5 |

---

## 4. สิ่งที่ยังไม่ทำ (Phase 5i / Phase 6)

1. **Legal**: ลายเซ็นดิจิทัล, ตราครุฑ, Hold ครบทุก dataTypes
2. **Wazuh mapping ต่อ deployment** (field/level ตามเวอร์ชัน) และ sync failure alert
3. หน้าจอตั้งค่าระบบ/ปฏิทินงาน/On-call
4. **blackbox/WLC จริง** — Latency/Packet Loss/จำนวนผู้ใช้ Wi-Fi
5. Syslog TLS cert/CA ใน deployment
6. KPI แนวโน้มย้อนหลัง/แดชบอร์ดผู้บริหาร
7. **Phase 6**: integration/load/security test, deployment (Caddy/Compose), backup/restore

---

## 5. หนี้ทางเทคนิค / ส่วนเบี่ยงเบน

| # | เรื่อง | ผลกระทบ | แผน |
|---|---|---|---|
| 1 | Audit เขียนแยกจาก transaction ธุรกิจ | ธุรกิจสำเร็จแต audit ล้มเหลวได้ | outbox/transaction ใน P4c |
| 2 | เลข Incident เดิมใช้ count+1 | ชนเมื่อมีเลขว่าง/seed | **แก้แล้ว P4f**: ใช้เลขสูงสุดต่อปี + 1 |
| 3 | Rate limit ใน memory | หลาย instance ไม่แชร์ | ย้ายไป Redis |
| 4 | dev ใช้ `prisma db push` | ไม่มี migration history | SQL baseline + เปลี่ยนเป็น migrate ก่อน production |
| 5 | MFA ไม่มี recovery code | ผู้ใช้ทำมือถือหายต้องให้แอดมินรีเซ็ต (ยังไม่มี UI) | P4c |
| 6 | SLA ยังไม่คำนวณเวลาราชการ | ตัวเลข 15 นาทีอาจไม่ตรงนิยาม | ใช้ปฏิทิน + เวลาทำการใน P4c |
| 7 | Dashboard online = null | ยังไม่เห็นสถานะจริง | P4c เมื่อต่อ Collector |
| 8 | Next เตือน multiple lockfiles | tracing root | ตั้ง `outputFileTracingRoot` ก่อน deploy |
| 9 | Metrics simulated ใน dev | อาจถูกใช้ผิดใน Production | config บังคับ `none` เมื่อ production ไม่มี `PROMETHEUS_URL` + UI ระบุ provider |
| 10 | คำนวณ 95th 30 วันใหม่ทุก request | Performance ตอบช้า (~1.4s) | cache ผลรายชั่วโมง/เก็บ `kpi_summary` ใน P4e |
| 11 | SSE ผ่าน reverse proxy | proxy อาจ buffer | ตั้ง `X-Accel-Buffering: no` + ทดสอบกับ Caddy ใน P7 |
| 12 | Git repo เก็บ plaintext | รั่วถ้าเครื่องถูกเข้าถึง | remote Git + encryption/backup ใน P4h |
| 13 | เลข Change เดิมใช้ count+1 | ชนเมื่อมีเลขว่าง | **แก้แล้ว P4f**: ใช้เลขสูงสุดต่อปี + 1 |
| 14 | Diff จำกัด 600 บรรทัด | ไฟล์ใหญ่ดู diff ไม่ได้ | ใช้ diff library/worker ใน P4f |
| 15 | Git repo local ไม่มี backup/retention/encryption | ประวัติหายได้ถ้าเครื่องเสีย | remote Git + backup + encryption ใน P4g |
| 16 | CAB ไม่มีการแจ้งเตือน | ผู้อนุมัติอาจไม่ทราบ | email/SSE + ปฏิทินใน P4g |
| 17 | IPAM ยังไม่มี import/export | เพิ่มข้อมูล manual | **แก้แล้ว P4g** CSV import/export |
| 18 | แจ้งเตือน CAB เป็น in-app เท่านั้น | ผู้อนุมัติอาจพลาด | **แก้แล้ว P4i**: SMTP จริง/HTML (ทดสอบ mock) |
| 19 | Retention ต้องเรียก endpoint เอง | ไม่ได้ลบอัตโนมัติ | **แก้แล้ว P4h**: scheduler ใน API |
| 20 | Scheduler อยู่ใน API process | หลาย instance อาจทำงานซ้ำ | **แก้แล้ว P4i**: `scheduler_leases` lease |
| 21 | Remote push ล้มเหลวไม่แจ้งเตือน | อาจไม่รู้ว่า remote ไม่มีข้อมูล | **แก้แล้ว P4i**: retry + แจ้งเตือน admin |
| 22 | SMTP จริงยังไม่ทดสอบกับ relay หน่วยงาน | SPF/DKIM/bounce อาจมีปัญหา | ทดสอบก่อน production (Phase 6) |
| 23 | Git auth พึ่ง SSH agent/token ใน environment | ตั้งค่าผิดพลาดได้ | เพิ่ม helper/secret store ใน Phase 6 |
| 24 | PDF ต้องมี Chrome ในเครื่อง API | เครื่องไม่มี Chrome จะ export ไม่ได้ | ใช้ Gotenberg/Chrome container ใน Phase 6 |
| 25 | SIEM mapping เป็น generic | Wazuh บางเวอร์ชันคนละ schema | ปรับ adapter ต่อ deployment (TBD-INT) |
| 26 | Disclosure export เฉพาะ traffic | ยังไม่รวม audit/security/incident | ขยาย dataTypes ใน Phase 5c |

> **แก้ไขสำคัญใน P4b:** ลบ FK `audit_logs.actor_id → users.id` (SetNull) เพราะเมื่อลบผู้ใช้จะทำให้ actorId เปลี่ยนและ hash chain แตก — Audit ต้อง immutable จึงเก็บ actorId เป็นค่าระบุตัวตนโดยไม่ผูก FK

---

## 6. ความปลอดภัย (สถานะปัจจุบัน)

- รหัสผ่าน **Argon2id** · Session httpOnly + CSRF double-submit
- **MFA TOTP** (RFC 6238) + secret เข้ารหัส AES-256-GCM ด้วย `MASTER_KEY`
- RBAC ตรวจที่ API · **SoD** สำหรับอนุมัติเกณฑ์
- Audit hash chain + verify + ป้องกันการแก้ด้วยการไม่ผูก FK ที่เปลี่ยนค่าได้
- **ยังไม่มี:** recovery code, บังคับ MFA สำหรับทุกแอดมิน (เป็นนโยบายการตั้งค่า), secret store ภายนอก, MFA reset UI

---

## 7. Definition of Done (Phase 5h)

- [x] Integration authMode bearer/basic/wazuh + Wazuh JWT (Basic→Bearer) + password เข้ารหัส/มาสก์
- [x] Weekly/Annual submit + SHA-256 + lock (409) + แสดงสถานะใน UI
- [x] typecheck/test ผ่าน (85) · E2E ผ่าน · responsive 19 หน้า
- [x] เอกสารสถานะ + ADR-042
- [ ] Legal digital signature, Wazuh mapping per deployment, On-call — Phase 5i/6

---

## 8. วิธีตรวจรับ Phase 5h

1. `/admin/integrations` → เลือก **Wazuh JWT** ใส่ username/password/baseUrl → บันทึก → ซิงก์ (ต้องได้ token แล้วดึง alerts)
2. `/reports/weekly` → **ส่งรายงาน (ล็อก)** → ได้ hash และกดซ้ำไม่ได้
3. `/reports/annual` → ส่งรายงาน → ตรวจ hash/สถานะ
4. รัน `bun test packages apps/api` (85), `bun run e2e`, `bun run e2e:responsive`
