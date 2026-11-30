# MCRU-NMS — System Architecture (Phase 2)

| รายการ | ค่า |
|---|---|
| Phase | 2 — System Architecture |
| อ้างอิง | `docs/phase1/01-requirement-specification.md` (FR 137, NFR 16), `docs/phase1/03-open-questions-tbd.md` |
| สถานะ | **เสร็จ — รออนุมัติ Gate 2** |
| วันที่ | 27 พฤศจิกายน 2569 |

> เอกสารนี้ตอบคำถาม "ระบบประกอบด้วยอะไร ข้อมูลไหลอย่างไร อยู่ตรงไหนของเครือข่าย และขยายอย่างไร" — ยังไม่ใช่โค้ด
> ค่าที่ขึ้นกับข้อมูลจริง (จำนวนอุปกรณ์, IP, VLAN, สเปก) ใช้ `TBD-...` และแสดงวิธีคำนวณแทนการสมมติ

---

## 1. หลักการสถาปัตยกรรม

1. **แยกชั้นชัด:** Web (แสดงผล) · API (ธุรกิจ/สิทธิ์) · Worker (งานเบื้องหลัง) · Collector/Exporter (วัดค่า) · Storage (PostgreSQL/Redis/Prometheus) · Ingest (Trap/Syslog)
2. **ระบบเดียวที่ตัดสินสถานะ:** PostgreSQL เป็นแหล่งความจริงของอุปกรณ์/เหตุ/การเปลี่ยนแปลง/สิทธิ์; Prometheus เป็นแหล่งความจริงของ time-series
3. **ไม่สร้างสิ่งที่มหาวิทยาลัยมีแล้ว:** SIEM/Wazuh, ระบบพิสูจน์ตัวตน, ระบบบริการออนไลน์, ที่เก็บข้อมูลจราจร — ใช้แบบอ่าน/เชื่อม
4. **Read-Only ต่ออุปกรณ์จริง:** ไม่มี path ที่ส่งคำสั่งเปลี่ยนค่าอุปกรณ์ในระยะ P2/P3
5. **ทุกอย่างตรวจย้อนกลับได้:** Audit Log แบบ hash chain, ทุก state change มีผู้ทำ/เวลา, ทุกข้อมูลมีที่มา
6. **ล้มเหลวอย่างมองเห็น:** ทุก collector/worker มี heartbeat, dead man's switch ภายนอก, และหน้าจอแจ้ง "ข้อมูลขาด"
7. **ติดตั้งง่ายบนศูนย์ข้อมูลเดิม:** Docker Compose + Portainer, ไม่ต้องมี Kubernetes
8. **ขยายได้ตามจริง:** เพิ่มอุปกรณ์ = เพิ่ม target ใน Prometheus/DB; เพิ่มยี่ห้อ = เพิ่ม Device Profile

---

## 2. System Context

```mermaid
flowchart LR
  U[ผู้ปฏิบัติงาน/หัวหน้างาน/ผู้บริหาร] -->|HTTPS| P[Caddy Reverse Proxy]
  P --> W[Next.js Web]
  P --> A[Elysia API]
  A --> DB[(PostgreSQL)]
  A --> R[(Redis)]
  A --> PR[Prometheus]
  PR --> SE[snmp_exporter]
  PR --> BE[blackbox_exporter]
  SE -->|SNMP v3/v2c อ่าน| N[อุปกรณ์เครือข่าย]
  BE -->|ICMP/HTTP| N
  N -->|SNMP Trap| TD[snmptrapd]
  TD --> TF[Trap Forwarder]
  TF --> R
  N -->|Syslog| SL[Syslog Receiver]
  SL --> R
  PR --> AM[Alertmanager]
  AM -->|webhook| A
  A -->|SIEM/Wazuh API อ่าน| SIEM[SIEM / Wazuh]
  A -->|Auth/Traffic API อ่าน| AUTH[ระบบพิสูจน์ตัวตน/ที่เก็บจราจร]
  A -->|REST| SD[ระบบบริการออนไลน์ WordPress]
  J[Worker Jobs] --> DB
  J --> PR
  J --> G[Gotenberg PDF]
  O[Oxidized P3] -->|อ่านคอนฟิก| N
  O --> GIT[(Git repo คอนฟิก)]
  A --> GIT
  X[Dead Man's Switch ภายนอก] -.ตรวจ heartbeat.-> P
```

**คำอธิบาย:** เส้นทางหลักคือ Prometheus ดึงค่าจาก exporter ซึ่งไปอ่านอุปกรณ์ผ่าน SNMP; Trap/Syslog เข้าคิว Redis แล้วให้ worker ประมวลผล; API เป็นผู้เขียนฐานข้อมูลและตัดสินสิทธิ์; Web เป็นเพียงผู้แสดงผล

---

## 3. Component Architecture

| ID | Component | ความรับผิดชอบ | เทคโนโลยี | FR หลัก |
|---|---|---|---|---|
| C1 | Web | หน้าจอทั้งหมด, การพิมพ์, WebSocket client, RBAC display | Next.js App Router + TS + Tailwind | DSH, TOP, FM-06, CM-05 |
| C2 | API | REST `/api/v1`, WebSocket `/ws`, internal webhook, validation, RBAC, audit | Elysia + Bun + Prisma | ทุกโมดูล |
| C3 | Worker Alerts | normalize alert, dedup, correlate, suppress, notify, escalate | BullMQ + Bun | ALR-*, FM-17/18 |
| C4 | Worker Jobs | rule generation, KPI/สรุป, รายงาน, checklist prefill, retention, hash verify, backup check | BullMQ + Bun | PM, RPT, CHK, ADM-02 |
| C5 | Trap Ingest | รับ SNMP Trap (UDP 162) → JSON → Redis | snmptrapd + forwarder | FM-03 |
| C6 | Syslog Ingest | รับ Syslog (UDP/TCP 514) → parse → Redis | Bun | FM-04 |
| C7 | Prometheus | scrape exporter, evaluate rule, เก็บ time-series | Prometheus | PM-01–07 |
| C8 | snmp_exporter | แปลง SNMP → Prometheus metrics ตาม Device Profile | snmp_exporter | INV-04, PM |
| C9 | blackbox_exporter | ICMP/HTTP probe | blackbox_exporter | FM-01, PM-06 |
| C10 | Alertmanager | route/group/silence → webhook NMS | Alertmanager | ALR-03/04 |
| C11 | Grafana (optional) | กราฟเจาะลึก (ไม่ใช่แหล่งสถานะ workflow) | Grafana | DSH-03 |
| C12 | PostgreSQL | ระบบจริง + ค่าสรุป + audit | PostgreSQL 17 | ทุกโมดูล |
| C13 | Redis | queue/cache/lock | Redis 7 | งานเบื้องหลัง |
| C14 | Caddy | TLS, reverse proxy, HSTS | Caddy | ADM-04 |
| C15 | Oxidized (P3) | สำรองคอนฟิกเข้า Git | Oxidized | CM-01–03 |
| C16 | Gotenberg (P3) | PDF ไทยจาก HTML | Gotenberg | RPT-06/07 |
| C17 | Dead Man's Switch | ตรวจ NMS จากภายนอก | บริการภายนอก/TBD-INF-06 | NFR-08 |

### 3.1 เหตุผลที่ไม่มี component เหล่านี้

| สิ่งที่ไม่มี | เหตุผล |
|---|---|
| Time-series DB แยก (InfluxDB/Timescale) | Prometheus รับผิดชอบ time-series อยู่แล้ว และค่าสรุปเก็บใน PostgreSQL (ADR-003, ADR-004) |
| SIEM/Correlation engine ของตัวเอง | ใช้ SIEM/Wazuh เดิม อ่านผลผ่าน API (FR SM-01) |
| ระบบบัญชีผู้ใช้ของตัวเอง | ใช้ระบบเดิม อ่านสถานะ/สถิติ (FR AM-01/11) |
| Message broker อื่น (Kafka/RabbitMQ) | ปริมาณงานระดับมหาวิทยาลัยใช้ Redis/BullMQ พอ (ADR-009) |
| Kubernetes | Docker Compose + Portainer ตรงกับศูนย์ข้อมูลเดิม (ADR-001) |

---

## 4. Data Flow

### 4.1 Metrics (Performance)

```mermaid
sequenceDiagram
  participant P as Prometheus
  participant E as snmp_exporter
  participant D as Device
  participant W as Worker Jobs
  participant DB as PostgreSQL
  participant UI as Web
  loop ทุก scrape interval (default 60s, ตั้งได้ 60–300s)
    P->>E: GET /snmp?target=...&module=...
    E->>D: SNMP GET (v3 authPriv / v2c RO)
    D-->>E: ifHCInOctets, ifHighSpeed, ...
    E-->>P: metrics
  end
  P->>W: query_range (สรุปรายวัน/เดือน)
  W->>DB: upsert kpi_summary
  UI->>DB: อ่านค่าสรุป
  UI->>P: query_range (กราฟ)
```

**ข้อกำหนด:** ค่าละเอียดอยู่ใน Prometheus (retention 45 วัน); ค่าสรุป 95th/Availability รายเดือนเก็บใน PostgreSQL (≥13 เดือน)

### 4.2 Alert

```mermaid
sequenceDiagram
  participant P as Prometheus
  participant A as Alertmanager
  participant API as NMS API
  participant Q as Redis
  participant WA as Worker Alerts
  participant DB as PostgreSQL
  participant N as Notifier
  P->>A: firing/resolved
  A->>API: POST /internal/alerts (token)
  API->>Q: enqueue normalized alert
  Q->>WA: consume
  WA->>DB: dedup/upsert alert + incident link
  WA->>N: email/webhook ตามระดับ
  WA->>API: broadcast WS event
```

### 4.3 Trap / Syslog

- Trap: อุปกรณ์ → UDP 162 → `snmptrapd` (host network) → forwarder → Redis list `ingest:traps` → Worker Alerts → DB
- Syslog: อุปกรณ์ → UDP/TCP 514 → Syslog Receiver (host network) → Redis list `ingest:syslog` → Worker → DB
- ต้องตรวจ source IP กับทะเบียนอุปกรณ์; trap จากแหล่งไม่รู้จัก → quarantine + แจ้งเตือน (ไม่สร้าง Incident อัตโนมัติ)

### 4.4 Incident / Change / Report

- Incident: Alert หรือผู้ใช้ → API → `incidents` + `incident_steps` → SLA timer (worker) → ปิดงานต้องผ่าน validation → RCA job
- Change: request → approval (role Approver) → backup job → execute (manual) → test result → close
- Report: worker jobs (วันที่ 1) → query DB + Prometheus → สร้าง HTML → Gotenberg PDF / ExcelJS → เก็บ `reports` + ไฟล์

### 4.5 Config Backup (P3)

Oxidized → อุปกรณ์ (SSH/SCP) → Git commit → API อ่าน log/diff → `config_backups` + `config_diffs`

---

## 5. Network Architecture

### 5.1 ตำแหน่งในเครือข่าย

- NMS อยู่ใน **Management VLAN** (TBD-NET-03) และเข้าถึงอุปกรณ์ผ่านเครือข่ายจัดการเท่านั้น
- หน้าเว็บเปิดผ่าน Caddy เท่านั้น; ค่าเริ่มต้น **เฉพาะภายใน/VPN** (TBD-INF-03)
- Trap/Syslog ต้องรับจากอุปกรณ์โดยตรง → ต้องเปิด UDP/TCP 162/514 จากช่วง IP อุปกรณ์ที่กำหนด (Allow-list ที่ firewall)
- NMS ต้องมี NTP เดียวกับอุปกรณ์ (INT-05)

### 5.2 พอร์ตและทิศทาง

| บริการ | พอร์ต | ทิศทาง | แหล่งที่อนุญาต | หมายเหตุ |
|---|---|---|---|---|
| HTTPS | 443 | เข้า | เครือข่ายภายใน/VPN | Caddy เท่านั้นที่ผูกพอร์ต |
| HTTP | 80 | เข้า | ภายใน | redirect ไป 443 |
| SNMP Trap | 162/udp | เข้า | อุปกรณ์ (Allow-list) | host network |
| Syslog | 514/udp, 514/tcp | เข้า | อุปกรณ์ (Allow-list) | host network |
| SNMP polling | 161/udp | ออก | อุปกรณ์ | จาก snmp_exporter |
| ICMP | — | ออก | อุปกรณ์/ปลายทาง | blackbox |
| SIEM/Wazuh API | 443/tcp | ออก | SIEM | อ่านอย่างเดียว |
| Auth/Traffic API | TBD | ออก | ระบบเดิม | อ่านอย่างเดียว |
| WordPress API | 443/tcp | ออก | ระบบบริการออนไลน์ | อ่าน/เปิดรายการ |
| SMTP | 587/tcp | ออก | SMTP relay | แจ้งเตือน |
| NTP | 123/udp | ออก | NTP กลาง | เวลา |

**พอร์ตภายใน (ไม่เปิดออก host):** web 3000, api 4000, postgres 5432, redis 6379, prometheus 9090, alertmanager 9093, snmp_exporter 9116, blackbox 9115, grafana 3002, oxidized 8888, gotenberg 3000

### 5.3 โซน

| โซน | องค์ประกอบ | การเข้าถึง |
|---|---|---|
| User Zone | เบราว์เซอร์ผู้ปฏิบัติงาน | HTTPS → Caddy |
| Application Zone | web, api, worker, caddy | เฉพาะจาก Caddy/ภายใน |
| Data Zone | PostgreSQL, Redis, Prometheus, Alertmanager | เฉพาะ app/worker |
| Management Zone | snmp_exporter, blackbox, trap/syslog | ไปอุปกรณ์ผ่าน MGMT VLAN |
| External | SIEM, Auth, WordPress, SMTP, NTP, Dead Man's Switch | ผ่าน firewall เฉพาะพอร์ต |

---

## 6. Sizing และ Capacity Model

> **ห้ามใช้ตัวเลขตัวอย่างเป็นข้อเท็จจริง** — ทุกค่าต่อไปนี้เป็นสูตรและตัวอย่างสมมติเพื่อสาธิตวิธีคำนวณ

ตัวแปร: `D` = จำนวนอุปกรณ์, `I` = จำนวน interface ต่ออุปกรณ์โดยเฉลี่ย, `K` = จำนวน metric ต่อ interface, `S` = scrape interval (วินาที)

| รายการ | สูตร | ตัวอย่างสมมติ (D=300, I=24, K=6, S=60) |
|---|---|---|
| จำนวน series โดยประมาณ | D × I × K | 43,200 series |
| Samples/วินาที | series ÷ S | 720 samples/s |
| Prometheus disk/วัน | samples/s × 86400 × ~1.5 B | ~93 MB/วัน |
| Prometheus disk 45 วัน | × 45 + WAL/overhead ~30% | ~5.5 GB |
| PostgreSQL สรุป 95th | D × I × 13 เดือน × 2 ทิศ × ~100 B | ~200 MB |
| Trap/Syslog | ขึ้นกับอุปกรณ์ (วัดจริงใน Test) | ต้องวัด |

**สรุปสเปกขั้นต่ำ (ต้องยืนยันด้วย TBD-INF-02):** CPU 8 vCPU · RAM 16 GB · Disk SSD 200 GB (OS+DB+Prometheus+backup buffer) — **เป็นข้อเสนอเบื้องต้น ไม่ใช่ข้อกำหนด**

**จุดที่ต้องวัดจริงใน Test Environment:** จำนวน series จริง, อัตรา trap/syslog, เวลา query 95th, เวลา render PDF, เวลา backup

---

## 7. FR → Component → Data → API (สรุปตามโมดูล)

| โมดูล | Component หลัก | ตารางหลัก | API กลุ่ม | หน้าจอ |
|---|---|---|---|---|
| INV | API, Prometheus (sysinfo) | devices, interfaces, links | `/devices`, `/discovery` | devices |
| FM | Prometheus, Alertmanager, Worker Alerts, API | alerts, incidents, incident_steps | `/alerts`, `/incidents` | incidents, alerts |
| PM | Prometheus, Worker Jobs, API | kpi_summary | `/performance`, `/kpi` | performance, kpi |
| CM | API, Worker Jobs, Oxidized (P3) | changes, change_steps, config_backups, ip_*, vlans | `/changes`, `/ipam` | changes, ipam |
| AM | API (adapter), Worker Jobs | traffic_index, legal_* | `/accounting`, `/traffic` | accounting, traffic |
| SM | API (adapter), Worker Alerts | security_events, vulnerabilities | `/security` | security |
| ALR | Worker Alerts, API | alert_rules, alerts | `/rules` | rules |
| CHK | Worker Jobs, API | checklists, checklist_runs, routine_* | `/checklist`, `/routines` | checklist, routines |
| DSH | Web, API, WS | (อ่านรวม) | `/dashboard` | dashboard |
| TOP | API, Web | devices, links | `/topology` | topology |
| RPT | Worker Jobs, Gotenberg, API | reports, report_kpis | `/reports` | reports |
| INT | API adapters, Worker Jobs | integrations, sync_jobs | `/admin/integrations` | settings |
| ADM | API, Caddy, DB | users, roles, audit_logs, settings | `/auth`, `/admin` | admin |

---

## 8. ลำดับการพัฒนา (Development Sequence)

| ลำดับ | ชิ้นงาน | เหตุผล |
|---|---|---|
| 1 | Platform: compose, Caddy, PostgreSQL, Redis, migration, auth/RBAC/audit | ทุกอย่างต้องพึ่ง |
| 2 | Inventory + Discovery (allow-list) + Device Profile | ข้อมูลตั้งต้นให้ทุกโมดูล |
| 3 | Metrics pipeline (exporter/Prometheus) + Dashboard + Device Detail | มูลค่าแรกที่ผู้ใช้เห็น |
| 4 | Alert Engine + Incident workflow + SLA | หัวใจ Fault |
| 5 | Topology + Performance/Analysis | วิเคราะห์และวางแผน |
| 6 | Checklist + Routines + Calendar | งานประจำ |
| 7 | Config Backup + Change workflow + IPAM/VLAN | Configuration |
| 8 | Accounting adapter + Traffic/Legal | กฎหมาย |
| 9 | Security adapter + Vulnerability | Security |
| 10 | Reports/KPI + PDF/Excel | งวดงานรายงาน |
| 11 | Hardening: HA path, retention, load test, security test | ก่อน Go-Live |

> แต่ละชิ้นต้องมี หน้าจอ + API + DB + สิทธิ์ + Audit + Test ครบ (Definition of Done)

---

## 9. ความเสี่ยงและผลกระทบจาก TBD

| ความเสี่ยง | ผลกระทบ | มาตรการ |
|---|---|---|
| TBD-NET-02 ยังไม่ทราบจำนวนอุปกรณ์ | sizing คลาดเคลื่อน | ออกแบบตามสูตร + วัดใน Test + เผื่อ 30% |
| TBD-DEV-02 อุปกรณ์บางรุ่นเป็น v2c | ความปลอดภัย/ข้อมูลไม่ครบ | Device Profile แยก + รายงาน v2c + จำกัดแหล่ง |
| TBD-INT-07 ไม่มี Prometheus เดิม | ต้องติดตั้งชุด bundled | compose profile `bundled-monitoring` |
| TBD-INT-01/03 ไม่มี API ของระบบเดิม | ทำ adapter ไม่ได้ | ใช้ import/manual + ระบุใน UI ว่า "รอเชื่อม" |
| Trap/Syslog ปริมาณสูง | worker ล้น | queue + backpressure + sampling alert + วัดจริง |
| ข้อมูลจราจรอยู่นอก NMS | ตรวจ 90 วันไม่ได้ | อ่านจาก API/ไฟล์ที่เดิม + บันทึกผลตรวจ |

---

## 10. เกณฑ์ตรวจรับ Phase 2

- [ ] Component/data flow ครบและอธิบายเหตุผลของการไม่มี technology ซ้ำ
- [ ] Network/ports/zones ระบุทิศทางและแหล่งที่อนุญาต
- [ ] ERD + นิยามตารางหลัก + retention/index/constraint (`02-database-design.md`)
- [ ] API ครอบทุก FR ที่ต้องมี endpoint + สิทธิ์ + error model (`03-api-specification.md`)
- [ ] Threat model + RBAC matrix + secret/audit/PDPA (`04-security-architecture.md`)
- [ ] Deployment/backup/HA/self-monitoring (`05-deployment-architecture.md`)
- [ ] ADR ครบทุกการตัดสินใจสำคัญ (`06-decisions-phase2.md`)
- [ ] PoC ผลจริงหรือแผนลดความเสี่ยง (`07-poc-results.md`)
- [ ] FR ทุกข้อมีที่อยู่ในสถาปัตยกรรม (ตาราง §7 + traceability)
