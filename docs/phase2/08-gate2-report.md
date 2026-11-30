# MCRU-NMS — รายงาน Gate 2 (Phase 2: System Architecture)

| รายการ | ค่า |
|---|---|
| โหมด | Greenfield (ต่อจาก Gate 1 ที่อนุมัติแล้ว) |
| Phase | 2 — System Architecture |
| วันที่ | 27 พฤศจิกายน 2569 |
| สถานะ | **เสร็จ — หยุดรออนุมัติ Gate 2** |

---

## 1. สิ่งที่ทำเสร็จ

1. ออกแบบ **System Context / Component Architecture** 17 องค์ประกอบ พร้อมเหตุผลของการไม่มี technology ซ้ำ
2. ออกแบบ **Data Flow** 5 เส้นทาง (Metrics, Alert, Trap/Syslog, Incident/Change/Report, Config Backup)
3. ออกแบบ **Network Architecture** (โซน, พอร์ต, ทิศทาง, แหล่งที่อนุญาต) และ **Sizing Model** แบบสูตร
4. ออกแบบ **ฐานข้อมูล** ERD + ทะเบียนตาราง + นิยามตารางหลัก + retention/index/constraint/partition
5. จัดทำ **API Specification** 136 endpoint (method เดี่ยว) + internal API + WebSocket + permission matrix
6. จัดทำ **Security Architecture** ทรัพย์สิน/โซน/RBAC+SoD/Secret/Audit chain/PDPA/STRIDE/แผนทดสอบ
7. จัดทำ **Deployment Architecture** services/profiles/networks/volumes/secrets + install/backup/HA/self-monitoring/runbook
8. บันทึก **ADR 25 ฉบับ** ครอบการตัดสินใจสำคัญทั้งหมด
9. ทำ **PoC จริง 2 ชุด** (KPI/audit 9/9 ผ่าน, PostgreSQL 95th ผ่าน) และระบุ PoC ที่ต้องทำใน Test Environment
10. ตรวจความสอดคล้อง FR 137 → component/table/endpoint

---

## 2. ไฟล์ที่ส่งมอบ

| ไฟล์ | เนื้อหา |
|---|---|
| `docs/phase2/01-system-architecture.md` | Context, Component, Data Flow, Network, Sizing, Development Sequence |
| `docs/phase2/02-database-design.md` | ERD, ตาราง, retention, index, constraint, PDPA, migration |
| `docs/phase2/03-api-specification.md` | 136 endpoint, error model, pagination, WS, permission matrix |
| `docs/phase2/04-security-architecture.md` | Threat model, RBAC+SoD, secret, audit, กฎหมาย, แผนทดสอบ |
| `docs/phase2/05-deployment-architecture.md` | Compose, install, backup/restore, upgrade, HA, runbook |
| `docs/phase2/06-decisions-phase2.md` | ADR-001…025 |
| `docs/phase2/07-poc-results.md` | ผล PoC + แผน PoC ที่เหลือ |
| `docs/phase2/08-gate2-report.md` | รายงานนี้ |
| `tools/poc/kpi-poc.ts` | ชุดทดสอบสูตร/audit (รันซ้ำได้) |
| `tools/poc/p95.sql` | ทดสอบ 95th บน PostgreSQL (รันซ้ำได้) |

---

## 3. ตัวเลขสำคัญ

| รายการ | ค่า |
|---|---|
| FR ที่สถาปัตยกรรมครอบ | 137/137 |
| ADR | 25 |
| API endpoint (method เดี่ยว) | 136 |
| ตารางฐานข้อมูล (กลุ่มหลัก) | 8 กลุ่ม / 40+ ตาราง |
| PoC ที่ผ่าน | 2 (KPI 9/9, PostgreSQL 95th) |
| PoC รอ Test Environment | 6 (SNMP, Alertmanager, PDF, Prisma, Oxidized, Trap/Syslog) |

---

## 4. ผลตรวจเกณฑ์รับ Phase 2

| เกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| Context/Component/Data Flow ครบ | ✅ | `01-...md` §2–§4 |
| Network/ports/zones มีทิศทาง/แหล่งอนุญาต | ✅ | `01-...md` §5 |
| ERD + ตารางหลัก + retention/index/constraint | ✅ | `02-...md` §2–§7 |
| API ครอบ FR + สิทธิ์ + error model | ✅ | `03-...md` |
| Security: threat model/RBAC/secret/audit/PDPA | ✅ | `04-...md` |
| Deployment/backup/HA/self-monitoring | ✅ | `05-...md` |
| ADR ครบ | ✅ | `06-...md` (25) |
| PoC ผลจริงหรือแผนลดความเสี่ยง | ✅ (2 จริง + 5 แผน) | `07-...md` |
| FR ทุกข้อมีที่อยู่ในสถาปัตยกรรม | ✅ | `01-...md` §7 + Traceability |

---

## 5. การตัดสินใจสำคัญที่ขออนุมัติ

| # | เรื่อง | ข้อเสนอ |
|---|---|---|
| 1 | Stack | Elysia + Bun + Prisma, Next.js, PostgreSQL 17, Redis/BullMQ, Prometheus stack, Caddy, Gotenberg, Oxidized (P3) |
| 2 | Deployment | Docker Compose + Portainer บน Host แยก, ไม่ใช้ Kubernetes |
| 3 | Read-only | NMS ไม่ส่งคำสั่งเปลี่ยนค่าอุปกรณ์ใน P2/P3 (ผู้ปฏิบัติงานทำเอง) |
| 4 | 95th | ใช้ `percentile_disc(0.95)` + เก็บ `kpi_summary` (ADR-023) |
| 5 | Audit | hash chain + anchor รายวัน (ADR-012) |
| 6 | Secret | envelope encryption + master key จาก Docker secret (ADR-011) |
| 7 | HA | ระยะแรก single node + dead man's switch; HA เต็มรูปแบบเป็นระยะถัดไป |

---

## 6. ความเสี่ยงที่ยังเปิด

| # | ความเสี่ยง | ผลกระทบ | เงื่อนไขปิด |
|---|---|---|---|
| 1 | ยังไม่ทดสอบ SNMPv3 กับอุปกรณ์จริง (P-03) | อาจตั้งค่า/อ่านค่าไม่ได้ | Test Environment + อุปกรณ์ lab |
| 2 | ยังไม่ทดสอบ Alertmanager/PDF/Oxidized | ความล่าช้า P3–P4 | Test Environment + image |
| 3 | TBD 🔴 (NET/DEV/INT/INF) ยังไม่ตอบ | Sizing/integration คลาดเคลื่อน | ตอบก่อน P4 |
| 4 | ไม่มี HA ในระยะแรก | downtime ระหว่างกู้คืน (RTO 4 ชม.) | ยอมรับ + backup/dead man's switch |
| 5 | Trap/Syslog throughput ยังไม่วัด | คิวล้น/แจ้งเตือนช้า | วัดใน Test |

---

## 7. ข้อเสนอ

**อนุมัติ Gate 2 แบบมีเงื่อนไข** โดยให้:

1. รับ ADR ทั้ง 25 ฉบับ
2. ยอมรับว่า PoC P-03…P-08 ต้องทำใน Test Environment ก่อนเริ่ม Phase 4 (หรือก่อน Go-Live ตามลำดับ)
3. ตอบ TBD กลุ่ม 🔴 อย่างน้อย 6 ข้อภายใน 2 สัปดาห์ (หรือยอมรับความเสี่ยงเป็นลายลักษณ์อักษร)
4. เริ่ม Phase 3 — UI/UX Design ต่อได้ทันที (ไม่ขึ้นกับ TBD ที่เหลือ)

---

## 8. ขั้นถัดไป (Phase 3)

- Sitemap + Navigation ตาม FCAPS
- ออกแบบ 36 หน้าจอตาม `docs/prompt/MASTER-PROMPT-MCRU-NMS.md` ภาคผนวก ข
- รายละเอียด Dashboard 16 องค์ประกอบ, Incident/Change Detail, Checklist, Monthly Report, Security, Topology, Analysis
- Design tokens + สถานะโหลด/ว่าง/ผิดพลาด + สิทธิ์
- Print CSS สำหรับแบบ ก/ข/ง และรายงาน ค
- Prototype ให้ผู้ใช้งานจริงทดลอง
