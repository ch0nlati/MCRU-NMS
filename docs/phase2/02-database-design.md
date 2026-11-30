# MCRU-NMS — Database Design (Phase 2)

| รายการ | ค่า |
|---|---|
| ฐานข้อมูล | PostgreSQL 17 (ADR-004) |
| ORM | Prisma + SQL migration สำหรับส่วนที่ ORM ทำไม่ได้ (ADR-018) |
| สถานะ | **เสร็จ — รออนุมัติ Gate 2** |
| อ้างอิง | `01-system-architecture.md`, `docs/phase1/01-requirement-specification.md` |

---

## 1. หลักการออกแบบ

1. **เวลา:** เก็บ `timestamptz` เป็น UTC ทั้งหมด แสดงผลเป็น Asia/Bangkok (UTC+7) ที่ชั้น UI (NFR-07)
2. **รหัส:** ใช้ `uuid` (gen_random_uuid) สำหรับ entity หลัก; ตาราง log บางตารางใช้ bigserial
3. **ทุกตารางที่แก้ไขได้** มี `created_at`, `updated_at`, `created_by`, `updated_by`
4. **ทุกตารางที่ต้องตรวจย้อนหลัง** มี `version` (optimistic lock) และห้ามลบแบบ hard delete (ใช้ `status`/`retired_at`)
5. **สถานะเป็น enum** ที่ฐานข้อมูล (ไม่ใช่ string อิสระ) เพื่อกันค่าผิด
6. **ไม่เก็บ payload ของการสื่อสาร** — ไม่มีคอลัมน์เนื้อหาในทุกตาราง (AM-10)
7. **ข้อมูลส่วนบุคคล** ระบุใน §8 และจำกัดสิทธิ์/บันทึกการเข้าถึง
8. **เงิน/ตัวเลข:** ใช้ `numeric` สำหรับค่าที่ต้องแม่นยำ; metric ใช้ `double precision`

---

## 2. ER Diagram (แกนหลัก)

```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  ROLES ||--o{ USER_ROLES : grants
  ROLES ||--o{ ROLE_PERMISSIONS : has
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : in
  USERS ||--o{ SESSIONS : opens
  LOCATIONS ||--o{ DEVICES : contains
  GROUPS ||--o{ DEVICES : groups
  DEVICES ||--o{ INTERFACES : has
  DEVICES ||--o{ LINKS : source
  DEVICES ||--o{ LINKS : target
  DEVICES ||--o{ ALERTS : raises
  ALERTS }o--|| ALERT_RULES : follows
  ALERTS }o--o| INCIDENTS : links
  INCIDENTS ||--o{ INCIDENT_STEPS : has
  DEVICES ||--o{ CHANGES : changes
  CHANGES ||--o{ CHANGE_STEPS : has
  CHANGES ||--o{ CONFIG_BACKUPS : backs_up
  DEVICES ||--o{ CONFIG_BACKUPS : has
  IP_SUBNETS ||--o{ IP_ADDRESSES : contains
  VLANS ||--o{ IP_SUBNETS : segments
  DEVICES ||--o{ KPI_SUMMARY : measures
  INCIDENTS ||--o{ REPORTS_KPI : counts
  USERS ||--o{ AUDIT_LOGS : acts
  SECURITY_EVENTS }o--o| SECURITY_INCIDENTS : escalates
  LEGAL_REQUESTS ||--o{ LEGAL_HOLDS : holds
```

> แผนภาพย่อเพื่อสื่อความสัมพันธ์หลัก — ตารางทั้งหมดอยู่ใน §3

---

## 3. ทะเบียนตาราง

### 3.1 Auth / Admin

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `users` | บัญชีผู้ใช้ NMS | id, username, email, full_name, password_hash, is_active, mfa_enabled, last_login_at | unique(username/email) |
| `roles` | 5 บทบาท + Approver | id, code, name_th, is_system | code unique |
| `permissions` | สิทธิ์ย่อย | id, code, description_th | code unique |
| `user_roles` | ผู้ใช้ ↔ บทบาท | user_id, role_id, granted_by, granted_at | PK คู่ |
| `role_permissions` | บทบาท ↔ สิทธิ์ | role_id, permission_id | PK คู่ |
| `sessions` | เซสชัน | id, user_id, token_hash, ip, user_agent, expires_at, revoked_at | token ไม่เก็บดิบ |
| `mfa_secrets` | TOTP secret (เข้ารหัส) | user_id, secret_ciphertext, nonce, key_version, confirmed_at | เข้ารหัส envelope |
| `settings` | ค่าตั้งระบบ | key, value_json, updated_by, updated_at | key unique |
| `integrations` | ระบบภายนอก | id, kind, name, base_url, credential_id, status, last_check_at | kind enum |
| `notification_channels` | ช่องทางแจ้ง | id, kind, name, config_json (ไม่เก็บ secret ดิบ), min_severity, is_active | — |
| `oncall_shifts` | ตารางเวร | id, user_id, starts_at, ends_at, note | ช่วงเวลาชนกันตรวจด้วย exclusion constraint ได้ |

### 3.2 Inventory / Topology

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `locations` | อาคาร/ชั้น/ห้อง/ตู้ | id, parent_id, kind, name_th, code | tree |
| `groups` | กลุ่มพื้นที่/หน่วยงาน | id, kind (area/org), name_th | — |
| `devices` | ทะเบียนอุปกรณ์ | id, name, type, vendor, model, serial, mgmt_ip, location_id, group_id, layer, parent_id, status, origin, verified_at, retired_at, warranty_end, support_end, firmware_version, version | origin enum, unique(mgmt_ip) |
| `device_credentials` | Credential อ้างอิง | id, device_id, kind (snmp_v3/snmp_v2c/ssh), secret_id, key_version, is_active | **ไม่เก็บ secret** เก็บเฉพาะ id |
| `interfaces` | พอร์ต | id, device_id, if_index, if_name, if_alias, if_high_speed_mbps, if_speed_bps, admin_status, oper_status, last_change_at | unique(device_id, if_index) |
| `links` | ลิงก์/ความสัมพันธ์ | id, source_device_id, source_interface_id, target_device_id, target_interface_id, discovery (lldp/cdp/manual), verified, verified_by | unique คู่พอร์ต |
| `device_groups` | อุปกรณ์ ↔ กลุ่ม (many-to-many) | device_id, group_id | PK คู่ |
| `vendor_contracts` | ประกัน/สัญญา | id, device_id, contract_no, vendor, starts_at, ends_at, support_end | — |

### 3.3 Fault / Alert

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `alert_rules` | เกณฑ์แจ้งเตือน | id, name, metric, operator, threshold, duration_sec, scope_json, severity, channels_json, status, proposed_by, approved_by, approved_at, version | status enum |
| `alerts` | เหตุการณ์แจ้งเตือน | id, rule_id, device_id, interface_id, severity, state, value, message, fingerprint, started_at, acked_at, acked_by, closed_at, suppressed_reason | fingerprint unique ขณะเปิด |
| `incidents` | เหตุขัดข้อง | id, no, kind, severity, status, channel, reporter, department, location_text, device_id, interface_id, symptom, impact_scope, cause, resolution, vendor_ref, started_at, detected_by_nms, resolved_at, closed_at, downtime_minutes, preventive_action, operator_id, reviewer_id, version | no unique |
| `incident_steps` | เวลาแต่ละขั้น | id, incident_id, step_no, step_code, started_at, ended_at, actor_id, note | unique(incident_id, step_no) |
| `incident_alerts` | Incident ↔ Alert | incident_id, alert_id | PK คู่ |
| `rca_reports` | RCA | id, incident_id, due_at, root_cause, method (5whys/osi), actions_json, completed_at, approved_by | — |

### 3.4 Configuration

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `changes` | คำขอเปลี่ยนแปลง | id, no, requester_id, department, device_id, description, reason, impact_json, risk, window_start, window_end, rollback_plan, backup_id, notice_sent_at, status, approved_by, approved_at, executed_start, executed_end, test_result, registry_updated, version | no unique |
| `change_steps` | เวลาแต่ละขั้น | id, change_id, step_no, started_at, ended_at, actor_id, note | unique(change_id, step_no) |
| `config_backups` | ไฟล์สำรอง | id, device_id, captured_at, filename, sha256, size_bytes, source (oxidized/manual), commit_ref | unique(device_id, sha256) |
| `config_diffs` | ผลต่าง | id, from_backup_id, to_backup_id, diff_text (หรือ path), created_at | ขนาดใหญ่ใช้ storage |
| `ip_subnets` | Subnet | id, cidr (inet), vlan_id, location_id, purpose, gateway, description | cidr unique |
| `ip_addresses` | IP | id, subnet_id, address (inet), device_id, interface_id, status, assigned_at, note | address unique |
| `vlans` | VLAN | id, vlan_id, name, purpose, group_id, description | vlan_id unique |
| `mac_entries` | MAC table (อ่าน) | id, device_id, interface_id, mac (macaddr), vlan_id, learned_at | index(mac) |
| `maintenance_windows` | ช่วงงดแจ้ง | id, change_id, starts_at, ends_at, scope_json, approved_by | — |

### 3.5 Performance / KPI

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `kpi_summary` | ค่าสรุป | id, scope_type, scope_id, period_type, period_start, metric, value, unit, computed_at, source_json | unique(scope_type,scope_id,period_type,period_start,metric) |
| `baselines` | ค่าฐาน | id, device_id, interface_id, day_type, hour_of_day, mean, stddev, samples, computed_at | unique ตามขอบเขต |
| `metric_sources` | นิยาม metric | id, code, name_th, unit, query_template, retention_days | — |

### 3.6 Accounting / Legal

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `traffic_sources` | แหล่งข้อมูลจราจร | id, kind, name, endpoint, credential_id, status | — |
| `traffic_index` | ดัชนีความครบถ้วนรายวัน | id, source_id, day (date), record_count, file_hash, status, checked_at | unique(source_id, day) |
| `legal_requests` | คำขอข้อมูลตามกฎหมาย | id, case_no, requester_agency, scope_json, approved_by, approved_at, delivered_at, recipient, file_hashes_json, status | — |
| `legal_holds` | คำสั่งเก็บต่อ | id, request_id, starts_at, ends_at, scope_json, status, created_by | ตรวจ ≤6 เดือน/ครั้ง, ≤2 ปี |

### 3.7 Security

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `security_events` | เหตุการณ์จาก SIEM/Wazuh | id, source, external_id, severity, title, occurred_at, raw_ref, state | unique(source, external_id) |
| `security_incidents` | เหตุการณ์ความปลอดภัย | id, no, severity, status, event_id, triage_result, legal_report, pdpa_flag, contained_at, reported_at, lessons_at, version | — |
| `security_steps` | เวลาแต่ละขั้น | id, incident_id, step_no, started_at, ended_at, actor_id, note | — |
| `evidence_items` | หลักฐาน | id, incident_id, kind, filename, sha256, collected_by, collected_at | — |
| `vulnerabilities` | ช่องโหว่/เฟิร์มแวร์ | id, device_id, cve, severity, source, affected_version, fixed_version, status, due_at | — |

### 3.8 Routine / Report / Audit

| ตาราง | วัตถุประสงค์ | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|---|
| `calendar_events` | วันหยุด/สอบ/ลงทะเบียน | id, kind, title, starts_on, ends_on | kind enum |
| `routine_tasks` | นิยามงานตามรอบ | id, code, title, cycle (daily/weekly/monthly/semester/yearly), owner_role | code unique |
| `routine_runs` | ผลการทำ | id, task_id, period_start, status, done_by, done_at, note | unique(task_id, period_start) |
| `checklists` | แม่แบบ Checklist 9 ข้อ | id, version | — |
| `checklist_runs` | รอบรายวัน | id, checklist_id, run_date, inspector_id, signed_at, status | unique(run_date) |
| `checklist_items` | ผลรายข้อ | id, run_id, no, label, result (normal/abnormal/unknown), auto_value_json, note | unique(run_id, no) |
| `reports` | รายงาน | id, kind, period_start, period_end, status, generated_at, submitted_at, submitted_to, file_pdf, file_xlsx, file_csv, body_json, version | — |
| `report_kpis` | KPI ในรายงาน | id, report_id, code, target, actual, passed, cause, action, owner, due_at | — |
| `audit_logs` | Audit | seq bigserial, id uuid, actor_id, actor_ip, action, entity_type, entity_id, before_json, after_json, reason, created_at, prev_hash, hash | append-only + hash chain |
| `audit_anchors` | จุดยึดรายวัน | id, day, last_seq, root_hash, created_at | ตรวจย้อนหลัง |
| `job_runs` | ประวัติงานเบื้องหลัง | id, job_name, started_at, ended_at, status, error, meta_json | retention 90 วัน |
| `sync_jobs` | งานเชื่อมระบบภายนอก | id, integration_id, started_at, ended_at, status, stats_json | — |
| `tbd_items` | ทะเบียน TBD ในระบบ (ถ้าต้องการติดตาม) | id, code, question, impact, owner, due_at, status | optional |

---

## 4. นิยามตารางหลัก (ระดับ implement)

### 4.1 `devices`

| คอลัมน์ | ชนิด | ข้อจำกัด |
|---|---|---|
| id | uuid | PK default gen_random_uuid() |
| name | text | not null, unique |
| type | device_type | not null |
| vendor/model | text | — |
| mgmt_ip | inet | unique, not null |
| location_id | uuid | FK locations(id) on delete restrict |
| group_id | uuid | FK groups(id) |
| layer | device_layer | core/distribution/access/server/appliance |
| parent_id | uuid | FK devices(id) on delete set null |
| status | device_status | discovered/manual/verified/retired |
| origin | data_origin | real/simulated/test |
| warranty_end / support_end | date | — |
| firmware_version | text | — |
| version | integer | not null default 1 (optimistic lock) |
| created_at/updated_at | timestamptz | not null default now() |
| created_by/updated_by | uuid | FK users(id) |

**Index:** `(type)`, `(status)`, `(parent_id)`, `(location_id)`, `(origin)`

### 4.2 `alerts`

| คอลัมน์ | ชนิด | ข้อจำกัด |
|---|---|---|
| id | uuid | PK |
| rule_id | uuid | FK alert_rules(id) |
| device_id / interface_id | uuid | FK, null allowed |
| severity | severity | critical/high/medium/low |
| state | alert_state | open/ack/suppressed/closed |
| fingerprint | text | not null |
| value / message | double precision / text | — |
| started_at | timestamptz | not null |
| acked_at/acked_by | timestamptz/uuid | — |
| closed_at | timestamptz | — |
| suppressed_reason | text | — |

**Unique (partial):** `unique(fingerprint) where state <> 'closed'` — กันแจ้งซ้ำขณะเปิด
**Index:** `(state, severity, started_at desc)`, `(device_id, started_at desc)`

### 4.3 `incidents`

| คอลัมน์ | ชนิด | ข้อจำกัด |
|---|---|---|
| id / no | uuid / text | PK / unique |
| kind | incident_kind | fault/security |
| severity | severity | not null |
| status | incident_status | ตาม state model |
| channel | intake_channel | nms/siem/service_desk/phone/other |
| detected_by_nms | boolean | not null default false |
| device_id / interface_id | uuid | FK |
| symptom / impact_scope / cause / resolution | text | — |
| downtime_minutes | integer | ≥ 0 |
| version | integer | optimistic lock |

**CHECK (ปิดงาน):** `status <> 'closed' OR (cause IS NOT NULL AND resolution IS NOT NULL AND resolved_at IS NOT NULL AND downtime_minutes IS NOT NULL)` — บังคับช่องบังคับของภาคผนวก ก
**Index:** `(status, severity, started_at desc)`, `(device_id, started_at desc)`

### 4.4 `changes`

**CHECK (ความปลอดภัยของกระบวนการ):**

- `status IN ('in_progress','testing','completed','rolled_back')` ต้องมี `backup_id IS NOT NULL`
- `status = 'completed'` ต้องมี `test_result = 'pass'`
- `approved_by IS DISTINCT FROM requester_id` (บังคับ SoD ที่ฐานข้อมูล)
- `window_end > window_start`

### 4.5 `audit_logs`

- `seq bigserial` เรียงต่อเนื่อง, `hash = sha256(prev_hash || seq || actor || action || entity || before || after || created_at)`
- `prev_hash` ของแถวแรก = `'genesis'`
- ห้าม UPDATE/DELETE (revoke สิทธิ์ + trigger ปฏิเสธ)
- `audit_anchors` เก็บ root hash รายวันไว้ตรวจย้อนหลัง (และส่งออกภายนอกได้)
- Worker ตรวจ chain ทุกวัน และแจ้งเมื่อพบความไม่ต่อเนื่อง

### 4.6 `kpi_summary`

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| scope_type | kpi_scope | device/interface/link/service |
| scope_id | uuid | — |
| period_type | period_type | day/month/quarter/year |
| period_start | date | — |
| metric | text | p95_in/p95_out/availability/mttr/... |
| value | double precision | — |
| source_json | jsonb | วิธีคำนวณ/แหล่งข้อมูล (audit ได้) |

**Unique:** `(scope_type, scope_id, period_type, period_start, metric)`

---

## 5. Retention

| ข้อมูล | ระยะเก็บขั้นต่ำ | หมายเหตุ |
|---|---|---|
| Prometheus raw (60s) | 45 วัน | ต้องครอบ 1 เดือนเต็ม + buffer |
| `kpi_summary` รายเดือน | 13 เดือน | Trend 12 เดือน |
| `kpi_summary` รายวัน | 400 วัน | ตรวจย้อนหลัง |
| `alerts` | 13 เดือน | — |
| `incidents` / `changes` | 5 ปี (TBD-ORG-05) | หลักฐานราชการ |
| `config_backups` | 2 ปี + เก็บล่าสุดต่ออุปกรณ์ตลอด | ขึ้นกับพื้นที่ |
| `audit_logs` | 3 ปี (TBD-ORG-05) | hash chain |
| `traffic_index` | 2 ปี | ข้อมูลจริงอยู่ที่ระบบเดิม |
| `security_events` | 3 ปี | ข้อมูลเต็มอยู่ SIEM |
| `reports` | 5 ปี | ฉบับส่งแก้ไขไม่ได้ |
| `sessions` | 30 วันหลังหมดอายุ | — |
| `job_runs` | 90 วัน | — |

> ค่าที่เป็น TBD ต้องยืนยันก่อน Production; retention job ต้องมี Audit และรายงานผล

---

## 6. Index และ Performance

- ทุกตารางที่มี `created_at` ใช้ index `(created_at desc)` เมื่อต้อง list
- `alerts`: partial index สำหรับ open, index `(device_id, started_at desc)`
- `incidents`: index `(status)`, `(severity)`, `(started_at desc)`, GIN บน `impact_json` ถ้าค้น
- `audit_logs`: index `(entity_type, entity_id, seq desc)`, `(actor_id, created_at desc)`
- `kpi_summary`: index `(scope_type, scope_id, metric, period_start desc)`
- `security_events`: index `(occurred_at desc)`, `(state)`
- หลีกเลี่ยง N+1 ที่ API: ใช้ Prisma include เฉพาะที่จำเป็น + pagination

**Partition (เมื่อข้อมูลโต):** `audit_logs`, `security_events`, `kpi_summary` แบ่งรายเดือน; ถ้า partition ต้องคงลำดับ `seq` ของ audit

---

## 7. Integrity และข้อจำกัดสำคัญ

| ข้อจำกัด | เหตุผล | FR |
|---|---|---|
| unique(mgmt_ip) | กันลงทะเบียนซ้ำ | INV-01 |
| unique(device_id, if_index) | กัน interface ซ้ำ | INV-04 |
| CHECK ปิด Incident ต้องมีช่องครบ | บังคับภาคผนวก ก | FM-06 |
| CHECK Change ต้องมี backup ก่อนดำเนินการ | บังคับ 3.3 ข้อ 1 | CM-02 |
| CHECK approver ≠ requester | SoD | CM-06, ADM-01 |
| unique(fingerprint) where open | dedup | ALR-04 |
| FK on delete restrict (devices) | ห้ามลบประวัติ | INV-10 |
| audit_logs append-only | ตรวจย้อนหลัง | ADM-02 |

---

## 8. การจำแนกข้อมูลและ PDPA

| ข้อมูล | ชั้นความลับ | ผู้เข้าถึง | มาตรการ |
|---|---|---|---|
| บัญชีผู้ใช้ NMS | ภายใน | Admin | hash + MFA + audit |
| IP/MAC/Username ในข้อมูลจราจร | **ข้อมูลส่วนบุคคล** | Security Admin + ผู้มีสิทธิ์ | RBAC + Audit ทุกการเข้าถึง + retention |
| เหตุการณ์ความปลอดภัย | ภายใน/ลับ | Security | RBAC + evidence hash |
| Audit Log | ลับ | Auditor/Admin | append-only |
| ข้อมูลอุปกรณ์/IP ภายใน | ภายใน | ผู้ปฏิบัติงาน | จำกัดตามสิทธิ์ (TOP-04) |
| Secret | ลับที่สุด | ระบบเท่านั้น | envelope encryption, ไม่แสดง |

**ไม่เก็บ:** เนื้อหาการสื่อสาร, รหัสผ่านของผู้ใช้บริการ, ข้อมูลสุขภาพ/ศาสนา ฯลฯ

---

## 9. Migration และ Schema Management

- Prisma schema เป็นแหล่งนิยามหลัก; ไฟล์ SQL ใน `packages/db/migrations` สำหรับ: enum, partial index, CHECK, trigger, partition, function
- Migration ต้องมี: forward script, เอกสารผลกระทบ, แผนย้อนกลับ (ถ้าลบ/เปลี่ยนชนิดข้อมูลต้องมี backup)
- ห้ามแก้ migration ที่ apply แล้ว — สร้างใหม่
- Test: apply กับฐานข้อมูลว่าง + ฐานข้อมูลที่มีข้อมูลตัวอย่าง + ตรวจ schema consistency test

---

## 10. เกณฑ์ตรวจรับ Phase 2 (Database)

- [ ] ERD ครบ entity หลักและความสัมพันธ์สอดคล้อง FR
- [ ] ตารางหลักมีคอลัมน์/ชนิด/ข้อจำกัด/index
- [ ] CHECK บังคับกฎธุรกิจที่สำคัญ (ปิดงาน, backup, SoD, dedup)
- [ ] Retention ครบและสอดคล้อง NFR-03/04/05
- [ ] จำแนกข้อมูล/PDPA ครบ
- [ ] แผน migration และการทดสอบ schema
