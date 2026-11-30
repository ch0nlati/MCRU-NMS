# UAT / Sign-off Evidence

| รายการ | ค่า |
|---|---|
| Build | Phase 7 + Diagram API + Topology 2A–2H |
| วันที่เตรียม | 28 พฤศจิกายน 2569 |
| สถานะ | **Automated evidence complete — awaiting authorized signatures** |

> เอกสารนี้สรุปหลักฐาน UAT ที่ระบบทดสอบได้เอง  
> ลายเซ็นผู้ว่าจ้าง/ผู้ตรวจรับ **ต้องลงนามโดยบุคคลจริง** ไม่สามารถลงแทนได้

## 1. Automated acceptance

| หมวด | ผล | หลักฐาน |
|---|---|---|
| Typecheck | ผ่าน 4/4 | `bun run typecheck` |
| Unit/Integration | ผ่าน 94/94 | `bun test packages apps/api` |
| E2E UI | ผ่าน 32 ภาพ | `bun run e2e` |
| Responsive | ผ่าน 21 หน้า | `bun run e2e:responsive` |
| Security smoke | ผ่าน 20/20 | `bun run security:check` |
| Load | p99 268 ms, 0 errors | `bun run load:test` |
| Backup/restore | 48 tables ตรงกัน | `bun run backup:drill` |
| Migrate | fresh deploy 48 tables | `prisma migrate deploy` |
| PDF ไทย | `%PDF-` 47,889 bytes | prod image |
| C4 Syslog TLS | TLSv1.3 + CA verify | `tools/syslog-tls-smoke.ts` |
| C3 Wazuh mapping | mock manager ผ่าน | `apps/api/src/siem.test.ts` |
| C1 TLS config | Caddyfile valid | `caddy validate` |
| Production UI Diagram | ผ่าน | `09-prod-uat-diagram.png` / `.pdf` |

## 2. Functional UAT checklist

| # | รายการ | ผู้ทดสอบ | วันที่ | ผล |
|---|---|---|---|---|
| 1 | Login/MFA/RBAC | | | |
| 2 | Dashboard/Alert/Incident | | | |
| 3 | Device/Inventory/IPAM | | | |
| 4 | Change/CAB/Maintenance | | | |
| 5 | Reports + lock/sign | | | |
| 6 | Legal hold/disclosure | | | |
| 7 | Topology map/discovery/SNMP | | | |
| 8 | Snapshot/diff/restore | | | |
| 9 | Fault impact/credential | | | |
| 10 | Network Diagram API | | | |
| 11 | Accounting/Performance | | | |
| 12 | Audit chain | | | |

## 3. Open external conditions

| # | เงื่อนไข | สถานะ |
|---|---|---|
| C1 | Public DNS + ACME certificate | config พร้อม; รอ domain จริง |
| C3 | Wazuh manager จริง | adapter/mock ผ่าน; รอ endpoint |
| C4 | Certificate จาก CA มหาวิทยาลัย | local CA ผ่าน; รอ cert จริง |

## 4. Sign-off

| บทบาท | ชื่อ-นามสกุล | วันที่ | ลายเซ็น |
|---|---|---|---|
| ผู้ดูแลระบบ | | | |
| ผู้ดูแลเครือข่าย | | | |
| Security Admin | | | |
| ผู้ว่าจ้าง/ผู้ตรวจรับ | | | |

**ผลสรุป:** ☐ ผ่านทั้งหมด  ☐ ผ่านแบบมีเงื่อนไข  ☐ ไม่ผ่าน

หมายเหตุ: ____________________________________________________________

