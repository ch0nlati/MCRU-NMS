# MCRU-NMS — API Specification (Phase 2)

| รายการ | ค่า |
|---|---|
| Base URL | `https://<NMS_HOST>/api/v1` (TBD-INF-03) |
| รูปแบบ | JSON UTF-8; วันที่ ISO 8601 UTC; ตัวเลขเป็น number |
| Auth | Session cookie (httpOnly/Secure/SameSite=Lax) + CSRF token; internal ใช้ Bearer token |
| สถานะ | **เสร็จ — รออนุมัติ Gate 2** |
| อ้างอิง | `01-system-architecture.md`, `02-database-design.md`, FR ใน `docs/phase1/01-requirement-specification.md` |

---

## 1. ข้อตกลงร่วม (Conventions)

| เรื่อง | ข้อกำหนด |
|---|---|
| Versioning | path `/api/v1`; breaking change → `/api/v2` |
| Pagination | `?page=1&pageSize=50` (max 200) + `meta.total`, `meta.page`, `meta.pageSize` |
| Sort | `?sort=-started_at` (ลบ = desc) จำกัด field ที่อนุญาต |
| Filter | query ตรงชื่อ field + ช่วงเวลา `from`/`to` (ISO 8601) |
| Error | RFC 7807 Problem Details: `type`, `title`, `status`, `detail`, `instance`, `errors[]` (field-level) |
| ภาษา | `title`/`detail` เป็นภาษาไทยสำหรับผู้ใช้; `type`/`code` เป็นอังกฤษ |
| Idempotency | POST ที่สร้างรายการรับ header `Idempotency-Key` (เช่น เปิด Incident ซ้ำ) |
| Concurrency | PATCH ต้องส่ง `version`; ไม่ตรง → `409 CONFLICT` พร้อมค่าปัจจุบัน |
| Rate limit | login 5 ครั้ง/นาที/IP; API ทั่วไป 300 req/นาที/ผู้ใช้; เกิน → `429` + `Retry-After` |
| Audit | ทุก mutation เขียน Audit; GET ที่อ่อนไหว (traffic/audit/legal) บันทึกการเข้าถึง |
| สิทธิ์ | ตรวจที่ API ทุก endpoint; UI เป็นเพียงการซ่อน |
| Secrets | ห้ามส่งกลับใน response ทุกกรณี (แสดงเฉพาะชื่อ/สถานะ) |

### 1.1 Error codes ที่ใช้

| HTTP | code | ความหมาย |
|---|---|---|
| 400 | `VALIDATION_FAILED` | ข้อมูลไม่ครบ/ผิดรูปแบบ (มี `errors[]`) |
| 401 | `UNAUTHENTICATED` | ยังไม่เข้าสู่ระบบ/เซสชันหมดอายุ |
| 403 | `FORBIDDEN` | ไม่มีสิทธิ์ (รวม SoD) |
| 404 | `NOT_FOUND` | ไม่พบข้อมูล |
| 409 | `CONFLICT` | version ไม่ตรง/ข้อมูลชนกัน/สถานะไม่อนุญาต |
| 422 | `BUSINESS_RULE_VIOLATION` | ผิดกฎ เช่น ปิด Incident ช่องไม่ครบ, ไม่มีไฟล์สำรอง |
| 429 | `RATE_LIMITED` | เรียกถี่เกิน |
| 500 | `INTERNAL_ERROR` | ผิดพลาดภายใน (ไม่เปิดเผย stack) |
| 503 | `DEPENDENCY_UNAVAILABLE` | Prometheus/SIEM/DB ภายนอกไม่พร้อม |

---

## 2. Authentication

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| POST | `/auth/login` | เข้าสู่ระบบ (username/password) → session + CSRF | — | ADM-05 |
| POST | `/auth/mfa/verify` | ยืนยัน TOTP | — | ADM-05 |
| POST | `/auth/logout` | ออกจากระบบ | ผู้ใช้ที่ล็อกอิน | ADM-07 |
| GET | `/auth/me` | ข้อมูลผู้ใช้/บทบาท/สิทธิ์ | ผู้ใช้ที่ล็อกอิน | ADM-01 |
| POST | `/auth/mfa/enroll` | เริ่มลงทะเบียน TOTP (QR) | ผู้ใช้ที่ล็อกอิน | ADM-05 |
| POST | `/auth/mfa/confirm` | ยืนยันรหัสเพื่อเปิด MFA | ผู้ใช้ที่ล็อกอิน | ADM-05 |
| POST | `/auth/password/change` | เปลี่ยนรหัสผ่าน | ผู้ใช้ที่ล็อกอิน | ADM-05 |

---

## 3. อุปกรณ์และการค้นหา (INV)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/devices` | รายการ + กรอง type/status/group/origin | `inventory.read` | INV-01/05 |
| POST | `/devices` | เพิ่มอุปกรณ์ด้วยมือ | `inventory.write` | INV-01 |
| GET | `/devices/{id}` | รายละเอียด + parent/child + สถานะยืนยัน | `inventory.read` | INV-04/06/08 |
| PATCH | `/devices/{id}` | แก้ไข (ต้องมี version) | `inventory.write` | INV-01 |
| POST | `/devices/{id}/verify` | ยืนยันข้อมูลที่ค้นพบ | `inventory.write` | INV-08 |
| POST | `/devices/{id}/retire` | ปลดระวาง (ต้องมีเหตุผล) | `inventory.write` | INV-10 |
| GET | `/devices/{id}/interfaces` | พอร์ต + ifHighSpeed/status | `inventory.read` | INV-04 |
| GET | `/devices/{id}/metrics` | กราฟ CPU/RAM/traffic/latency | `performance.read` | PM-01/06 |
| GET | `/devices/{id}/events` | Alert/Incident ล่าสุดของอุปกรณ์ | `inventory.read` | FM-17 |
| GET | `/devices/{id}/configs` | ประวัติสำรองคอนฟิก | `config.read` | CM-01/03 |
| GET | `/devices/{id}/configs/{backupId}` | รายละเอียดไฟล์/ดาวน์โหลด | `config.read` | CM-03 |
| GET | `/devices/{id}/contracts` | ประกัน/สัญญา/EoS | `inventory.read` | INV-07 |
| POST | `/devices/import` | นำเข้าทะเบียนเดิม (CSV) → ตรวจทาน | `inventory.write` | INV-11 |

### 3.1 Discovery (Allow-list)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/discovery/scopes` | รายการ IP Range ที่อนุญาต + ผู้อนุมัติ | `inventory.read` | INV-03 |
| POST | `/discovery/scopes` | ขอเพิ่ม Range (ต้องมีเหตุผล + ผู้อนุมัติ) | `inventory.write` | INV-03 |
| POST | `/discovery/scans` | เริ่มสแกนในช่วงที่อนุญาต | `inventory.write` | INV-03 |
| GET | `/discovery/scans/{id}` | ผล/ความคืบหน้า | `inventory.read` | INV-03 |
| POST | `/discovery/candidates/{id}/import` | นำเข้าเป็นอุปกรณ์ (สถานะ discovered) | `inventory.write` | INV-04/08 |

> **ห้าม** มี endpoint ที่สแกนโดยไม่ระบุ scope ที่อนุมัติ; ทุกการสแกนบันทึก Audit พร้อม scope/ผู้อนุมัติ

---

## 4. Topology (TOP)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/topology` | โครงสร้าง 3 ชั้น + สถานะ + link | `topology.read` | TOP-01 |
| GET | `/topology/links` | ลิงก์ + speed/utilization/status | `topology.read` | TOP-01 |
| POST | `/topology/links` | เพิ่มความสัมพันธ์ด้วยมือ | `topology.write` | TOP-02 |
| POST | `/topology/links/{id}/verify` | ยืนยันความสัมพันธ์ที่ค้นพบ | `topology.write` | TOP-02 |
| GET | `/topology/export` | Export (PDF/PNG) ตามสิทธิ์ IP | `topology.read` | TOP-03/04 |
| GET | `/topology/impact/{deviceId}` | อุปกรณ์ลูกที่ได้รับผลกระทบ | `topology.read` | TOP-05 |

---

## 5. Alerts และเกณฑ์ (ALR)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/alerts` | รายการ + กรอง state/severity/time | `alert.read` | ALR-05 |
| GET | `/alerts/{id}` | รายละเอียด + ค่าที่วัดได้ | `alert.read` | FM-01 |
| POST | `/alerts/{id}/ack` | รับทราบ | `alert.ack` | ALR-05 |
| POST | `/alerts/{id}/close` | ปิด (ต้องมีเหตุผล) | `alert.write` | ALR-05 |
| GET | `/alerts/{id}/incident` | Incident ที่เชื่อมโยง | `alert.read` | FM-17 |
| GET | `/rules` | รายการเกณฑ์ + สถานะอนุมัติ | `alert_rule.read` | ALR-01 |
| POST | `/rules` | เสนอเกณฑ์ใหม่ | `alert_rule.propose` | ALR-01/02 |
| PATCH | `/rules/{id}` | แก้ไขฉบับร่าง | `alert_rule.propose` | ALR-01 |
| POST | `/rules/{id}/preview` | ทดลองกับข้อมูลย้อนหลัง | `alert_rule.propose` | ALR-09 |
| POST | `/rules/{id}/approve` | อนุมัติ (ต้องไม่ใช่ผู้เสนอ) | `alert_rule.approve` | ALR-02 |
| POST | `/rules/{id}/reject` | ไม่อนุมัติ + เหตุผล | `alert_rule.approve` | ALR-02 |
| GET | `/rules/review` | รายงานทบทวนรายเดือน | `alert_rule.read` | ALR-07 |

---

## 6. Incident (FM)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/incidents` | ทะเบียน + กรอง status/severity/device/date | `incident.read` | FM-06 |
| POST | `/incidents` | เปิดเหตุ (จากผู้ใช้/ระบบ) | `incident.write` | FM-07 |
| GET | `/incidents/{id}` | รายละเอียด + ขั้น + SLA + RCA | `incident.read` | FM-08/10/12 |
| PATCH | `/incidents/{id}` | แก้ข้อมูล (version) | `incident.write` | FM-06 |
| POST | `/incidents/{id}/assess` | บันทึกผลประเมิน/ระดับ | `incident.write` | FM-09 |
| POST | `/incidents/{id}/steps/{stepNo}/start` | เริ่มขั้น | `incident.write` | FM-10 |
| POST | `/incidents/{id}/steps/{stepNo}/complete` | จบขั้น + หมายเหตุ | `incident.write` | FM-10 |
| POST | `/incidents/{id}/escalate` | ประสานผู้ให้บริการ | `incident.write` | FM-18 |
| POST | `/incidents/{id}/close` | ปิดงาน (บังคับฟิลด์ ก) | `incident.close` | FM-06 |
| POST | `/incidents/{id}/reopen` | เปิดใหม่ + เหตุผล | `incident.write` | FM-08 |
| POST | `/incidents/{id}/rca` | บันทึก RCA | `rca.write` | FM-12 |
| POST | `/incidents/{id}/rca/approve` | อนุมัติ RCA | `rca.review` | FM-12 |
| GET | `/incidents/{id}/timeline` | ไทม์ไลน์เทียบ SLA | `incident.read` | FM-10 |
| GET | `/incidents/{id}/print` | HTML สำหรับพิมพ์แบบ ก | `incident.read` | RPT-06 |
| GET | `/incidents/export` | CSV/XLSX | `incident.read` | RPT-07 |

---

## 7. Change และ Config (CM)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/changes` | ทะเบียน + % ย้อนคืน | `change.read` | CM-12/13 |
| POST | `/changes` | สร้างคำขอ (แบบ ข) | `change.write` | CM-05 |
| GET | `/changes/{id}` | รายละเอียด + steps + diff | `change.read` | CM-06 |
| PATCH | `/changes/{id}` | แก้ไข (เฉพาะเจ้าของ/สถานะร่าง) | `change.write` | CM-05 |
| POST | `/changes/{id}/impact` | บันทึกผลกระทบ + แผนย้อนคืน | `change.write` | CM-06 |
| POST | `/changes/{id}/submit` | ส่งขออนุมัติ | `change.write` | CM-06 |
| POST | `/changes/{id}/approve` | อนุมัติ (ผู้ขอ ≠ ผู้อนุมัติ) | `change.approve` | CM-06 |
| POST | `/changes/{id}/reject` | ไม่อนุมัติ + เหตุผล | `change.approve` | CM-06 |
| POST | `/changes/{id}/backup` | สั่งสำรองก่อนเปลี่ยน | `change.write` | CM-02 |
| POST | `/changes/{id}/start` | เริ่มดำเนินการ (ต้องมี backup) | `change.write` | CM-08 |
| POST | `/changes/{id}/test` | บันทึกผลทดสอบ | `change.write` | CM-06 |
| POST | `/changes/{id}/complete` | ปิดงาน | `change.close` | CM-06 |
| POST | `/changes/{id}/rollback` | ย้อนคืน + เหตุผล | `change.write` | CM-13 |
| GET | `/changes/{id}/diff` | Diff ก่อน/หลัง | `change.read` | CM-03 |
| GET | `/changes/{id}/print` | HTML สำหรับพิมพ์แบบ ข | `change.read` | RPT-06 |
| POST | `/configs/backup-jobs` | สั่งสำรองรายอุปกรณ์/กลุ่ม | `config.write` | CM-01 |
| GET | `/configs/backup-jobs/{id}` | สถานะงาน | `config.read` | CM-04 |
| GET | `/configs` | ค้นหาไฟล์สำรอง | `config.read` | CM-03 |

---

## 8. IPAM / VLAN

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET/POST | `/ipam/subnets` | ดู/สร้าง subnet | `ipam.read` / `ipam.write` | CM-09 |
| GET/PATCH/DELETE | `/ipam/subnets/{id}` | แก้/ลบ (ถ้าไม่มีการใช้) | `ipam.write` | CM-09 |
| GET/POST | `/ipam/addresses` | ดู/กำหนด IP | `ipam.read` / `ipam.write` | CM-09 |
| GET/PATCH | `/ipam/addresses/{id}` | แก้สถานะ/เจ้าของ | `ipam.write` | CM-09 |
| GET/POST | `/vlans` | ดู/สร้าง VLAN | `ipam.read` / `ipam.write` | CM-10 |
| PATCH/DELETE | `/vlans/{id}` | แก้/ลบ | `ipam.write` | CM-10 |
| GET | `/ipam/export` | Export ทะเบียน | `ipam.read` | CM-09 |

---

## 9. Performance / Analysis / KPI

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/performance/links` | Utilization/Throughput ต่อลิงก์ | `performance.read` | PM-03/04 |
| GET | `/performance/interfaces/{id}` | กราฟพอร์ต + error | `performance.read` | PM-01/03 |
| GET | `/performance/aps` | สถานะ AP + จำนวนผู้ใช้ | `performance.read` | PM-07 |
| GET | `/performance/top-talkers` | Top Talkers (ถ้ามีแหล่ง) | `performance.read` | PM-11 |
| GET | `/analysis/baseline` | ค่าฐานตามช่วงเวลา | `kpi.read` | PM-08 |
| GET | `/analysis/trend` | แนวโน้ม 95th ≥12 เดือน | `kpi.read` | PM-10 |
| GET | `/analysis/capacity` | คำนวณความต้องการแบนด์วิดท์ | `kpi.read` | PM-12 |
| GET | `/kpi` | KPI 7 ตัว + สถานะผ่าน/ไม่ผ่าน | `kpi.read` | RPT-02 |
| POST | `/kpi/recompute` | คำนวณใหม่ตามช่วง | `kpi.write` | PM-05 |
| GET | `/kpi/{code}` | รายละเอียด KPI + แหล่งข้อมูล | `kpi.read` | RPT-02 |

---

## 10. รายงาน (RPT)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/reports` | รายการรายงาน | `report.read` | RPT-10 |
| POST | `/reports` | สร้างร่าง (kind/period) | `report.write` | RPT-01 |
| GET | `/reports/{id}` | รายละเอียด 8 หัวข้อ | `report.read` | RPT-01 |
| POST | `/reports/{id}/generate` | สร้าง PDF/XLSX/CSV | `report.write` | RPT-07 |
| PATCH | `/reports/{id}` | แก้ข้อเสนอ/แผน (ฉบับร่าง) | `report.write` | RPT-01 |
| POST | `/reports/{id}/submit` | ส่งหัวหน้างาน | `report.write` | RPT-01 |
| POST | `/reports/{id}/acknowledge` | รับทราบ | `report.acknowledge` | RPT-10 |
| GET | `/reports/{id}/download` | ดาวน์โหลด `?format=pdf` หรือ `xlsx` หรือ `csv` | `report.read` | RPT-07 |
| GET | `/reports/kpi` | KPI ในรายงาน + PDCA ที่ค้าง | `report.read` | RPT-03 |

---

## 11. Checklist และงานประจำ (CHK)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/checklist/today` | Checklist วันนี้ + ผลที่ระบบเติม | `checklist.read` | CHK-01 |
| POST | `/checklist/{runId}/items/{no}/confirm` | ยืนยันผลรายข้อ | `checklist.write` | CHK-01 |
| POST | `/checklist/{runId}/sign` | ลงนามปิดรอบ | `checklist.write` | CHK-01 |
| POST | `/checklist/{runId}/incident` | เปิด Incident จากข้อผิดปกติ | `checklist.write` | CHK-02 |
| GET | `/checklist/history` | ประวัติ + พิมพ์ | `checklist.read` | CHK-01 |
| GET | `/routines` | งานตามรอบ 5 ประเภท + ค้าง | `checklist.read` | CHK-03 |
| POST | `/routines/{id}/complete` | บันทึกผล + หลักฐาน | `checklist.write` | CHK-03 |
| GET/POST | `/routines/failover-tests` | ผลทดสอบ Failover | `checklist.read/write` | CHK-05 |
| GET | `/calendar` | วันหยุด/สอบ/ลงทะเบียน | ทุกบทบาท | ADM-11 |
| POST | `/calendar` | เพิ่ม/แก้ช่วงวัน | `calendar.write` | ADM-11 |

---

## 12. Accounting / Traffic / Legal (AM)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/accounting/auth-status` | สถานะระบบพิสูจน์ตัวตน | `accounting.read` | AM-01 |
| GET | `/accounting/concurrent-users` | ผู้ใช้พร้อมกันสูงสุดตามกลุ่ม | `accounting.read` | AM-08 |
| GET | `/traffic/search` | ค้น User/IP/MAC/เวลา | `traffic.read` | AM-02 |
| GET | `/traffic/completeness` | ความครบถ้วน 90 วัน | `traffic.read` | AM-03 |
| GET | `/traffic/storage` | พื้นที่ + คาดการณ์เต็ม | `traffic.read` | AM-04 |
| GET/POST | `/legal-requests` | คำขอข้อมูลตามกฎหมาย | `legal.manage` | AM-06 |
| POST | `/legal-requests/{id}/approve` | อนุมัติส่งมอบ | `legal.approve` | AM-06 |
| POST | `/legal-requests/{id}/deliver` | บันทึกส่งมอบ + Hash | `legal.manage` | AM-06 |
| GET/POST | `/legal-holds` | เก็บต่อรายกรณี | `legal.manage` | AM-05 |
| GET | `/audit/traffic-access` | ประวัติการเข้าถึงข้อมูลจราจร | `audit.read` | AM-09 |

---

## 13. Security (SM)

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/security/events` | เหตุการณ์จาก SIEM/Wazuh | `security.read` | SM-01/02 |
| GET | `/security/events/{id}` | รายละเอียด + ลิงก์ต้นทาง | `security.read` | SM-01 |
| GET/POST | `/security/incidents` | ทะเบียน/เปิดเหตุ | `security.read/write` | SM-03 |
| GET/PATCH | `/security/incidents/{id}` | รายละเอียด/แก้ไข | `security.write` | SM-03 |
| POST | `/security/incidents/{id}/steps/{no}/complete` | จบขั้น + หลักฐาน | `security.write` | SM-03/06 |
| POST | `/security/incidents/{id}/evidence` | เพิ่มหลักฐาน + Hash | `security.write` | SM-06 |
| POST | `/security/incidents/{id}/report` | บันทึกรายงาน 24 ชม. | `security.write` | SM-04 |
| POST | `/security/incidents/{id}/lessons` | ทบทวนบทเรียน 7 วัน | `security.write` | SM-04 |
| GET | `/security/vulnerabilities` | ทะเบียนช่องโหว่ | `security.read` | SM-08 |
| POST | `/security/vulnerabilities/{id}/status` | อัปเดตสถานะ | `security.write` | SM-08 |
| GET | `/security/posture` | อุปกรณ์ v2c/community เริ่มต้น | `security.read` | SM-09 |

---

## 14. Admin / Settings

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET/POST | `/admin/users` | รายการ/สร้างผู้ใช้ | `user.manage` | ADM-06 |
| GET/PATCH | `/admin/users/{id}` | แก้ไข/ระงับ | `user.manage` | ADM-06 |
| POST | `/admin/users/{id}/reset-mfa` | รีเซ็ต MFA (ต้องมีเหตุผล) | `user.manage` | ADM-06 |
| GET/POST | `/admin/roles` | บทบาท/สิทธิ์ | `role.manage` | ADM-01 |
| GET | `/admin/audit` | ค้น Audit Log | `audit.read` | ADM-02 |
| POST | `/admin/audit/verify` | ตรวจ hash chain | `audit.verify` | ADM-02 |
| GET/PATCH | `/admin/settings` | ค่าตั้งระบบ (retention, SLA) | `settings.manage` | ADM-11 |
| GET/POST | `/admin/notifications` | ช่องทางแจ้งเตือน | `settings.manage` | ALR-03 |
| GET/POST | `/admin/integrations` | ระบบภายนอก + ทดสอบเชื่อม | `settings.manage` | INT-01–08 |
| GET/POST | `/admin/oncall` | ตารางเวร | `oncall.manage` | ALR-08 |
| GET | `/admin/health` | สถานะระบบย่อย | `settings.manage` | ADM-09 |

---

## 15. Dashboard และ WebSocket

| Method | Path | วัตถุประสงค์ | สิทธิ์ | FR |
|---|---|---|---|---|
| GET | `/dashboard/summary` | 16 องค์ประกอบ | `dashboard.read` | DSH-02 |
| GET | `/dashboard/fcaps/{area}` | Dashboard แยกด้าน | `dashboard.read` | DSH-03 |
| GET | `/dashboard/noc` | ข้อมูลโหมด NOC | `dashboard.read` | DSH-03 |

**WebSocket:** `wss://<host>/ws` (session cookie) — ส่งเฉพาะข้อมูลที่ผู้ใช้มีสิทธิ์

| Event | Payload | FR |
|---|---|---|
| `alert.created` | id, severity, device, message | DSH-05 |
| `alert.updated` | id, state | ALR-05 |
| `incident.updated` | id, status, step | FM-08 |
| `device.status` | id, status | FM-01 |
| `checklist.updated` | runId, progress | CHK-01 |
| `report.generated` | id, kind | RPT-07 |
| `system.health` | component, status | ADM-09 |

---

## 16. Internal API (เฉพาะระบบ)

| Method | Path | วัตถุประสงค์ | Auth | FR |
|---|---|---|---|---|
| POST | `/internal/alerts` | รับ webhook จาก Alertmanager | Bearer `INTERNAL_TOKEN` + ตรวจ source IP | FM-03/17 |
| POST | `/internal/traps` | รับ trap จาก forwarder (สำรอง) | Bearer + queue | FM-03 |
| POST | `/internal/syslog` | รับ syslog จาก receiver (สำรอง) | Bearer + queue | FM-04 |
| GET | `/internal/health` | health check สำหรับ Caddy/Prometheus | — (เฉพาะ network) | ADM-09 |
| GET | `/internal/version` | เวอร์ชัน/commit | — | ADM-09 |
| POST | `/internal/jobs/{name}/run` | สั่งงานด้วยมือ (ผู้ดูแล) | Bearer + role | ADM-09 |
| GET | `/metrics` | Prometheus metrics ของ NMS | เฉพาะ network | NFR-08 |

---

## 17. Permission Matrix (สรุป)

| กลุ่มสิทธิ์ | Super | Network Admin | Security Admin | Operator | Management | Approver |
|---|---|---|---|---|---|---|
| `dashboard.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `inventory.write` | ✓ | ✓ | — | — | — | — |
| `alert.read` / `alert.ack` | ✓ | ✓ | ✓ | ✓ | อ่าน | ✓ |
| `alert_rule.propose` | ✓ | ✓ | — | — | — | — |
| `alert_rule.approve` | ✓ | — | — | — | — | ✓ |
| `incident.write` / `close` | ✓ | ✓ | — | ✓ | — | — |
| `change.write` | ✓ | ✓ | — | — | — | — |
| `change.approve` | ✓ | — | — | — | — | ✓ |
| `config.read` | ✓ | ✓ | — | — | — | — |
| `ipam.write` | ✓ | ✓ | — | — | — | — |
| `performance.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `traffic.read` | ✓ | — | ✓ | — | — | — |
| `legal.manage` | ✓ | — | ✓ | — | — | — |
| `legal.approve` | ✓ | — | — | — | — | ✓ |
| `security.write` | ✓ | — | ✓ | — | — | — |
| `report.write` | ✓ | ✓ | — | — | — | — |
| `report.acknowledge` | ✓ | — | — | — | ✓ | ✓ |
| `checklist.write` | ✓ | ✓ | — | ✓ | — | — |
| `user.manage` / `role.manage` | ✓ | — | — | — | — | — |
| `audit.read` / `audit.verify` | ✓ | — | — | — | — | — |
| `settings.manage` | ✓ | — | — | — | — | — |
| `topology.read_ip` | ✓ | ✓ | — | — | — | — |

> ตารางนี้เป็นสรุป — matrix ฉบับเต็มและ rationale อยู่ใน `04-security-architecture.md`

---

## 18. ความสอดคล้องกับ FR

- ทุก endpoint ข้างต้นอ้าง FR อย่างน้อย 1 รหัส
- endpoint ที่ไม่มีในเอกสารนี้ต้องไม่มีในโค้ด — ต้องเพิ่มเอกสารก่อน (Traceability)
- การทดสอบสัญญา (contract test) ใน Phase 4 ต้องใช้ตารางนี้เป็นฐาน

---

## 19. เกณฑ์ตรวจรับ Phase 2 (API)

- [ ] endpoint ครอบทุก FR ที่ต้องมี interaction
- [ ] ทุก endpoint ระบุสิทธิ์
- [ ] error model/pagination/concurrency ชัดเจน
- [ ] internal endpoint มีการป้องกัน (token + IP)
- [ ] WebSocket event ระบุสิทธิ์และ payload
- [ ] permission matrix สอดคล้อง security architecture
