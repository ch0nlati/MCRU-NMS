# MCRU-NMS — Decisions (Phase 4d)

> บันทึกการตัดสินใจที่เกิดขึ้นระหว่างพัฒนา P4d (Collector/Performance/Realtime)
> รูปแบบเดียวกับ ADR ใน Phase 2

---

## ADR-026 — Realtime ใช้ SSE แทน WebSocket ใน P4d

**Context:** ต้องการแจ้งเตือน/อัปเดตแบบทันทีบน Dashboard โดยผู้ใช้ล็อกอินด้วย cookie; ข้อมูลไหลทางเดียว (server → browser)
**Decision:** ใช้ Server-Sent Events (SSE) ที่ `GET /api/v1/events/stream` (auth ด้วย session cookie ตามปกติ) และให้ browser ใช้ `EventSource`
**Alternatives:**
- WebSocket: ต้องออกแบบ auth ผ่าน query token/ครั้งแรก และจัดการ heartbeat/reconnect เอง — ซับซ้อนกว่าโดยยังไม่มีความจำเป็น two-way
- Polling ทุก 5–10 วินาที: ภาระ DB/API สูงกว่าและหน่วง
**Consequences:**
- (+) ใช้ cookie auth เดิม, โค้ดน้อย, ผ่าน reverse proxy ได้ (ตั้ง `X-Accel-Buffering: no`)
- (+) หนึ่งการเชื่อมต่อรับได้หลายชนิดเหตุการณ์
- (−) เป็น one-way; หากอนาคตต้องการสั่งงานจาก client แบบ realtime (เช่น chat/terminal) ต้องเพิ่ม WebSocket
- (−) ต้องมี keep-alive (25s) และตรวจ reconnect ฝั่ง client
**Status:** ใช้งานใน P4d · ทบทวนใน Phase 5 หากต้องการ two-way

---

## ADR-027 — Metrics Provider abstraction (prometheus / simulated / none)

**Context:** ยังไม่มี Prometheus/อุปกรณ์จริงในสภาพแวดล้อมพัฒนา แต่ต้องพัฒนา Dashboard/Performance และทดสอบได้
**Decision:** สร้างชั้น `metrics.ts` ที่เลือกผู้ให้ข้อมูลจาก `METRICS_PROVIDER`:
- `prometheus` — อ่าน `PROMETHEUS_URL` (adapter พื้นฐาน)
- `simulated` — ข้อมูลจำลอง deterministic สำหรับ dev/test (ห้าม Production)
- `none` — ไม่มีข้อมูล (แสดง "รอเชื่อม")
**Alternatives:** hardcode ข้อมูลจำลองใน UI (เสี่ยงหลุด Production), รอ Prometheus จริงก่อนพัฒนา (ช้า)
**Consequences:**
- (+) พัฒนา/ทดสอบ UI ได้โดยไม่ต้องมีอุปกรณ์; เปลี่ยนแหล่งข้อมูลได้ด้วย env
- (+) UI ติดป้าย "ข้อมูลจำลอง" และ API ระบุ `provider`
- (−) ต้องมีวินัยไม่ให้ `simulated` ถูกใช้ใน Production (guard ใน config + เอกสาร)
**Status:** ใช้งานใน P4d

---

## ADR-028 — Prometheus Utilization adapter (ทำใน P4e)

**Context:** P4d รองรับเฉพาะ `up` และการตรวจสุขภาพ ยังไม่มี Utilization/95th จาก Prometheus
**Decision (P4e):** เพิ่ม adapter ใน `metrics.ts` โดยใช้ PromQL:
- Utilization: `(rate(ifHCInOctets{instance=~"<ip>(:.*)?",ifName="<if>"}[5m]) + rate(ifHCOutOctets{...}[5m])) * 8 / (speedMbps*1e6) * 100`
- 95th 30 วัน: `quantile_over_time(0.95, (rate(...)+rate(...))[30d:5m]) * ...`
- Availability: `avg(avg_over_time(up[30d])) * 100`
- อ่านผ่าน `/api/v1/query_range` และ `/api/v1/query`; คืน `null` เมื่อไม่ได้/ไม่มีข้อมูล (ไม่เดาค่า)
**Alternatives:** เดา label แบบ hardcode (เสี่ยงผิด), poll SNMP เอง (ซ้ำซ้อน)
**Consequences:**
- (+) ใช้ Prometheus/snmp_exporter มาตรฐาน; ทดสอบด้วย mock Prometheus ได้
- (−) ต้องตั้งชื่อ `ifName` ให้ตรงกับอุปกรณ์; regex `instance` รองรับพอร์ต `:161`
- (−) Availability เป็นค่าเฉลี่ยทุก target (ยังไม่มี mapping ต่อลิงก์ WAN)
**Status:** ใช้งานใน P4e (ทดสอบกับ mock Prometheus)

---

## ADR-030 — Maintenance Window + Config Backup/Change workflow

**Context:** ต้องมีกระบวนการเปลี่ยนที่ปลอดภัย (backup ก่อนเริ่ม, ผู้อนุมัติ ≠ ผู้ขอ) และระงับแจ้งเตือนระหว่างทำงานตามแผน โดยยังไม่มี Oxidized
**Decision:**
- `MaintenanceWindow` (global/device) ใช้ระงับ Alert ที่ ingest และบันทึก Audit
- `ConfigBackup` รับข้อความคอนฟิก (สูงสุด 200KB) + SHA-256 + diff แบบ line-based (จำกัด 600 บรรทัด) — เตรียมแทนที่ด้วย Oxidized
- `Change` เป็น workflow draft → pending_approval → approved → in_progress → completed/rolled_back; บังคับแนบ backup ก่อน start; SoD ที่ approve; บันทึกผลทดสอบ/ทะเบียน
**Alternatives:** รอ Oxidized/Git ก่อน (ช้า), ให้ Change ไม่อิง backup (เสี่ยงย้อนกลับไม่ได้)
**Consequences:**
- (+) ใช้งานได้จริงด้วยการอัปโหลด manual และพร้อมเชื่อม Oxidized
- (−) ยังไม่มีจัดเก็บไฟล์ถาวร/เข้ารหัส at-rest; diff จำกัดขนาด
**Status:** ใช้งานใน P4e

---

## ADR-029 — Interface ที่ down ไม่แสดงค่าจราจร

**Context:** ข้อมูลจำลองอาจมีค่าจราจรของพอร์ตที่ OperStatus = down ซึ่งขัดกับความจริง
**Decision:** API คืน `currentUtilPct/p95/series = null` พร้อม `note: "Interface down"` และ UI แสดงป้าย Down
**Consequences:** (+) ลดความเข้าใจผิด; (−) ต้องตรวจ `operStatus` ทุกครั้งที่แสดงผล
**Status:** ใช้งานใน P4d

---

## ADR-031 — Git-backed Config Store + CAB + IPAM (P4f)

**Context:** ยังไม่มี Oxidized/Git ในสภาพแวดล้อมพัฒนา; ต้องมีหลักฐานการเปลี่ยนแปลงและทะเบียน IP/VLAN
**Decision:**
- `configStore.ts` ใช้ Git CLI สร้าง repo `var/config-repo` และ commit ทุกครั้งที่ capture (manual หรือ webhook `/internal/configs/:deviceId`) เก็บ commit ใน `config_backups.git_commit`
- CAB: `change_approvals` บันทึกผู้อนุมัติทีละระดับ; `required_approvals` = 2 สำหรับ risk high, 1 สำหรับอื่น; ผู้อนุมัติต้องไม่ซ้ำและไม่ใช่ผู้ขอ
- IPAM: `ip_subnets` + `ip_addresses` ตรวจ CIDR/ช่วง IP/กันซ้ำ และผูกอุปกรณ์ได้
**Alternatives:** รอ Oxidized จริง (ช้า), เก็บไฟล์ใน DB อย่างเดียว (ตรวจย้อนหลังยาก)
**Consequences:**
- (+) ตรวจย้อนหลังได้ด้วย Git hash; เปลี่ยนมาใช้ remote Git ได้โดยไม่แก้ API
- (+) CAB/IPAM ใช้ DB ล้วน ทดสอบได้
- (−) Git repo local ยังไม่มี backup/retention/encryption; ต้องมี mapping device UUID สำหรับ Oxidized
**Status:** ใช้งานใน P4f

---

## ADR-032 — Config encryption/retention + in-app CAB notifications + IPAM CSV (P4g)

**Context:** คอนฟิกมีข้อมูลอ่อนไหว, backup โตขึ้นเรื่อย ๆ, ผู้อนุมัติต้องรู้ว่ามีคำขอ, และ IPAM ต้องนำเข้า/ส่งออกได้
**Decision:**
- เข้ารหัส `config_backups.content` ด้วย AES-256-GCM (`enc:` prefix) ก่อนเก็บ; ถอดเมื่อ GET/diff; รองรับข้อมูลเก่า plaintext
- `pruneConfigBackups(days, keepLatest)` ลบเฉพาะ backup เก่ากว่ากำหนดและไม่ใช่เวอร์ชันล่าสุด; เรียกผ่าน internal endpoint (อนาคต cron)
- `notifications` ใน DB + แจ้งเตือนผู้อนุมัติตอน submit, ผู้ขอตอน approve/reject; แสดงบน header และหน้า `/notifications` (in-app + SSE)
- IPAM export/import CSV ผ่าน API (validate CIDR/ช่วง/อุปกรณ์)
**Alternatives:** เก็บ plaintext (เสี่ยง), ส่งอีเมลทันที (ยังไม่มี SMTP), import ผ่าน DB ตรง (ไม่มี audit)
**Consequences:**
- (+) ลดความเสี่ยงข้อมูลคอนฟิก, ควบคุมขนาด storage, ผู้อนุมัติเห็นงาน
- (−) Git ยัง plaintext; ไม่มีอีเมล; retention ต้องเรียกเอง
**Status:** ใช้งานใน P4g

---

## ADR-033 — Email outbox/SMTP + Remote Git push + In-process Scheduler (P4h)

**Context:** ต้องแจ้งผู้อนุมัตินอกระบบ, เก็บคอนฟิกสำรองไว้ที่ remote, และทำงานตามรอบ (email/retention) โดยไม่มี worker แยก
**Decision:**
- `email_outbox` เก็บอีเมลก่อนส่ง; `deliverMail` ใช้ nodemailer เมื่อมี `SMTP_URL` ไม่งั้น log (dev) — process ผ่าน scheduler หรือ `/internal/email/process`
- Config Git เพิ่ม `git push <remote> HEAD:refs/heads/<branch>`; เก็บ `git_remote`/`git_pushed`; push ล้มเหลวไม่ทำ capture ล้ม
- Scheduler ใน API process ด้วย `setInterval` (email 30s, retention 1h) ตั้งค่าผ่าน env; ไม่เริ่มใน test
**Alternatives:** ส่งอีเมล synchronous (ช้า/ล้มเหลวกระทบ request), BullMQ worker (เพิ่ม infra), cron ภายนอก (ต้อง deploy)
**Consequences:**
- (+) ไม่บล็อก request, retry ได้, ตรวจสถานะได้; dev ไม่ต้องมี SMTP
- (−) หลาย API instance จะประมวลผลซ้ำ (ยังไม่มี distributed lock); SMTP จริงยังไม่ทดสอบใน CI; push failure ยังไม่แจ้งเตือน
**Status:** ใช้งานใน P4h

---

## ADR-034 — SMTP HTML + Git retry + Scheduler lease + IPAM conflict scan (P4i)

**Context:** ต้องส่งอีเมลจริงได้, remote Git ต้องทนความล้มเหลวชั่วคราว, หลาย API instance ต้องไม่ทำงานซ้ำ, และ IPAM ต้องตรวจความขัดแย้งกับอุปกรณ์
**Decision:**
- `deliverMail` ส่งทั้ง text + HTML (inline template) ผ่าน nodemailer; ทดสอบกับ mock SMTP server
- Git push retry แบบ blocking ตาม `CONFIG_GIT_RETRY`; `pushPendingConfigs` ใน scheduler push ซ้ำและแจ้งเตือน admin (notification + email)
- `withLease(name, ttl, fn)` ใช้ตาราง `scheduler_leases`; scheduler ทุกงาน (email/retention/push) ต้องได้ lease ก่อน
- `POST /ipam/scan` ตรวจ mgmtIp กับ Subnet: นอกช่วง/สร้าง IP ที่ขาด/ผูกผิด/ซ้ำ
**Alternatives:** BullMQ (ต้อง Redis worker), SMTP synchronous ใน request (ช้า), ปล่อยให้ซ้ำ (ข้อมูลเพี้ยน)
**Consequences:**
- (+) ส่งอีเมลจริงได้เมื่อตั้ง SMTP; Git remote ฟื้นตัวได้; หลาย instance ปลอดภัยขึ้น; IPAM สะอาดขึ้น
- (−) retry push เป็น blocking สูงสุด ~2 รอบ; lease ยังทดสอบกับ PostgreSQL เดียว; SMTP relay จริงยังไม่ทดสอบ
**Status:** ใช้งานใน P4i

---

## ADR-035 — Accounting metadata, Security register, Monthly report (Phase 5a)

**Context:** ต้องเริ่ม FCAPS ด้าน Accounting/Security และรายงานราชการโดยไม่สร้างระบบซ้ำ (SIEM/NetFlow เดิม)
**Decision:**
- `traffic_daily` เก็บเฉพาะไบต์เข้า/ออกต่อ interface/วัน (Metadata only) จาก `/internal/traffic/daily`; completeness 90 วัน/คาดการณ์พื้นที่
- `security_events` เก็บทะเบียน 7 ขั้น + ธงกฎหมาย/PDPA + กำหนดรายงาน/ทบทวน; posture ตรวจจากทะเบียนอุปกรณ์ (SNMPv2c/community/mgmt exposure)
- `monthly_reports` สร้างเนื้อหา 8 หัวข้อ + KPI 7 ตัวจากข้อมูลจริง/ข้อมูลจำลอง; submit ล็อกด้วย SHA-256
**Alternatives:** เก็บ NetFlow ดิบเอง (ซ้ำซ้อน/ผิด PDPA), สร้าง SIEM ใหม่ (ห้ามตามคู่มือ), รายงาน manual (ช้า/ผิดพลาด)
**Consequences:**
- (+) เริ่ม Accounting/Security/Reports ได้ด้วยข้อมูล metadata; audit การ export; KPI ตรวจสอบได้
- (−) ยังไม่เชื่อม SIEM/Wazuh จริง; Legal Hold/Disclosure และ PDF ราชการยังไม่ทำ; completeness อ้างอิง collector ที่ยังไม่มีใน prod
**Status:** ใช้งานใน Phase 5a

---

## ADR-036 — Legal Hold/Disclosure + SIEM connector + PDF/Excel (Phase 5b)

**Context:** ต้องรองรับหมายเรียก/เปิดเผยข้อมูลอย่างมีหลักฐาน, เชื่อม SIEM เดิมแบบอ่านอย่างเดียว, และส่งรายงานราชการเป็นไฟล์
**Decision:**
- `legal_holds` (≤183 วัน/ครั้ง, ผลรวม ≤730/คดี, อนุมัติโดยคนอื่น) + `disclosure_requests` (อนุมัติ → ส่งมอบ → SHA-256 + download + Audit)
- `traffic_daily` retention ข้ามช่วงที่ Hold มีผล (dataTypes traffic)
- `integrations` เก็บ baseUrl/API key (เข้ารหัส) + sync read-only รองรับ `alerts[]` และ `data.affected_items[]`, dedupe ด้วย externalId
- PDF สร้างด้วย Chrome headless (`CHROME_PATH`) จาก HTML ราชการ; Excel ด้วย SheetJS
**Alternatives:** Gotenberg (เพิ่ม container), รอ Wazuh API จริง (ช้า), เก็บ Legal Hold ในเอกสารนอกระบบ (ตรวจสอบยาก)
**Consequences:**
- (+) Legal/Disclosure มี hash/Audit ครบ; SIEM ไม่ถูกสร้างซ้ำ; ไฟล์ PDF/Excel ใช้ได้ทันที
- (−) PDF ต้องมี Chrome; SIEM payload ต้องปรับตาม deployment; Disclosure ยังรองรับเฉพาะ traffic; ยังไม่มีลายเซ็นดิจิทัล
**Status:** ใช้งานใน Phase 5b

---

## ADR-037 — Admin user management + multi-type disclosure + official PDF (Phase 5c)

**Context:** ยังไม่มีหน้าจัดการผู้ใช้/audit viewer/ฟอร์มสร้างเกณฑ์; Disclosure รองรับเฉพาะ traffic; PDF ยังไม่มีช่องลงนาม
**Decision:**
- `/users` CRUD (create/patch/reset MFA/reset password) + กันปิดบัญชีตัวเองและ super_admin คนสุดท้าย; reset ล้าง session
- `/admin/audit` viewer + verify chain; `/rules` เพิ่มฟอร์มสร้างเกณฑ์ (pending approval)
- `buildDisclosureArtifact`: traffic เดียว → CSV; หลายประเภท → JSON (traffic/incidents/security/audit) + SHA-256 deterministic
- Report `official` (เลขหนังสือ/ผู้ลงนาม/ตำแหน่ง) เก็บใน content JSON และแสดงใน PDF
**Alternatives:** ใช้ DB console สำหรับ admin (เสี่ยง), แยกไฟล์ ZIP หลายประเภท (ซับซ้อน), PDF ภายนอก (ช้า)
**Consequences:**
- (+) ผู้ดูแลทำงานได้จาก UI; Legal ส่งมอบครบประเภท; เอกสารพร้อมลงนาม
- (−) ยังไม่มี digital signature; disclosure JSON ไม่ใช่รูปแบบราชการ; audit viewer ยังไม่มี filter
**Status:** ใช้งานใน Phase 5c

---

## ADR-038 — Vulnerability register + Firewall review + SIEM scheduler (Phase 5d)

**Context:** ต้องปิดช่องว่าง SM-07/08 และให้ SIEM sync ทำงานตามรอบโดยไม่ต้องกดมือ
**Decision:**
- `vulnerabilities` เก็บ CVE/CVSS/version/กำหนด/สถานะ + audit
- `firewall_reviews` รายเดือน (period+device) มี total/unused/findings; submit แล้วล็อก
- Scheduler เรียก `syncEnabledIntegrations` ทุก 15 นาทีภายใต้ lease `siem-sync`; บันทึก lastSiemAt/Result
**Alternatives:** ใช้ spreadsheet (ตรวจสอบยาก), sync ทุกครั้งที่เปิดหน้า (ช้า/ซ้ำ), cron แยก (เพิ่ม infra)
**Consequences:**
- (+) ปิด SM-07/08 ได้ในระดับ workflow; SIEM sync อัตโนมัติ; ตรวจย้อนหลังได้
- (−) ยังไม่ดึง Hit Count/Firmware จริง; Wazuh schema ต้องปรับต่อ deployment; ไม่มีแจ้งเตือนเมื่อซิงก์ล้มเหลว
**Status:** ใช้งานใน Phase 5d

---

## ADR-039 — Syslog auth failures + Firewall Hit Count (Phase 5e)

**Context:** SM-10 ต้องตรวจ login ล้มเหลวซ้ำ และ SM-07 ต้องรู้กฎ Firewall ที่ไม่ได้ใช้จริง
**Decision:**
- Collector POST `/internal/security/auth-failures` (Bearer); ระบบนับตาม `sourceIp` ต่อ bucket (window 60–3600s) ใน `auth_failure_buckets`; เกิน threshold (1–100) สร้าง SecurityEvent `authfail:<ip>:<bucket>` dedupe; summary 24 ชม.
- Firewall review รับ Hit Count ผ่าน `/rules` เก็บ `ruleStats` JSON, คำนวณ `unusedRules` (hits ≤ 0), ล็อกหลัง submit
**Alternatives:** เปิด UDP syslog ในแอป (เสี่ยง/ต้อง root), ใช้ Excel (ตรวจสอบยาก), เก็บ raw log (PDPA)
**Consequences:**
- (+) ตรวจ brute force ได้แม้ยังไม่มี syslog listener; Firewall review อ้างอิงข้อมูลจริง
- (−) ยังต้องมี collector ภายนอกส่งเข้า API; ไม่ได้เก็บ raw event; threshold ต่อ request
**Status:** ใช้งานใน Phase 5e

---

## ADR-040 — Syslog UDP listener + Weekly summary (Phase 5f)

**Context:** ต้องรับ login ล้มเหลวจากอุปกรณ์จริงโดยไม่ต้องมี collector แยก และมีสรุปรายสัปดาห์ให้หัวหน้าตรวจ
**Decision:**
- เปิด UDP listener ใน API process (`SYSLOG_UDP_PORT`, ปิดได้) parse sshd/PAM/generic → batch ingest ทุก 2 วินาที; ยังคง internal API เดิม
- `/internal/health` รายงาน received/parsed/pending; parser แยกเป็น `syslog.ts`
- `buildWeeklyReport` คำนวณ 7 วัน + KPI 4 ตัวจาก DB; endpoint/UI read-only ไม่เก็บ/lock
**Alternatives:** syslog-ng/rsyslog (เพิ่ม infra), รับเฉพาะ API (ต้องมี collector), weekly เก็บเป็นรายงานส่ง (ซับซ้อน)
**Consequences:**
- (+) รับ event จากอุปกรณ์ได้ทันที; weekly เห็นภาพเร็ว; parser ทดสอบได้
- (−) UDP ไม่มีการรับประกัน/TLS; parser จำกัด sshd/PAM; weekly ยังไม่ใช่ฉบับส่ง
**Status:** ใช้งานใน Phase 5f

---

## ADR-041 — Syslog TCP/TLS + Annual report (Phase 5g)

**Context:** UDP ไม่มีการรับประกันและบางองค์กรบังคับ TLS; ต้องมีมุมมองรายปีสำหรับวางแผนงบ
**Decision:**
- เพิ่ม TCP และ TLS listener ที่ใช้ `parseSyslogLine`/ingest ร่วมกับ UDP; เปิดตาม env, TLS ใช้ cert/key จากไฟล์
- Parser รองรับ Invalid user, keyboard-interactive, sudo/PAM
- `buildAnnualReport` สรุป 12 เดือน + KPI 3 จาก DB; endpoint/UI read-only
**Alternatives:** rsyslog/syslog-ng (เพิ่ม infra), annual จาก export Excel (ช้า), บังคับ TLS อย่างเดียว (อุปกรณ์เก่าไม่ได้)
**Consequences:**
- (+) รองรับอุปกรณ์หลายแบบ; annual เห็นแนวโน้ม; health บอก transport
- (−) TLS ต้องจัดการ cert; UDP/TCP ไม่มี auth ระดับแอป; annual/weekly ยังไม่ล็อก
**Status:** ใช้งานใน Phase 5g

---

## ADR-042 — Wazuh auth modes + period report lock (Phase 5h)

**Context:** Wazuh Manager ไม่ได้ใช้ API key แบบ Bearer ตรง ๆ แต่ต้องขอ JWT ด้วย Basic; weekly/annual ต้องมีหลักฐานส่งและแก้ไม่ได้
**Decision:**
- Integration รองรับ `authMode=bearer|basic|wazuh`; `wazuh` เรียก `/security/user/authenticate?raw=true` ด้วย Basic แล้วใช้ Bearer; password เข้ารหัส
- `period_reports` เก็บ weekly/annual + hash; submit ครั้งเดียว, ซ้ำได้ 409
- UI มีปุ่มส่ง/สถานะ hash ใน `/reports/weekly` และ `/reports/annual`
**Alternatives:** เก็บ token ใน config (หมดอายุ), ใช้ basic ทุก request (ไม่รองรับ), weekly/annual เป็นไฟล์นอกระบบ (ตรวจยาก)
**Consequences:**
- (+) ต่อ Wazuh ได้จริงขึ้น; รายงานมี hash/lock
- (−) ยังต้องปรับ field mapping ตาม Wazuh version; token ต่อ sync; ไม่มีการแจ้งเตือนเมื่อ auth ล้มเหลว
**Status:** ใช้งานใน Phase 5h
