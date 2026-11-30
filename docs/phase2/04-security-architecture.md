# MCRU-NMS — Security Architecture (Phase 2)

| รายการ | ค่า |
|---|---|
| ขอบเขต | ความมั่นคงปลอดภัยของระบบ NMS และข้อมูลที่ระบบถือครอง |
| สถานะ | **เสร็จ — รออนุมัติ Gate 2** |
| อ้างอิง | คู่มือ 3.1.1, 3.3 ข้อ 4–7, 4.4; `02-database-design.md`; `03-api-specification.md` |
| FR | ADM-01–11, AM-02–10, SM-01–12, NFR-01–03/06/08 |

---

## 1. ทรัพย์สินและชั้นความลับ

| ทรัพย์สิน | ชั้น | เจ้าของ | ผลกระทบหากรั่ว/เสียหาย |
|---|---|---|---|
| Credential อุปกรณ์ (SNMPv3, v2c, SSH) | ลับที่สุด | ผู้ดูแลระบบ | ถูกยึดอุปกรณ์/เปลี่ยนแปลงคอนฟิก |
| Master key / secret ของระบบ | ลับที่สุด | ผู้ดูแลระบบ | ถอดรหัส credential ทั้งหมด |
| ข้อมูลจราจร (User/IP/MAC/เวลา) | **ข้อมูลส่วนบุคคล** | Security Admin | ผิด PDPA/พ.ร.บ.คอมพิวเตอร์ฯ |
| หลักฐานเหตุการณ์ความปลอดภัย | ลับ | Security Admin | เสียพยานหลักฐาน |
| Audit Log | ลับ | Auditor | ตรวจย้อนหลังไม่ได้ |
| ทะเบียนอุปกรณ์/IP/VLAN | ภายใน | Network Admin | ถูกโจมตีเป็นเป้าหมาย |
| Incident/Change | ภายใน | ผู้ปฏิบัติงาน | กระทบการดำเนินงาน |
| รายงาน/ตัวชี้วัด | ภายใน/เผยแพร่บางส่วน | ผู้บริหาร | ข้อมูลอ่อนไหว |

> **ไม่ถือครอง:** เนื้อหาการสื่อสาร, รหัสผ่านผู้ใช้บริการ, ข้อมูลด้านสุขภาพ/ศาสนา ฯลฯ

---

## 2. Trust Zones

```mermaid
flowchart TB
  subgraph U[User Zone]
    B[เบราว์เซอร์ผู้ปฏิบัติงาน]
  end
  subgraph A[Application Zone]
    CA[Caddy]
    W[Next.js]
    API[Elysia API]
    WK[Workers]
  end
  subgraph D[Data Zone]
    PG[(PostgreSQL)]
    RD[(Redis)]
    PR[Prometheus]
    AM[Alertmanager]
  end
  subgraph M[Management Zone]
    SE[snmp_exporter]
    BE[blackbox]
    TD[snmptrapd]
    SL[Syslog]
    OX[Oxidized P3]
  end
  subgraph X[External]
    SIEM[SIEM/Wazuh]
    AUTH[Auth/Traffic]
    SD[WordPress]
    SMTP[SMTP]
    DMS[Dead Man's Switch]
  end
  B -->|443| CA --> W
  CA --> API
  API --> PG
  API --> RD
  WK --> PG
  WK --> RD
  PR --> SE
  SE -->|161| N[อุปกรณ์]
  BE -->|ICMP| N
  N -->|162/514| TD
  N -->|514| SL
  TD --> RD
  SL --> RD
  PR --> AM --> API
  API -->|443| SIEM
  API -->|443| AUTH
  API -->|443| SD
  WK -->|587| SMTP
  DMS -.->|ตรวจ| CA
```

**กติกาโซน:** Data Zone ไม่มีพอร์ตออก host; Management Zone เข้าอุปกรณ์ได้เฉพาะพอร์ตจัดการ; External อนุญาตเฉพาะพอร์ตที่ระบุและทิศทางออก

---

## 3. ช่องทางและพอร์ต (มุมมองความปลอดภัย)

| เส้นทาง | พอร์ต | การควบคุม |
|---|---|---|
| ผู้ใช้ → Caddy | 443 | TLS 1.2+, HSTS, WAF เบื้องต้น (rate limit, ขนาด request) |
| Caddy → web/api | 3000/4000 | internal network only |
| API → PostgreSQL | 5432 | password จาก secret, TLS ถ้าแยกเครื่อง |
| API/Worker → Redis | 6379 | requirepass, ไม่ผูก host, ยกเว้น bridge สำหรับ ingest |
| Prometheus → exporter | 9115/9116 | internal network |
| exporter → อุปกรณ์ | 161/udp | SNMPv3 authPriv; v2c read-only + ACL แหล่ง |
| อุปกรณ์ → trap/syslog | 162/514 | host network + firewall allow-list + source validation |
| API → SIEM/Wazuh/Auth/WordPress | 443 | TLS + API key อ่านอย่างเดียว |
| Worker → SMTP | 587 | TLS + credential |
| Dead Man's Switch → NMS | 443 | endpoint health แบบอ่านเท่านั้น |

---

## 4. Identity และ Authentication

| มาตรการ | ข้อกำหนด |
|---|---|
| รหัสผ่าน | Argon2id (memory ≥ 64 MB, iterations ≥ 3) หรือ bcrypt cost ≥ 12 |
| นโยบาย | ≥ 12 ตัวอักษร, ตรวจรหัสอ่อน, ห้ามใช้ซ้ำ 5 ครั้งล่าสุด, เปลี่ยนครั้งแรกเมื่อได้รับบัญชี |
| MFA | TOTP บังคับสำหรับ Super/Network/Security Admin; แนะนำสำหรับทุกคน |
| ล็อก | ผิด 5 ครั้งใน 15 นาที → ล็อก 15 นาที + Audit + แจ้งผู้ดูแล |
| Session | อายุ 8 ชม. (จำกัด) / 30 นาที idle timeout; หมุน session id เมื่อล็อกอิน; revoke ได้ |
| Cookie | `HttpOnly`, `Secure`, `SameSite=Lax`, `__Host-` prefix |
| CSRF | double-submit token ทุก mutation (header `X-CSRF-Token`) |
| SSO | TBD-INT-09 — ถ้ามี AD/LDAP ใช้ได้ แต่ต้องคง MFA/local break-glass |
| Break-glass | บัญชีฉุกเฉิน 1 บัญชี เก็บรหัสใน sealed envelope + Audit ทุกใช้ |

---

## 5. Authorization (RBAC + SoD)

### 5.1 ความสามารถ (Capabilities)

`dashboard.read`, `inventory.read/write`, `discovery.write`, `topology.read/write/read_ip`, `alert.read/ack/write`, `alert_rule.read/propose/approve`, `incident.read/write/close`, `rca.write/review`, `change.read/write/approve/close`, `config.read/write`, `ipam.read/write`, `performance.read`, `kpi.read/write`, `report.read/write/acknowledge`, `checklist.read/write`, `accounting.read`, `traffic.read`, `legal.manage/approve`, `security.read/write`, `user.manage`, `role.manage`, `audit.read/verify`, `settings.manage`, `oncall.manage`, `calendar.write`

### 5.2 Matrix (R = อ่าน, W = เขียน, A = อนุมัติ, — = ไม่มี)

| Capability | Super | Net Admin | Sec Admin | Operator | Management | Approver |
|---|---|---|---|---|---|---|
| dashboard.read | R | R | R | R | R | R |
| inventory.read | R | R | R | R | R | R |
| inventory.write / discovery.write | W | W | — | — | — | — |
| topology.read / read_ip | R | R | R | R | R | R |
| topology.write | W | W | — | — | — | — |
| alert.read / ack | R/W | R/W | R/W | R/W | R | R |
| alert_rule.read | R | R | R | R | R | R |
| alert_rule.propose | W | W | — | — | — | — |
| alert_rule.approve | A | — | — | — | — | A |
| incident.read | R | R | R | R | R | R |
| incident.write / close | W | W | — | W | — | — |
| rca.write | W | W | — | — | — | — |
| rca.review | A | A | — | — | — | A |
| change.read | R | R | R | R | R | R |
| change.write / close | W | W | — | — | — | — |
| change.approve | A | — | — | — | — | A |
| config.read / write | R/W | R/W | — | — | — | — |
| ipam.read / write | R/W | R/W | R | R | R | R |
| performance.read | R | R | R | R | R | R |
| kpi.read / write | R/W | R/W | — | — | R | R |
| report.read | R | R | R | R | R | R |
| report.write | W | W | — | — | — | — |
| report.acknowledge | A | — | — | — | A | A |
| checklist.read / write | R/W | R/W | R | R/W | R | R |
| accounting.read | R | — | R | — | — | — |
| traffic.read | R | — | R | — | — | — |
| legal.manage | W | — | W | — | — | — |
| legal.approve | A | — | — | — | — | A |
| security.read / write | R/W | — | R/W | — | R | R |
| user.manage / role.manage | W | — | — | — | — | — |
| audit.read / verify | R/A | — | — | — | — | — |
| settings.manage / oncall.manage / calendar.write | W | — | — | — | — | — |

### 5.3 Separation of Duties (บังคับที่ API + DB)

1. `changes.requester_id ≠ changes.approved_by` (CHECK)
2. `alert_rules.proposed_by ≠ approved_by` (trigger/CHECK)
3. `legal_requests.approved_by ≠ created_by` (เว้นแต่ผู้บริหารอนุมัติเป็นลายลักษณ์อักษร + Audit)
4. ผู้ปิด Incident ต้องไม่ใช่ผู้แจ้งในกรณีที่ผู้แจ้งเป็นผู้ปฏิบัติงานเอง (ยกเว้นมี reviewer)
5. Audit Log: ผู้อ่านไม่ใช่ผู้เขียน (role Auditor อ่านได้อย่างเดียว)

---

## 6. Audit และความสมบูรณ์

| มาตรการ | รายละเอียด |
|---|---|
| โครงสร้าง | `audit_logs(seq, prev_hash, hash, actor, action, entity, before, after, reason, ip, ua, created_at)` |
| Hash | `sha256(prev_hash, seq, actor, action, entity, before, after, created_at)` |
| Append-only | REVOKE UPDATE/DELETE จาก role แอป + trigger ปฏิเสธ |
| Anchor | `audit_anchors` เก็บ root hash รายวัน + ส่งออกไฟล์ภายนอก (ถ้าอนุมัติ) |
| ตรวจ | Worker ตรวจ chain ทุกวัน; ปุ่มตรวจในหน้าจอ; แจ้งเตือนเมื่อขาด |
| การเข้าถึง | การอ่าน Audit เองถูกบันทึก; export ต้องมีเหตุผล |
| เก็บ | 3 ปี (TBD-ORG-05) |

**เหตุการณ์ที่ต้อง Audit (ขั้นต่ำ):** ล็อกอิน/ล้มเหลว/ล็อก, สร้าง/แก้/ลบผู้ใช้และสิทธิ์, เปลี่ยนเกณฑ์/อนุมัติ, เปิด/ปิด/แก้ Incident, อนุมัติ Change, สั่ง backup, ดู/ค้น/ส่งออกข้อมูลจราจร, ดู/ส่งออก Audit, เปลี่ยน settings/integrations, รีเซ็ต MFA, ใช้ break-glass

---

## 7. Secret Management

1. **Master key** มาจาก Docker secret (`nms_master_key`) เก็บนอก repo; ใช้ AES-256-GCM เข้ารหัส credential
2. ตาราง `device_credentials` เก็บเฉพาะ `secret_id`, `ciphertext`, `nonce`, `key_version` — ไม่เก็บ plaintext
3. **SNMP credential สำหรับ exporter**: worker ถอดรหัสเป็นไฟล์ `snmp-auth.yml` บน tmpfs (0700, uid เดียวกับ exporter) และลบเมื่อไม่ใช้ — ห้ามเขียนลงดิสก์ถาวร/ห้าม log
4. **SSH key/รหัสผ่าน** สำหรับ Oxidized เก็บใน secret store และ mount แบบ read-only
5. **API keys** (SIEM/WordPress) เข้ารหัสใน DB หรือ secret file; แสดงเฉพาะชื่อ
6. **Rotate**: master key ทุกปีหรือเมื่อสงสัยรั่ว; credential อุปกรณ์ตามนโยบาย; บันทึกประวัติ
7. **ห้าม**: secret ใน Git, log, error message, URL, screenshot; ตรวจด้วย secret scanning ใน CI

---

## 8. Data Protection และ PDPA

| ประเด็น | มาตรการ |
|---|---|
| Data minimization | เก็บเฉพาะ User/IP/MAC/เวลา/ปริมาณ ตามประกาศฯ; ไม่เก็บเนื้อหา |
| Purpose limitation | ใช้เพื่อปฏิบัติหน้าที่/กฎหมาย; การใช้อื่นต้องมีฐานทางกฎหมายและอนุมัติ |
| Access control | `traffic.read` เฉพาะ Security Admin/Super + Audit ทุกครั้ง |
| Retention | ข้อมูลจราจร ≥ 90 วัน (และไม่เกินความจำเป็นตามนโยบาย); Legal Hold ตามคำสั่ง |
| Integrity | Hash รายไฟล์/รายวัน + ตรวจ |
| Transparency | แจ้งในประกาศความเป็นส่วนตัวของมหาวิทยาลัย (อ้าง 3.1.2 ข้อ 4) |
| RoPA | จัดทำบันทึกกิจกรรมการประมวลผลก่อน Go-Live (TBD-ORG-09) |
| DPO | เหตุที่เกี่ยวกับข้อมูลส่วนบุคคล → แจ้ง DPO ภายในกรอบเวลา |
| Data subject request | ใช้ workflow กลางของมหาวิทยาลัย (ไม่อยู่ใน NMS โดยตรง) |
| Cross-border | ตรวจ TBD-LEGAL-03 ก่อนใช้ cloud ใด ๆ |

---

## 9. กฎหมาย ↔ การควบคุมในระบบ

| กฎหมาย/ประกาศ | ข้อกำหนด | การควบคุม | FR |
|---|---|---|---|
| พ.ร.บ.คอมพิวเตอร์ฯ + ฉบับ 2 | เก็บข้อมูลจราจร, ไม่ให้ความร่วมมือกระทำผิด | retention 90 วัน + integrity + access control | AM-03, NFR-03 |
| ประกาศกระทรวง 2564 | ≥ 90 วัน; ขยาย ≤ 6 เดือน/ครั้ง รวม ≤ 2 ปี | Legal Hold + วันสิ้นสุด + ไม่ลบก่อนกำหนด | AM-05 |
| พ.ร.บ.ไซเบอร์ฯ | ป้องกัน/รับมือ/รายงานเหตุ | Security workflow + ธงรายงาน + 24 ชม. | SM-04/05 |
| พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคลฯ | เก็บใช้เปิดเผยเท่าที่จำเป็น + มาตรการความปลอดภัย | RBAC, audit, minimization, DPO | NFR-06, AM-09 |
| พระราชบัญญัติจัดซื้อจัดจ้างฯ | สเปกไม่เจาะยี่ห้อ | ข้อมูลประกอบสเปก + มาตรฐานเปิด | RPT-09 |
| ระเบียบมหาวิทยาลัย | ความมั่นคงปลอดภัยสารสนเทศ | นโยบาย + การควบคุมตามเอกสารนี้ | ADM-* |

---

## 10. Threat Model (STRIDE)

| # | องค์ประกอบ | ภัยคุกคาม | ผลกระทบ | มาตรการ |
|---|---|---|---|---|
| T-01 | Caddy/TLS | Downgrade/MITM | ขโมย session | TLS1.2+, HSTS, cipher ที่ปลอดภัย, cert rotation |
| T-02 | Web | XSS ผ่านหมายเหตุ/ชื่ออุปกรณ์ | ขโมย session/CSRF | Output encoding, CSP, sanitize, httpOnly |
| T-03 | Web/API | CSRF | กระทำการแทนผู้ใช้ | double-submit token, SameSite |
| T-04 | API | IDOR (ดู Incident/ข้อมูลจราจรของคนอื่น) | ข้อมูลรั่ว | ตรวจสิทธิ์ทุก object + row-level filter |
| T-05 | API | SQLi ผ่าน filter/sort | ข้อมูลเสียหาย | Prisma parameterized + allow-list sort fields |
| T-06 | API | Mass assignment | แก้ field ต้องห้าม | DTO schema validation (Elysia t.*) |
| T-07 | API | Brute force/credential stuffing | ยึดบัญชี | rate limit, lockout, MFA, Audit |
| T-08 | API | SSRF ผ่าน integration URL | เข้าถึง internal | allow-list scheme/host, block metadata IP |
| T-09 | snmp_exporter | Credential leak (snmp.yml) | ยึดอุปกรณ์ | tmpfs 0700, uid isolation, ไม่ log |
| T-10 | Prometheus | Target injection/SSRF | สแกนภายใน | target มาจาก DB เท่านั้น, validate |
| T-11 | Trap/Syslog | Spoofing/flood | แจ้งเตือนหลอก/ล้น | source allow-list, rate limit, queue backpressure |
| T-12 | Redis | เข้าถึงไม่ได้ตั้งรหัส | แก้คิว/ข้อมูล | requirepass, ไม่ผูก host, network isolation |
| T-13 | PostgreSQL | ขโมย credential/backup | ข้อมูลรั่ว | secret, least privilege, backup encryption |
| T-14 | Oxidized | เก็บรหัสอุปกรณ์ผิดที่ | ยึดอุปกรณ์ | secret file, read-only, Git เฉพาะคอนฟิก |
| T-15 | Gotenberg | SSRF/อ่านไฟล์ | ข้อมูลรั่ว | ไม่รับ URL ภายนอก, sandbox, network isolation |
| T-16 | Audit | ลบ/แก้ log | ปกปิดร่องรอย | append-only, hash chain, anchor ภายนอก |
| T-17 | Supply chain | แพ็กเกจ compromised | RCE | lockfile, audit, SBOM, อัปเดตเป็นรอบ |
| T-18 | Backup | ไฟล์หลุด/กู้ไม่ได้ | ข้อมูลรั่ว/ระบบล่ม | encryption, access control, test restore |
| T-19 | Insider | ใช้สิทธิ์เกิน | ข้อมูลรั่ว | least privilege, SoD, Audit, break-glass |
| T-20 | NMS ล่ม | เฝ้าระวังขาด | เหตุไม่ถูกตรวจ | Dead Man's Switch, HA path |

---

## 11. Application Security Controls

- **Input:** schema validation ทุก endpoint, จำกัดขนาด body, ปฏิเสธ field แปลกปลอม
- **Output:** escape ตาม context; JSON เท่านั้น; ไม่ส่ง stack trace
- **Headers:** CSP, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy
- **Upload (หลักฐาน):** allow-list ชนิด, จำกัดขนาด, เก็บนอก webroot, ตรวจ magic bytes, ตั้งชื่อใหม่
- **Rate limit:** login, export, report generation, search
- **Dependency:** lockfile, `bun audit`/`npm audit` ใน CI, อัปเดตความปลอดภัยภายใน 7 วัน
- **Error:** Problem Details โดยไม่เปิดเผย internal path/SQL
- **Logging:** structured, redact secret/PII, ไม่ log token/cookie

---

## 12. Container และ Host Hardening

- non-root, `read_only: true` (ยกเว้น volume ที่ต้องเขียน), `cap_drop: ALL`, `no-new-privileges`
- ไม่ mount Docker socket; ไม่ใช้ privileged
- จำกัด CPU/RAM ต่อ service; logging driver จำกัดขนาด
- PostgreSQL/Redis ไม่ผูก host (ยกเว้น Redis bridge สำหรับ ingest)
- อัปเดต base image เป็นรอบ; สแกน image (Trivy/Grype) ก่อน deploy
- SSH เข้า host: key only, จำกัด IP, ไม่ใช้ root login

---

## 13. แผนทดสอบความปลอดภัย

| ID | การทดสอบ | เกณฑ์ผ่าน |
|---|---|---|
| ST-01 | Login brute force/lockout | ล็อกตามนโยบาย + Audit |
| ST-02 | Session fixation/rotation | session ใหม่เมื่อล็อกอิน, revoke ได้ |
| ST-03 | CSRF | mutation โดยไม่มี token ถูกปฏิเสธ |
| ST-04 | IDOR: Incident/Change/Traffic/Audit | ผู้ไม่มีสิทธิ์ได้ 403 ทุกจุด |
| ST-05 | SoD: อนุมัติตัวเอง | ถูกปฏิเสธทั้ง API และ DB |
| ST-06 | SQLi/injection ผ่าน filter/sort | ไม่เกิด error SQL/ไม่รั่วข้อมูล |
| ST-07 | XSS ในหมายเหตุ/ชื่ออุปกรณ์ | ไม่ execute, CSP ทำงาน |
| ST-08 | SSRF ผ่าน integration/test URL | host ภายนอก/metadata ถูกบล็อก |
| ST-09 | Secret leakage | ไม่พบ secret ใน response/log/repo |
| ST-10 | Audit tamper | แก้ DB โดยตรงแล้วตรวจพบ; API แก้ไม่ได้ |
| ST-11 | Rate limit/headers/TLS | ตามเกณฑ์ |
| ST-12 | Container scan/dependency | ไม่มีช่องโหว่ระดับ critical ที่ยังไม่แก้ |
| ST-13 | Backup access/restore | เฉพาะผู้มีสิทธิ์; กู้คืนผ่าน |
| ST-14 | Trap/Syslog spoof | แหล่งไม่อยู่ allow-list ถูกทิ้ง/กัก |

---

## 14. การตอบสนองเมื่อ NMS เองถูกบุกรุก

1. ตัดการเข้าถึง (revoke sessions, rotate master key ถ้าจำเป็น)
2. เก็บหลักฐาน (Audit chain, logs, snapshot) ก่อนแก้ไข — ห้ามลบ
3. ประเมินขอบเขต (credential อุปกรณ์รั่วหรือไม่ → rotate ทั้งหมด)
4. แจ้งหัวหน้างาน/ผู้บริหาร/DPO/หน่วยงานตามกฎหมาย (ภายใน 24 ชม.)
5. กู้คืนจาก backup ที่ตรวจสอบแล้ว + เฝ้าระวังเข้มข้น
6. ทบทวนบทเรียนภายใน 7 วัน + ปรับเกณฑ์/สิทธิ์

---

## 15. ความเสี่ยงคงเหลือและ TBD

| ความเสี่ยง | สถานะ | มาตรการ |
|---|---|---|
| ยังไม่ทราบผลิตภัณฑ์ Auth/SIEM (TBD-INT-01/04) | เปิด | ออกแบบ adapter แบบอ่านอย่างเดียว + ทดสอบใน lab |
| ไม่มี HA เต็มรูปแบบในระยะแรก | เปิด | Dead Man's Switch + backup/RTO (TBD-INF-07) |
| ผู้ปฏิบัติงานมีจำกัด (5.1) | เปิด | Automation + on-call + คู่มือ |
| อุปกรณ์เก่าอาจเป็น v2c | เปิด | Read-only + ACL + รายงาน posture (SM-09) |
| ที่ตั้งข้อมูล/การเข้ารหัส (TBD-LEGAL-03) | เปิด | ยืนยันก่อน Go-Live |

---

## 16. เกณฑ์ตรวจรับ Phase 2 (Security)

- [ ] ทรัพย์สิน/โซน/พอร์ตครบและสอดคล้อง deployment
- [ ] RBAC matrix + SoD บังคับที่ API และ DB
- [ ] Secret lifecycle ครบ (สร้าง/ใช้/หมุน/ลบ) และไม่รั่ว
- [ ] Audit chain + anchor + การตรวจ
- [ ] PDPA/กฎหมายมีมาตรการรองรับครบ
- [ ] Threat model ครอบองค์ประกอบหลักและมีมาตรการ
- [ ] แผนทดสอบความปลอดภัยพร้อมเกณฑ์ผ่าน
