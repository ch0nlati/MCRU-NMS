# ชุดคำสั่งราย Phase — MCRU-NMS

> ใช้คู่กับ `MASTER-PROMPT-MCRU-NMS.md` (แนบทั้งสองไฟล์ให้ Agent ทุกครั้ง)
> **หนึ่งรอบ = หนึ่ง Phase** อย่าข้าม Gate และอย่าให้ Agent ทำงานหลาย Phase ในรอบเดียว

## วิธีใช้

1. เปิด Agent ใน repository แล้วแนบ/วาง `MASTER-PROMPT-MCRU-NMS.md` และ `docs/reference/manual.md`
2. วางคำสั่งของ Phase ที่ต้องการ (บล็อกด้านล่าง) **ทั้งบล็อก**
3. ตรวจผลลัพธ์กับ "เกณฑ์ผ่าน" และตอบกลับด้วยคำสั่งอนุมัติ (ท้ายไฟล์)
4. เก็บผลลัพธ์ลง `docs/phaseN/` ตามที่กำหนด แล้วจึงไป Phase ถัดไป

**กฎเหล็ก**
- Agent ต้องไม่เขียนโค้ดก่อนผ่าน Gate 1 และ Gate 2
- Agent ต้องไม่สมมติค่าที่คู่มือไม่ให้ — ต้องเป็น `TBD`
- ถ้า Agent รายงานว่า "เสร็จ" แต่ไม่มีไฟล์/หลักฐาน ให้ถือว่ายังไม่ผ่าน
- ทุก Phase ต้องจบด้วยรายงานตาม MASTER-PROMPT §1.4 และหยุดรออนุมัติ

---

## P1 — Requirement Assessment

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md และ docs/reference/manual.md ให้ครบก่อนเริ่ม
โหมด: Greenfield (หรือ Continuation ถ้ามีเอกสารเดิม — ตรวจสถานะก่อน)

งานที่ต้องทำ (ทำตามลำดับ ห้ามข้าม):
1) แปลง/ตรวจคู่มือเป็น Markdown ที่ค้นหาได้ และทำ "ดัชนีหัวข้อ" ครอบคลุม 5 บท + ภาคผนวก ก–ง + ตาราง 2.1, 2.2, 3.1, 4.1–4.7 + ภาพ 2.1–2.3, 4.1–4.5
2) ระบุช่องว่าง/ความขัดแย้งในคู่มือ (เช่น ifSpeed กับพอร์ต 10 Gbps, ชื่อนโยบายความมั่นคงฯ ที่ยังว่าง, สารบัญว่าง) พร้อมข้อเสนอการตีความ — ห้ามแก้คู่มือเอง
3) จัดทำตาราง Mapping 6 คอลัมน์: ขั้นตอนคู่มือ → FCAPS/โมดูล → ฟังก์ชันโปรแกรม → ข้อมูลที่จัดเก็บ → ผู้รับผิดชอบ → รายงาน/หลักฐาน ครอบคลุม 4.2.1–4.2.6 และงานประจำตาราง 2.2
4) แตก Functional Requirements พร้อมรหัสตาม MASTER-PROMPT §17 ครอบคลุม: INV, FM, PM, CM, AM, SM, ALR, CHK, DSH, TOP, RPT, INT, ADM — ระบุ Priority (M/S/C) และระยะ (P2/P3/P4)
5) ระบุ Non-Functional Requirements (NFR) ตาม MASTER-PROMPT §12.7 และเกณฑ์ประสิทธิภาพที่วัดได้
6) จัดทำทะเบียน TBD ตาม MASTER-PROMPT §1.5 (ID, คำถาม, ผลกระทบ, ตัวเลือก, ข้อเสนอ, ความเร่งด่วน)
7) ระบุขอบเขตที่ไม่ทำ (Out of Scope) และเหตุผลจากคู่มือ
8) จัดทำตาราง Traceability เริ่มต้น (ยังไม่มีหน้าจอ/API — เว้นว่างได้) และเกณฑ์ตรวจรับ Phase 1
9) ตรวจความครบของ "ช่องว่างที่ต้องปิด" ทั้ง 18 ข้อใน MASTER-PROMPT §18 ว่ารับเข้าเป็นข้อกำหนดครบ

ผลลัพธ์ (ไฟล์):
- docs/phase1/01-requirement-specification.md
- docs/phase1/02-manual-to-system-mapping.md
- docs/phase1/03-open-questions-tbd.md

เกณฑ์ผ่าน:
- ทุก FR มีรหัส + อ้างหัวข้อคู่มือ (หรือ Prompt/ADR)
- Mapping ครอบทั้ง 6 กระบวนการ + ภาคผนวก ก–ง + ตาราง 2.2
- TBD ทุกข้อมีข้อเสนอและระดับความเร่งด่วน
- ไม่มี IP/VLAN/จำนวนอุปกรณ์/สเปกที่ถูกสมมติ
- มีรายการ "ต้องตอบก่อน Phase 2" ชัดเจน

ห้าม: เขียน Source Code, ออกแบบฐานข้อมูลจริง, เลือกเทคโนโลยีที่ยังไม่มี ADR
จบงาน: รายงานตาม §1.4 แล้วหยุดรออนุมัติ
```

---

## P2 — System Architecture

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md, docs/phase1/* ทั้งหมด และคู่มือหัวข้อ 2.1.3, 3.2, 3.3, 4.2
โหมด: Continuation (ต่อจาก Phase 1 ที่อนุมัติแล้ว)

งานที่ต้องทำ:
1) System Context + Component Diagram (Mermaid) และอธิบายบทบาทแต่ละองค์ประกอบ
2) Data Flow: อุปกรณ์ → Collector → Prometheus/Queue → NMS → Alert/Incident/Report
3) Network Architecture: ตำแหน่ง NMS ในเครือข่าย, Management VLAN, ทิศทางเชื่อมอุปกรณ์, พอร์ตที่ใช้
4) Database Design: ERD + นิยามตารางหลัก (อ้าง MASTER-PROMPT ภาคผนวก จ) + Retention + Index + ข้อจำกัด (constraint)
5) API Specification: endpoint ทุกโมดูล พร้อมสิทธิ์, request/response, error model (Problem Details), pagination, WebSocket event
6) Security Architecture: ทรัพย์สิน, โซน/พอร์ต, Threat Model (STRIDE), RBAC Matrix, Secret Management, PDPA, Audit, แผนทดสอบความปลอดภัย
7) Deployment Architecture: Docker Compose services/profiles, volume, secret, backup/restore, HA ตามความเหมาะสม, self-monitoring
8) ADR สำหรับทุกการตัดสินใจสำคัญ (รวมถึงการไม่เพิ่มเทคโนโลยีซ้ำ)
9) PoC เฉพาะความเสี่ยงสูง: SNMPv3 กับ exporter, Alertmanager webhook เข้า NMS, Trap/Syslog throughput, ฟอนต์ไทยใน PDF (Gotenberg), Prisma migration, Elysia + Prisma บน Bun — บันทึกผลและปัญหาจริง
10) แผนลำดับการพัฒนา (P2/P3) ที่ส่งมอบได้ทีละชิ้น

ผลลัพธ์:
- docs/phase2/01-system-architecture.md
- docs/phase2/02-database-design.md
- docs/phase2/03-api-specification.md
- docs/phase2/04-security-architecture.md
- docs/phase2/05-deployment-architecture.md
- docs/phase2/06-decisions-phase2.md (ADR)
- docs/phase2/07-poc-results.md

เกณฑ์ผ่าน:
- ทุก FR ใน Phase 1 มีที่อยู่ในสถาปัตยกรรม (ไม่มีข้อกำหนดลอย)
- PoC ผ่านหรือมีแผนลดความเสี่ยงที่ชัดเจน
- ไม่มี technology ซ้ำหน้าที่โดยไม่มี ADR
- มีตาราง mapping FR → component → table → endpoint
- ประเมินขนาด (sizing) จาก TBD-NET-02 และระบุว่ายังติด TBD ใด

ห้าม: เริ่มเขียนโค้ด Production (เขียนได้เฉพาะ PoC ที่ระบุ)
จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติ
```

---

## P3 — UI/UX Design

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md (โดยเฉพาะ §6, ภาคผนวก ข) + docs/phase2/* + docs/phase1/*
โหมด: Continuation

งานที่ต้องทำ:
1) Sitemap + Navigation ตาม FCAPS (เฝ้าระวัง · Fault · Configuration · Performance · Security · งานประจำ · รายงาน · ตั้งค่า)
2) ออกแบบทุกหน้าจอใน MASTER-PROMPT ภาคผนวก ข (36 หน้า) — ระบุ: วัตถุประสงค์, ข้อมูลที่แสดง, การกระทำ, สิทธิ์, สถานะโหลด/ว่าง/ผิดพลาด, ข้อความว่างที่บอกว่ากำลังรอข้อมูลใด
3) รายละเอียดหน้าสำคัญ: Dashboard (16 องค์ประกอบ), Incident Detail (แบบ ก + ขั้น 1–7 + SLA), Change Detail (แบบ ข + อนุมัติ + rollback), Checklist, Monthly Report, Security Incident, Topology, Analysis
4) Design tokens: สีตามระดับความรุนแรง (แดง/ส้ม/เหลือง/เทา) + ข้อความกำกับเสมอ, ระยะห่าง, ฟอนต์ไทย, ตาราง, ป้ายสถานะ
5) รูปแบบการพิมพ์ (Print CSS) ของแบบ ก, ข, ง และรายงาน ค — หัวกระดาษ/ช่องลงนาม (ระบุ TBD ถ้ายังไม่ยืนยัน)
6) Responsive: Desktop 1366–1920, Tablet, Mobile 390px — ระบุพฤติกรรมเมนู/ตาราง
7) Accessibility: label ผูกช่อง, คีย์บอร์ด, contrast, toast role=status
8) Prototype: HTML/CSS หรือภาพ wireframe ของหน้าหลักที่ผู้ใช้ทดลองได้ (ไม่ต้องต่อ API จริง แต่ใช้ข้อมูลจำลองที่ติดป้าย)

ผลลัพธ์:
- docs/phase3/01-ui-ux-spec.md
- docs/phase3/screenshots/*.png (หรือ prototype)
- docs/phase3/02-labels-th.md (คำศัพท์ไทยที่ใช้ทั้งระบบ)

เกณฑ์ผ่าน:
- ครบ 36 หน้า, ทุกหน้าอ้างคู่มือ, ทุกสถานะถูกออกแบบ
- ผู้ใช้งานจริง (หัวหน้างาน/ผู้ปฏิบัติงาน) ทดลองแล้วให้ความเห็นเป็นลายลักษณ์อักษร
- ไม่มีหน้าจอที่ให้ทำการกระทำเกินสิทธิ์ หรือปิดงานได้โดยไม่ครบเงื่อนไข

ห้าม: เปลี่ยนขอบเขต/กระบวนการที่ตกลงใน Phase 1–2
จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติ
```

---

## P4 — Core Development (P2 scope)

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md + docs/phase1–3 ทั้งหมด
โหมด: Continuation — เริ่มพัฒนาโค้ดได้หลัง Gate 2/3 อนุมัติแล้วเท่านั้น

ขอบเขต Phase นี้ (P2): Authentication/RBAC/Audit · Inventory · Discovery (Allow-list) · Collector Integration · Alert Engine · Incident (FM) · Dashboard · Topology · Device Detail · Performance พื้นฐาน · Checklist ข้อ 1–4, 6

งานที่ต้องทำ (ทำทีละ vertical slice ตามลำดับ):
1) โครง repo + toolchain + typecheck/test/lint + CI + docker dev
2) Auth + RBAC + Audit + MFA (ผู้ดูแล) + Session
3) Inventory + Interface + Parent/Child + Provenance + Allow-list Discovery
4) Collector: Prometheus/snmp_exporter/blackbox_exporter + Trap/Syslog consumer + health/backpressure
5) Alert Engine: rule schema, dedup, parent suppression, ack, maintenance window
6) Incident: state machine 7 ขั้น + ฟอร์ม ก + SLA clock + MTTR + ธง NMS-detected + RCA
7) Dashboard 16 องค์ประกอบ + WebSocket + สถานะว่าง + ป้ายสภาพแวดล้อม
8) Topology 3 ชั้น + สถานะ/ลิงก์ + filter + IP ตามสิทธิ์
9) Device Detail: Interface, กราฟ, Latency/Loss, ประกัน/EoS
10) Performance: Throughput/Utilization/95th/Availability ตามสูตร + กราฟ
11) Checklist ข้อ 1–4, 6 (ระบบเติมผล + ผู้ตรวจยืนยัน + ลงนาม)

ข้อกำหนดคุณภาพทุก slice:
- หน้าจอ + API + DB + สิทธิ์ + Audit + Test ในชิ้นเดียว
- Unit test ตรรกะ (สูตร/state machine/สิทธิ์) + Integration test กับ PostgreSQL จริง
- E2E smoke อย่างน้อย 1 เส้นทางต่อกระบวนการ
- ไม่มี secret ในโค้ด; ใช้ secret/env
- ข้อมูลจำลองต้องติดป้าย sim-* และ OriginBadge

ผลลัพธ์:
- โค้ด apps/* packages/* + migration + seed
- docs/phase4/01-implementation-status.md (ตาราง FR → สถานะ → หลักฐาน)
- tools/e2e/smoke.ts + ผลรัน

เกณฑ์ผ่าน:
- typecheck/test ผ่านทั้งหมด
- ทุก FR ในขอบเขตมีหลักฐาน (หน้าจอ + API + test)
- ไม่มีข้อกำหนดนอกขอบเขตถูกทำเกิน (ถ้าจำเป็นให้เสนอ)
- Traceability อัปเดตครบ

ห้าม: ทำ P3 (Config/Accounting/Security/Report) ใน Phase นี้, auto-remediation, สแกน Production
จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติ
```

---

## P5 — Advanced Development (P3 scope)

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md + docs/phase1–4
โหมด: Continuation — ต่อจาก P4 ที่อนุมัติ

ขอบเขต: Configuration (สำรอง/Diff/Change/IPAM/VLAN) · Accounting (Read-only + 90 วัน + Legal) · Security (SIEM/Wazuh + 7 ขั้น + ช่องโหว่) · Reports (Daily/Weekly/Monthly/Annual + PDF/Excel/CSV) · Checklist ครบ 9 ข้อ · Routines/Calendar/On-call · KPI 7 ตัว

งานที่ต้องทำ:
1) Config Backup (Oxidized + Git) รายวัน + ก่อนเปลี่ยน + Diff + Hash + สถานะงานสำรอง
2) Change Request ตามแบบ ข + workflow 7 ขั้น + อนุมัติ (SoD) + 3 วันทำการ + ช่วงสอบ + Maintenance Window + Rollback gate + % ย้อนคืน
3) IPAM/VLAN + เตือนปรับปรุงผัง/ทะเบียน
4) Accounting: integration read-only, auth status, IP–User–MAC, ตรวจครบ 90 วัน, พื้นที่, Legal Hold, คำขอส่งมอบ + Hash, Audit การเข้าดู
5) Security: SIEM/Wazuh read-only, dashboard, workflow 7 ขั้น, หลักฐานก่อนแก้, 24 ชม./7 วัน, ช่องโหว่/เฟิร์มแวร์, SNMPv2c posture
6) Reports: โครง 8 หัวข้อ + KPI 7 ตัว + ร่างวันที่ 1 + เตือนวันที่ 5 + PDF/Excel/CSV + ฟอนต์ไทย + เก็บฉบับส่ง
7) Checklist ครบ 9 ข้อ + Routines 5 รอบ + Calendar + On-call + ทบทวนเกณฑ์รายเดือน
8) KPI page + คำนวณซ้ำได้ + สถานะ "ข้อมูลไม่พอ"

ผลลัพธ์:
- โค้ด + migration + seed
- docs/phase5/01-implementation-status.md
- ตัวอย่างรายงาน PDF/Excel/CSV ที่สร้างจริง

เกณฑ์ผ่าน:
- กระบวนการ Config/Accounting/Security เดินครบด้วยข้อมูลจำลอง
- รายงานเดือนออกครบ 8 หัวข้อ + KPI ถูกต้องตามสูตร
- ไม่มีระบบซ้ำกับ SIEM/Auth/ระบบบริการออนไลน์
- Traceability + test ครบ

ห้าม: เปิดใช้กับอุปกรณ์จริง, ส่งข้อมูลออกนอกระบบโดยไม่ได้รับอนุมัติ
จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติ
```

---

## P6 — Testing

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md §13/§19 + docs ทั้งหมด + traceability
โหมด: Continuation

งานที่ต้องทำ:
1) Test Plan ครอบ: unit, integration, contract, e2e, load, security, failover, backup/restore, UAT
2) ทดสอบตาม traceability: รายงาน FR ที่ยังไม่มีกรณีทดสอบ (%) และเพิ่มให้ครบ must-have
3) E2E เดิน 6 กระบวนการด้วยข้อมูลจำลอง (Fault, Performance, Config, Accounting, Security, Report) + Checklist
4) Load test ตามจำนวนอุปกรณ์ TBD (ถ้า TBD ยังไม่ตอบ ให้ทดสอบที่สมมติฐานที่ระบุชัดและรายงานผล)
5) Security test ตาม §12.6 + dependency scan + container hardening
6) Failover/Backup-restore จริง + บันทึกผล (RPO/RTO)
7) UAT script สำหรับหัวหน้างาน/ผู้ปฏิบัติงาน + แบบบันทึกผล
8) Defect register (ระดับความรุนแรง, สถานะ, แนวทาง) และสรุปว่าอะไรบล็อก Go-Live

ผลลัพธ์:
- docs/phase6/test-plan.md
- docs/phase6/test-report.md
- docs/phase6/security-assessment.md
- docs/phase6/uat-report.md

เกณฑ์ผ่าน:
- ไม่มีข้อบกพร่องระดับวิกฤต/สูงค้าง
- ทุก must-have FR มีหลักฐานการทดสอบ
- ผล load ระบุขีดจำกัดจริงและข้อจำกัด
- สรุปความพร้อม Go-Live ชัดเจน

ห้าม: แก้โค้ดเพื่อให้ test ผ่านโดยลดความเข้มของ test
จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติ
```

---

## P7 — Deployment & Handover

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md §12/§15 + docs/phase6/*
โหมด: Continuation

งานที่ต้องทำ:
1) Docker Compose (profiles: core, bundled-monitoring, syslog, dev) + Dockerfile (multi-stage, non-root, read-only) + healthcheck
2) Caddy + HTTPS + HSTS + reverse proxy path + (ถ้ามี) จำกัด IP
3) Secret generation/rotation + `.env.example` + ไม่มีค่าจริงใน repo
4) Backup/restore script + ทดสอบกู้คืน + คู่มือ
5) Monitoring ตัวเอง: Dashboard, alert ของ NMS, dead man's switch ภายนอก
6) Install Guide (Test → Production), checklist ก่อน Go-Live, วิธี rollback
7) Administrator Manual (ภาษาไทย): งานประจำ, การเพิ่มอุปกรณ์, การปรับเกณฑ์, การจัดการผู้ใช้, การแก้ปัญหา
8) User Manual (ภาษาไทย): วิธีใช้แต่ละกระบวนการตามคู่มือ
9) Runbook เหตุฉุกเฉิน (NMS ล่ม, DB เต็ม, Collector หยุด, Secret หมดอายุ)
10) แผนส่งมอบ/อบรม + รายการผู้รับมอบ

ผลลัพธ์:
- deploy/* (compose, Dockerfile, caddy, prometheus, alertmanager, grafana)
- docs/install/INSTALL.md
- docs/admin-manual.md, docs/user-manual.md, docs/runbook.md
- docs/phase7/handover-checklist.md

เกณฑ์ผ่าน:
- ติดตั้งใหม่บน Test ตามคู่มือได้ภายในเวลาที่กำหนด โดยไม่มีขั้นตอนลับ
- ทดสอบกู้คืนผ่านและบันทึกผล
- คู่มือภาษาไทยทำตามได้จริง (ผู้ปฏิบัติงานทดลองแล้ว)
- ระบบแจ้งเตือนเมื่อตัวเองหยุดทำงานได้จริง

ห้าม: เปิด Production ก่อนผู้มีอำนาจอนุมัติและก่อน TBD ที่บล็อกได้รับการตอบ
จบงาน: รายงาน §1.4 + ส่งมอบ
```

---

## P8 — โหมดตรวจรับ (Audit ที่มีอยู่แล้ว)

```text
อ่าน MASTER-PROMPT-MCRU-NMS.md + คู่มือ + โค้ด/เอกสารใน repository
โหมด: Audit — ห้ามแก้โค้ดหรือเอกสารใด ๆ ก่อนได้รับอนุมัติ

งานที่ต้องทำ:
1) สร้างตารางตรวจ: ข้อกำหนด (FR/NFR) → สถานะจริง (ทำแล้ว/บางส่วน/ยังไม่ทำ/ทำไม่ตรง) → หลักฐาน (ไฟล์/หน้าจอ/API/test) → ช่องว่าง
2) ตรวจ 6 กระบวนการกับคู่มือทีละขั้น: ฟิลด์ครบไหม, เวลา/SLA ครบไหม, สิทธิ์ถูกไหม, Audit มีไหม, พิมพ์ได้ไหม
3) ตรวจ "ช่องว่างที่ต้องปิด" ทั้ง 18 ข้อ (MASTER-PROMPT §18) ว่าปิดแล้วหรือยัง
4) ตรวจความปลอดภัย: secret, RBAC, audit chain, retention, PDPA, payload
5) ตรวจคุณภาพ: typecheck/test ผ่าน, migration, ข้อมูลจำลองติดป้าย, เอกสารตรงโค้ด
6) จัดลำดับช่องว่างตามความเสี่ยง (วิกฤต/สูง/กลาง/ต่ำ) + ประมาณงาน + ข้อเสนอ
7) เสนอแผนปิดช่องว่างเป็นรอบ ๆ (ไม่ลงมือ)

ผลลัพธ์:
- docs/audit/01-gap-matrix.md
- docs/audit/02-findings.md
- docs/audit/03-remediation-plan.md

เกณฑ์ผ่าน:
- ทุก FR ถูกตรวจและมีหลักฐานอ้างอิง
- ช่องว่างสำคัญระบุผลกระทบต่อการปฏิบัติงานตามคู่มือ
- แผนปิดช่องว่างทำได้จริงและเรียงลำดับถูก

จบงาน: รายงาน §1.4 แล้วหยุดรออนุมัติก่อนแก้ไข
```

---

## คำสั่งอนุมัติ / ไม่อนุมัติ (ใช้ตอบ Agent)

```text
อนุมัติ Phase <N> — เริ่ม Phase <N+1> ได้
เงื่อนไขที่ต้องถือปฏิบัติ: <ถ้ามี>
```

```text
ยังไม่อนุมัติ Phase <N> เพราะ:
1) <เหตุผล/หลักฐานที่ขาด>
2) <...>
ให้แก้เฉพาะประเด็นต่อไปนี้แล้วรายงานใหม่: <รายการ>
ห้ามเริ่ม Phase ถัดไปจนกว่าจะได้รับอนุมัติ
```

```text
ตอบ TBD: <ID> = <คำตอบ> — ผลกระทบที่ยอมรับ: <ถ้ามี>
TBD ที่เหลือให้ใช้ข้อเสนอเดิมและระบุว่าเป็นสมมติฐานที่รออนุมัติ
```
