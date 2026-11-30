# Phase 6 — Test Report

| รายการ | ค่า |
|---|---|
| วันที่ | 28 พฤศจิกายน 2569 |
| สภาพแวดล้อมทดสอบ | Windows 11 · Bun 1.4.2 · Node 24.12 · PostgreSQL 16 (Docker, port 55432) · Chrome 149 |
| DB ทดสอบ | `nms_test` (ยกเว้น security/load/backup ใช้ `nms` dev) |
| ผู้ทดสอบ | Automated scripts + agent |

## 1. สรุปผล

| ประเภท | ผล | หลักฐาน |
|---|---|---|
| Typecheck | **ผ่าน 4/4 packages** | `bun run typecheck` |
| Unit + Integration | **ผ่าน 94/94** (9 ไฟล์) | `bun test packages apps/api` |
| E2E (UI) | **ผ่าน 32 ภาพ** | `bun run e2e` |
| Responsive | **ผ่าน 21 หน้า @390–1024** | `bun run e2e:responsive` |
| Security smoke | **ผ่าน 20/20** | `bun run security:check` |
| Load (5s, 20 conns) | **ผ่าน** — dashboard p99 268 ms, 0 errors | `bun run load:test` |
| Backup/Restore | **ผ่าน** — 44 ตาราง, จำนวนแถวตรงกัน | `bun run backup:drill` |
| Docker image | **API + Web build/run ผ่าน** (`phase7`) | `deploy/Dockerfile.*` |

## 2. Unit + Integration (94 tests)

| ไฟล์ | จำนวน | ขอบเขต |
|---|---|---|
| `apps/api/src/app.test.ts` | 60 | auth/MFA, devices, incidents, rules, dashboard, audit chain, changes, IPAM, accounting/security/reports, legal, SIEM, admin users, vuln/firewall, auth failures, weekly/annual, topology/discovery/snapshot/SNMP, **Network Diagram API** |
| `apps/api/src/syslog.test.ts` | 6 | sshd/PAM/sudo/Invalid user/keyboard-interactive |
| `apps/api/src/cidr.test.ts` | 5 | allow-list/prefix |
| `apps/api/src/metrics.test.ts` | 5 | simulated series/availability/AP |
| `apps/api/src/prometheus.test.ts` | 3 | PromQL adapters |
| `apps/api/src/mailer.test.ts` | 2 | SMTP + escape |
| `apps/api/src/snmp.test.ts` | 2 | LLDP table parser |
| `apps/api/src/siem.test.ts` | 1 | Wazuh mock mapping/idempotency |
| `packages/shared/src/kpi.test.ts` | 10 | counter wrap, 95th, availability, MTTR, bandwidth |

**ผล:** `94 pass / 0 fail · 1,573 expect() calls` (fresh DB + seed, timeout 30s)

## 3. Security smoke (20/20)

- API headers: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP `default-src 'none'`
- ไม่มี CORS ให้ origin แปลกปลอม, ไม่มี `Server`
- unauthenticated `/devices` = 401 + `application/problem+json`
- login ผิด = 401, login ถูก = 200 + cookie `HttpOnly`/`SameSite`
- POST ไม่มี CSRF = 403
- route ไม่มี = 404 JSON (แก้จาก 500)
- web: `X-Frame-Options: DENY`, ไม่มี `X-Powered-By`

## 4. Load test (autocannon)

| Endpoint | req/s | p50 | p99 | errors |
|---|---|---|---|---|
| `GET /internal/health` | 2,833 | — | 21 ms | 0 |
| `GET /api/v1/dashboard/summary` (auth) | 139 | 132 ms | 264 ms | 0 |

เกณฑ์ผ่าน: p99 < 1,500 ms และไม่มี error/5xx → **ผ่าน**
หมายเหตุ: dashboard รวม query หลายตาราง (summary/live) — เป็นภาระหนักที่สุดของระบบ; ยังไม่ได้ทดสอบกับข้อมูลระดับ production (ล้านแถว traffic)

## 5. Backup / Restore drill

- `pg_dump` format=custom → **117,797 bytes** (SHA-256 `b683c896dc6e6a5c…`)
- restore ลง `nms_restore_test` สำเร็จ
- ตรวจจำนวน: ตาราง 38=38, users 6=6, devices 4=4, incidents 1=1, audit 113=113
- ลบ DB ชั่วคราวและ dump หลังทดสอบ

## 6. Docker

| Image | ผล |
|---|---|
| `mcru-nms-api:phase7` | build สำเร็จ; รัน fresh DB → `migrate deploy` 48 tables, `/internal/health` ok |
| `mcru-nms-web:phase7` | build standalone สำเร็จ; รันคู่ API บน network เดียว → `/login` 200, `X-Frame-Options: DENY` |

## 7. ข้อบกพร่องที่พบและแก้ใน Phase 6

| อาการ | สาเหตุ | การแก้ |
|---|---|---|
| security check: error ไม่ใช่ problem+json | onError ไม่ตั้ง content-type | ตั้ง `application/problem+json` ทุก error |
| route ไม่มีอยู่ได้ 500 | ไม่มี handler NOT_FOUND | เพิ่ม 404 problem response |
| Next standalone build บน Windows EPERM | symlink file tracing | เปิด standalone เฉพาะ `NEXT_STANDALONE=1` (Docker) |
| Docker API `ENOENT @mcru/db` | COPY ทับ node_modules/symlink | เพิ่ม `.dockerignore` + symlink @mcru/@prisma |
| Docker generate เรียก npm | ไม่มี @prisma/client ที่ root | เพิ่ม `prisma`/`@prisma/client` root dev/dep |
| Docker web COPY public ไม่มี | ไม่มีโฟลเดอร์ public | ลบ COPY public |

## 8. ข้อจำกัดที่ยังเหลือ (ยอมรับใน Gate 6)

1. ยังไม่มี blackbox/WLC จริง (Latency/Packet Loss/ผู้ใช้ Wi-Fi เป็น simulated)
2. Wazuh mapping ต้องปรับ field ตามเวอร์ชัน deployment
3. Legal ยังไม่มีลายเซ็นดิจิทัล/ตราครุฑ; PDF ใช้ Chrome
4. Syslog TLS ยังไม่ทดสอบกับ cert จริง
5. Load test ยังไม่ครอบคลุมข้อมูล traffic 90 วันระดับล้านแถว

## 9. วิธีรันซ้ำ

```powershell
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms_test?schema=public'
$env:INTERNAL_TOKEN='test-token'
$env:MASTER_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
$env:NODE_ENV='test'
bun test packages apps/api
bun run typecheck
bun run e2e
bun run e2e:responsive
bun run security:check
bun run load:test
bun run backup:drill
```



