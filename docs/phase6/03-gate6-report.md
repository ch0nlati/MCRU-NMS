# Gate 6 — Testing & Deployment Report

| รายการ | ค่า |
|---|---|
| Gate | **Gate 6 — Testing & Deployment** |
| วันที่ | 28 พฤศจิกายน 2569 |
| ขอบเขต | Phase 4 + Phase 5a–5h + Phase 6 + Topology 2A–2H + Diagram API + Phase 7 |
| ผล | **ผ่านแบบมีเงื่อนไข (Conditional Pass)** |

## 1. เกณฑ์ผ่าน Gate 6

| # | เกณฑ์ | ผล | หลักฐาน |
|---|---|---|---|
| 1 | Typecheck ผ่านทุก package | ผ่าน | 4/4 packages |
| 2 | Unit + Integration ผ่าน | ผ่าน | 94/94 tests (9 ไฟล์) |
| 3 | E2E UI ครอบหน้าหลัก | ผ่าน | 32 screenshots |
| 4 | Responsive 390–1024 | ผ่าน | 21 หน้า ไม่มี overflow |
| 5 | Security smoke | ผ่าน | 20/20 checks |
| 6 | Load test ไม่มี error/p99 < 1.5s | ผ่าน | dashboard p99 268 ms, 0 errors |
| 7 | Backup/restore ตรวจสอบได้ | ผ่าน | prod: 48 ตาราง, users=1 ตรงกัน |
| 8 | Deploy ด้วย Docker ได้ | ผ่าน | API + Web image build/run |
| 9 | Health/observability | ผ่าน | `/internal/health`, scheduler, audit |
| 10 | เอกสาร deploy/runbook | ผ่าน | `02-deployment-runbook.md` |

## 2. ฟีเจอร์ที่ส่งมอบ (Phase 4–5 + Topology 2A–2H)

- FCAPS: Fault (แจ้งเตือน/เหตุขัดข้อง), Configuration (สำรอง/Git/Change/CAB/IPAM), Accounting (traffic metadata/completeness), Performance (KPI 7 ตัว/P95), Security (ทะเบียน 7 ขั้น/ช่องโหว่/Firewall/SIEM/Syslog)
- Legal Hold/Disclosure + hash, Admin users/audit, รายงานเดือน/สัปดาห์/ปี + lock
- UI 28 routes (36 หน้าตามแบบ + admin/legal/รายงาน)
- **Topology & Auto Discovery 2A–2H**: 4 modes, SNMP v2c/v3 credential lifecycle, LLDP walk, discovery evidence, monitoring status/SSE, snapshots/diff/full restore, fault impact path/highlight, credential history

## 3. เงื่อนไขก่อนใช้งานจริง (Must-fix before production)

| # | เงื่อนไข | เจ้าของ | กำหนด |
|---|---|---|---|
| C1 | ตั้ง `DOMAIN`/DNS/TLS จริง และเปลี่ยน secrets ทั้งหมด | ผู้ดูแลระบบ | **technical ผ่าน** — Caddyfile.prod valid, HSTS/TLS1.3, HTTPS 200/308; รอ public DNS/cert |
| C2 | Bootstrap admin + เปลี่ยนรหัส, ปิดสิทธิ์ dev users | ผู้ดูแลระบบ | **ผ่าน local** — production users=1 (super_admin), login 200, 47 perms |
| C3 | ปรับ Wazuh field mapping ตามเวอร์ชันจริง (ทดสอบกับ SIEM จริง) | Security Admin | **adapter/mock ผ่าน** — Wazuh mapping test; รอ manager จริง |
| C4 | เตรียม Syslog TLS cert/CA (ถ้าใช้ TLS) | ผู้ดูแลเครือข่าย | **technical ผ่าน** — TLSv1.3 + CA verify (local CA); รอ cert มหาวิทยาลัย |
| C5 | ตั้ง backup รายวัน + ทดสอบ restore บน production | ผู้ดูแลระบบ | **ผ่าน** — pg_dump/restore 48 tables, users=1 |
| C6 | ตรวจ PDF ไทยบน production (Chromium/fonts ใน image) | ผู้ดูแลระบบ | **ผ่าน** — prod image `%PDF-` 47,889 bytes |
| C7 | เปลี่ยน `db push` → migration history | Dev | **ผ่าน** — baseline + fresh deploy, `migrate status` up to date |

## 4. ความเสี่ยงที่เหลือ / ยังไม่ทำ

1. blackbox/WLC จริง (Latency/Packet Loss/ผู้ใช้ Wi-Fi) — ยัง simulated
2. Legal digital signature/ตราครุฑ/แบบราชการ
3. KPI แนวโน้มย้อนหลัง/แดชบอร์ดผู้บริหาร
4. On-call/ปฏิทินงาน/ตั้งค่าระบบ
5. Load test ยังไม่ครอบคลุม traffic 90 วันระดับล้านแถว
6. TLS syslog ยังไม่ทดสอบกับ cert จริง

## 5. ข้อสรุป

ระบบพร้อมสำหรับ **UAT** — technical controls ของ C1/C3/C4 ผ่านแล้ว  
คงเหลือ **public DNS/certificate, Wazuh manager จริง และลายเซ็น UAT** จากผู้มีอำนาจ

## 6. ลงนาม

| บทบาท | ชื่อ | วันที่ | ลายเซ็น |
|---|---|---|---|
| ผู้ดูแลระบบ | | | |
| ผู้ดูแลเครือข่าย | | | |
| ผู้ว่าจ้าง/ผู้ตรวจรับ | | | |

