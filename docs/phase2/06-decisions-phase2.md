# MCRU-NMS — Architecture Decision Records (Phase 2)

| รายการ | ค่า |
|---|---|
| รูปแบบ | ADR: Context → Decision → Alternatives → Consequences |
| สถานะ | **เสนอ — รออนุมัติ Gate 2** |
| อ้างอิง | คู่มือ 3.2, 3.3, 5.2; MASTER-PROMPT §11 |

---

## ADR-001 — ติดตั้งด้วย Docker Compose บน Ubuntu Server + Portainer

**Context:** ศูนย์ข้อมูลใช้ Docker/Portainer อยู่แล้ว; ทีมมีขนาดเล็ก; ต้องติดตั้ง/กู้คืนได้ง่าย
**Decision:** ใช้ Ubuntu Server + Docker Engine + Docker Compose (profiles) + Portainer สำหรับดูสถานะ
**Alternatives:** Docker Swarm (ซับซ้อนกว่า ยังไม่จำเป็น), Kubernetes (เกินความจำเป็น/ภาระดูแล)
**Consequences:** (+) ตรงกับ infra เดิม ดูแลง่าย; (−) HA ต้องออกแบบเพิ่มเอง (ดู ADR-010/05)

## ADR-002 — Web ด้วย Next.js (App Router) + TypeScript + Tailwind

**Context:** ต้องมี Dashboard หลายหน้า, Responsive, ภาษาไทย, พิมพ์ฟอร์ม
**Decision:** Next.js App Router + TS + Tailwind, SSR สำหรับหน้าแรก, client components สำหรับ interactive
**Alternatives:** SPA (Vite) — SEO/โครงสร้างไม่จำเป็นแต่ SSR ช่วยโหลดเร็ว; Templating เก่า — เสี่ยง
**Consequences:** (+) ecosystem/ทดสอบง่าย; (−) ต้องจัดการ cache/version ให้ตรง API

## ADR-003 — Prometheus เป็นแกน Time-series

**Context:** ต้องเก็บ metric 1–5 นาที, 95th, กราฟ, และมี ecosystem exporter
**Decision:** Prometheus + exporter; NMS ไม่เก็บ raw metric ใน PostgreSQL
**Alternatives:** InfluxDB/TimescaleDB (เพิ่ม technology ซ้ำ), เก็บใน PG ทั้งหมด (โตเร็ว/ช้า)
**Consequences:** (+) มาตรฐาน/มี Alertmanager; (−) retention จำกัด → ต้องสรุปใน PG (ADR-023)

## ADR-004 — PostgreSQL เป็น System of Record + ค่าสรุป

**Context:** ต้องมี transaction, สิทธิ์, audit, workflow, รายงาน
**Decision:** PostgreSQL 17 เก็บ entity ทั้งหมด + `kpi_summary` (รายวัน/เดือน) ≥13 เดือน
**Alternatives:** MySQL/MariaDB (มีอยู่แต่ Galera เพื่อเว็บ, ไม่ใช่สาระของ NMS), SQLite (ไม่รองรับ concurrency)
**Consequences:** (+) ACID/JSONB/window function; (−) ต้องออกแบบ index/partition

## ADR-005 — Polling ผ่าน exporter ไม่เขียน SNMP client เอง

**Context:** ต้องรองรับหลายยี่ห้อ/รุ่น, MIB ต่างกัน, และหลีกเลี่ยง bug ใน SNMP stack
**Decision:** snmp_exporter (poll) + blackbox_exporter (ICMP/HTTP); NMS สร้าง target/auth config จาก DB
**Alternatives:** SNMP library ใน API (เสี่ยง blocking/scale), เชิงพาณิชย์ (งบประมาณ)
**Consequences:** (+) มั่นคง/มีคนดูแล; (−) ต้องจัดการไฟล์ auth และ module ต่อรุ่น

## ADR-006 — Read-Only ต่ออุปกรณ์ในระยะ P2/P3

**Context:** คู่มือกำหนดให้ผู้ปฏิบัติงานเปลี่ยนค่าผ่าน SSH/HTTPS; ยังไม่มี lab เพียงพอ
**Decision:** NMS ไม่มี path ส่งคำสั่งเปลี่ยนค่า; บันทึกผล/เวลาใน Change workflow เท่านั้น
**Alternatives:** Automation เต็มรูปแบบ (เสี่ยงสูง), Ansible ad-hoc (เพิ่ม technology/credential)
**Consequences:** (+) ปลอดภัย/ตรวจรับง่าย; (−) ต้องรอ Phase ถัดไปหากต้องการ automation

## ADR-007 — สำรองคอนฟิกด้วย Oxidized + Git (P3)

**Context:** ต้องสำรองรายวัน/ก่อนเปลี่ยน + Diff + ประวัติ
**Decision:** Oxidized ดึงคอนฟิกเข้า Git repo; API อ่าน commit/diff
**Alternatives:** เขียน collector เอง (ซ้ำ), TFTP (ไม่ปลอดภัย)
**Consequences:** (+) ได้ version/diff ฟรี; (−) ต้องดูแล credential และอุปกรณ์ที่รองรับ

## ADR-008 — Trap ผ่าน snmptrapd (host network) + forwarder

**Context:** ต้องเห็น source IP จริงและรองรับ Trap จากหลายรุ่น
**Decision:** snmptrapd ฟัง 162/udp ใน host network → forwarder → Redis
**Alternatives:** รับ Trap ใน container (NAT ทำให้ source IP ผิด), SNMP trap listener ใน Bun (ต้อง implement BER)
**Consequences:** (+) มาตรฐาน; (−) ต้องจำกัด firewall/allow-list และแยก container

## ADR-009 — Redis + BullMQ สำหรับงานเบื้องหลัง

**Context:** ต้องมี retry, delayed jobs, queue สำหรับ trap/syslog/แจ้งเตือน/รายงาน
**Decision:** Redis 7 + BullMQ (Bun worker)
**Alternatives:** PostgreSQL queue (SKIP LOCKED) — ทำได้แต่ภาระ DB สูง; Kafka — เกินจำเป็น
**Consequences:** (+) ง่าย/มี retry; (−) Redis เป็น stateful ต้อง backup/persist (AOF)

## ADR-010 — Dead Man's Switch ภายนอก

**Context:** ถ้า NMS ล่มทั้งหมด ระบบต้องมีคนรู้
**Decision:** บริการภายนอก (TBD-INF-06) เรียก `/internal/health` และแจ้งช่องทางภายนอก
**Alternatives:** ใช้ NMS แจ้งตัวเอง (ไม่ได้), ใช้อุปกรณ์แจ้ง (ซับซ้อน)
**Consequences:** (+) ตรวจการล่มทั้งระบบ; (−) ต้องมีบริการ/ช่องทางภายนอก

## ADR-011 — Secret แบบ Envelope Encryption

**Context:** ต้องเก็บ SNMP/SSH/API key โดยไม่ให้หลุดจาก DB/backup
**Decision:** Master key จาก Docker secret; AES-256-GCM ต่อ credential + `key_version`; ไฟล์ exporter อยู่ tmpfs
**Alternatives:** เก็บ plaintext (ห้าม), Vault (เพิ่มระบบ/ภาระ)
**Consequences:** (+) ลดความเสี่ยง; (−) ต้องจัดการ master key/rotation ให้ดี

## ADR-012 — Audit แบบ Hash Chain + Anchor รายวัน

**Context:** ต้องพิสูจน์ว่า log ไม่ถูกแก้
**Decision:** append-only + `hash = sha256(prev_hash|...)` + `audit_anchors` รายวัน + งานตรวจ
**Alternatives:** ฐานข้อมูล audit แยก (ยังแก้ได้), เก็บภายนอก (เพิ่มระบบ)
**Consequences:** (+) ตรวจย้อนหลังได้; (−) เขียนช้าเล็กน้อย/ต้องจัดการ partition

## ADR-013 — Caddy เป็น Reverse Proxy + TLS

**Context:** ต้องการ HTTPS อัตโนมัติ/ตั้งค่าง่าย
**Decision:** Caddy 2; พอร์ต 443 เดียว; internal CA หรือ ACME ตาม TBD-INF-03
**Alternatives:** Nginx (ต้องจัดการ cert เอง), Traefik (ซับซ้อนกว่า)
**Consequences:** (+) ง่าย/ปลอดภัย; (−) ต้องเข้าใจ Caddyfile

## ADR-014 — รายงาน PDF/XLSX/CSV ด้วย Gotenberg + ExcelJS

**Context:** ต้องมีฟอนต์ไทย/หัวกระดาษราชการ/Excel
**Decision:** HTML template → Gotenberg (Chromium) PDF; ExcelJS สำหรับ xlsx; CSV ตรง
**Alternatives:** PDF library ใน Node (ฟอนต์ไทยยาก), LaTeX (ซับซ้อน)
**Consequences:** (+) ควบคุมหน้าตาได้; (−) เพิ่ม container + ฟอนต์

## ADR-015 — SNMP Simulator สำหรับ dev/test

**Context:** ห้ามสแกน/ทดสอบกับ Production; ต้องพัฒนาได้โดยไม่มีอุปกรณ์
**Decision:** ใช้ snmpsim (profile dev) + seed ข้อมูล `sim-*`
**Alternatives:** ใช้อุปกรณ์จริง (เสี่ยง/ไม่ยั่งยืน), mock ใน unit test เท่านั้น
**Consequences:** (+) พัฒนาได้ปลอดภัย; (−) ต้องดูแลข้อมูลจำลอง

## ADR-016 — Grafana เป็นชั้นเจาะลึก ไม่ใช่แหล่งสถานะ

**Context:** หลีกเลี่ยง dashboard สองแหล่งที่ขัดกัน
**Decision:** Grafana สำหรับกราฟเชิงลึก (optional profile); NMS UI เป็นที่ทำงาน/ปิดเคส
**Alternatives:** ใช้ Grafana เป็นหลัก (workflow ทำไม่ได้), ไม่ใช้ Grafana (ขาดการวิเคราะห์เชิงลึก)
**Consequences:** (+) แยกบทบาทชัด; (−) ต้อง provision datasource/dashboard

## ADR-017 — API ด้วย Elysia + Bun + Prisma

**Context:** ต้องการ type-safety, performance, ทีมเดียวกับ TS
**Decision:** Elysia (Bun) + Prisma + Zod/TypeBox validation
**Alternatives:** FastAPI (เพิ่มภาษา/ทีม), NestJS (หนัก)
**Consequences:** (+) เร็ว/ชนิดตรง; (−) ecosystem บางกว่า Node

## ADR-018 — Migration แบบ Prisma + SQL เสริม

**Context:** ต้องมี CHECK/partial index/partition/trigger ที่ Prisma ไม่รองรับ
**Decision:** Prisma schema + SQL migration สำหรับส่วนพิเศษ; test schema consistency
**Alternatives:** SQL ล้วน (เสีย productivity), Prisma ล้วน (ทำ constraint บางอย่างไม่ได้)
**Consequences:** (+) ยืดหยุ่น; (−) ต้องดูแลสองชั้นให้ตรงกัน

## ADR-019 — Syslog Receiver เขียนเองด้วย Bun

**Context:** ต้อง parse/จัดคิว/ตรวจ source และไม่เพิ่ม technology
**Decision:** receiver เบา ๆ ใน Bun (RFC 5424 + fallback) → Redis
**Alternatives:** rsyslog + file + tail (เพิ่ม config/ไฟล์), SIEM เดิม (อาจไม่มี)
**Consequences:** (+) ควบคุมได้; (−) ต้องทดสอบ parser/performance

## ADR-020 — เวลา UTC + แสดง Asia/Bangkok

**Context:** ต้องเชื่อม log หลายแหล่งและกฎหมายต้องการเวลาแม่นยำ
**Decision:** เก็บ `timestamptz` UTC; แสดงผล UTC+7/พ.ศ.; บังคับ NTP
**Alternatives:** เก็บ local time (สับสน DST/เปรียบเทียบยาก)
**Consequences:** (+) ถูกต้อง; (−) ต้องแปลงที่ UI ทุกจุด

## ADR-021 — Single-tenant, On-premise

**Context:** ระบบภายในมหาวิทยาลัย ข้อมูลอ่อนไหว
**Decision:** ติดตั้งชุดเดียวสำหรับมหาวิทยาลัย+โรงเรียนสาธิตฯ; แยกกลุ่มด้วย group/location
**Alternatives:** Multi-tenant (ซับซ้อน/เสี่ยงข้อมูลรั่ว)
**Consequences:** (+) ง่าย/ปลอดภัย; (−) ขยายหลายหน่วยงานต้องแยก instance

## ADR-022 — ฟอนต์ไทยฝังใน image รายงาน

**Context:** PDF ต้องแสดงไทยถูกต้อง
**Decision:** ติดตั้งฟอนต์ (Sarabun/TH Sarabun) ใน Gotenberg image + template ระบุ font-family
**Alternatives:** ใช้ฟอนต์ระบบ host (ไม่แน่นอน), เปลี่ยนเป็นรูป (คุณภาพต่ำ)
**Consequences:** (+) ผลคงที่; (−) image ใหญ่ขึ้น

## ADR-023 — 95th คำนวณด้วย `percentile_disc` + เก็บสรุป

**Context:** PoC พบว่า `OFFSET` จากค่าที่คำนวณใน query ไม่ได้; ต้องมีวิธีที่ตรวจสอบได้
**Decision:** ใช้ `percentile_disc(0.95)` ใน PostgreSQL (ตรงกับนิยาม "ตัด 5% สูงสุด") และเก็บผลใน `kpi_summary`
**Alternatives:** คำนวณใน app (ต้องดึงข้อมูลมาก), window function (ช้ากว่า)
**Consequences:** (+) เร็ว/ตรง; (−) ต้องทดสอบกับข้อมูลจริงและระบุ in/out (TBD-ORG-06)

## ADR-024 — ไม่สร้างระบบซ้ำ (SIEM/Auth/Traffic/Service Desk)

**Context:** คู่มือ 5.2 ข้อ 4 และหลักเลี่ยงซ้ำ
**Decision:** NMS เชื่อมแบบอ่านเป็นหลัก; เขียนเฉพาะ Incident ทางเทคนิคและส่งต่อ
**Alternatives:** รวมทุกอย่างใน NMS (เสี่ยง/ผิดกฎหมาย/ซ้ำ)
**Consequences:** (+) ขอบเขตชัด; (−) ต้องพึ่ง API ระบบเดิม (TBD-INT)

## ADR-025 — สร้าง Prometheus Rule จากฐานข้อมูล

**Context:** เกณฑ์ต้องอนุมัติและตรวจย้อนหลังได้; Prometheus ต้องมี rule file
**Decision:** Worker สร้าง rule file จาก `alert_rules` (approved) แล้ว reload Prometheus
**Alternatives:** แก้ file ด้วยมือ (ไม่ audit), ใช้ Prometheus API (ยังต้องมี file)
**Consequences:** (+) ตรวจสอบได้; (−) ต้องจัดการ volume/reload ให้ปลอดภัย

---

## สรุปสถานะ ADR

| กลุ่ม | ADR |
|---|---|
| Platform/Deploy | 001, 010, 013, 021 |
| Application | 002, 017, 018 |
| Data/Metrics | 003, 004, 005, 023 |
| Integration/Collect | 006, 007, 008, 015, 019, 024, 025 |
| Security | 011, 012 |
| Reporting/UI | 014, 016, 022 |
| Process | 009, 020 |
