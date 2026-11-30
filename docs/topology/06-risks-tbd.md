# MCRU NMS — Network Topology Module: Risks & TBD (Phase 1)

## 1. TBD ที่ต้องอนุมัติก่อน Phase 2

| ID | คำถาม | ตัวเลือก | ข้อเสนอ |
|---|---|---|---|
| TBD-TOP-01 | Backend ใช้ Elysia หรือ FastAPI ตาม Prompt | Elysia / FastAPI แยก / ย้ายทั้งระบบ | **Elysia + Prisma** (ใช้ของเดิม) |
| TBD-TOP-02 | Realtime ใช้ SSE หรือ WebSocket | SSE / WS / ทั้งคู่ | **SSE** สำหรับ status; WS เฉพาะ collaborative |
| TBD-TOP-03 | Graph library | React Flow / Cytoscape / G6 | **React Flow** |
| TBD-TOP-04 | SNMP credential เก็บที่ใด | DB เข้ารหัส / Vault / env | DB AES-256-GCM + `MASTER_KEY` (ตามระบบเดิม) |
| TBD-TOP-05 | LLDP/CDP จากอุปกรณ์ใด | ทุกอุปกรณ์ / เฉพาะที่รองรับ | เริ่มจาก core/dist/access ที่ทดสอบได้ |
| TBD-TOP-06 | ขนาดเป้าหมาย | 500 / 2,000 / 10,000 devices | 2,000 devices / 10,000 links |
| TBD-TOP-07 | Auto-layout | ELK / Dagre / manual | ELK.js (ชั้นถัดไป), manual ได้ |
| TBD-TOP-08 | Export | SVG/PNG/JSON | ทั้ง 3 รูปแบบ |
| TBD-TOP-09 | Historical retention | 30/90/365 วัน | 90 วัน snapshot รายวัน + change log |
| TBD-TOP-10 | Demo dataset | seed / fixture / none | seed แยก view `demo` + badge |

## 2. Risks

| ความเสี่ยง | ผลกระทบ | โอกาส | การลด |
|---|---|---|---|
| SNMP credential รั่ว | สูง | กลาง | เข้ารหัส, ไม่ส่ง frontend, audit, rotate |
| LLDP ไม่เปิดบนอุปกรณ์ | กลาง | สูง | fallback manual + SNMP ifTable/ARP |
| Topology ใหญ่ทำให้ browser ช้า | กลาง | กลาง | cluster/viewport/limit + load test |
| Discovery สร้าง link ผิด | สูง | กลาง | evidence + confidence + verify ก่อน import |
| Status ไม่ตรง monitoring | สูง | กลาง | status resolver เดียว + tests + origin |
| Demo data ปนกับจริง | สูง | กลาง | แยก origin/flag, banner, API filter |
| FastAPI/Elysia สองระบบ | สูง | กลาง | ตัดสิน D1 ก่อนเขียนโค้ด |
| WebSocket ซ้ำกับ SSE | ต่ำ | สูง | ใช้ SSE ก่อน |
| Historical เก็บมากเกิน | กลาง | กลาง | snapshot delta + retention |
| Vendor SNMP ต่างกัน | กลาง | สูง | adapter + unknown แทนเดา |

## 3. Assumptions (ต้องยืนยัน)

1. อุปกรณ์หลักรองรับ SNMP v2c/v3 และ LLDP (อย่างน้อย core/dist)
2. ระบบมี network reachability จาก API ไปอุปกรณ์ (หรือมี collector/proxy)
3. ผู้ว่าจ้างอนุญาตให้สแกนเฉพาะ CIDR ที่อนุมัติ
4. Authentication/RBAC เดิมใช้ได้
5. ไม่ต้อง map ตำแหน่งทางภูมิศาสตร์จริง (ใช้ building/floor text)
6. Device inventory มีข้อมูลเพียงพอ หรือยอมให้ Unknown

## 4. Constraints

- ห้ามใช้ข้อมูลอุปกรณ์/IP จริงในการพัฒนา/seed
- ห้ามแสดงสถานะปลอมเป็นจริง
- ต้องแยก physical/logical
- ต้องไม่กระทบ Monitoring Engine
- ต้องรองรับ Dark/Light และภาษาไทย + เลขอารบิก
- PDF/Export ต้องไม่ฝัง credential

## 5. Open Questions ถึงผู้ว่าจ้าง

1. ต้องการ WebSocket จริงหรือยอมรับ SSE (recommended)?
2. มีอุปกรณ์/สภาพแวดล้อมทดสอบ SNMP/LLDP ให้เชื่อมหรือไม่?
3. จำนวนอุปกรณ์/links ที่คาดใน 1 ปี?
4. ต้องเก็บ historical topology นานเท่าใด?
5. ต้อง import จาก CMDB/Excel หรือไม่?
6. ต้องแสดง Data Center จริงหรือเฉพาะ logical?
7. ใครมีสิทธิ์ยืนยัน discovery (Network Admin/Security)?
8. ต้องใช้ Cytoscape สำหรับ graph ใหญ่มากหรือไม่?

## 6. ข้อจำกัดของระบบปัจจุบัน

- Topology เดิมเป็น card ตาม layer + parent/child ไม่มี link
- Discovery เดิมสแกน TCP port เท่านั้น (ไม่มี ICMP/SNMP/LLDP)
- Realtime มี SSE สำหรับ dashboard แต่ยังไม่มี topology events
- ไม่มี dark mode
- Device type ยังขาด VM/Storage/Printer/Gateway/LB
- ไม่มี historical topology

## 7. เกณฑ์ตัดสินใจ

- ถ้าต้องการต่อยอดเร็ว/เสี่ยงต่ำ: **Elysia + Prisma + React Flow + SSE + Demo ก่อน**
- ถ้าบังคับ FastAPI: ต้องอนุมัติ architecture แยก service + auth bridge + DB ownership ชัดเจน
- ถ้าบังคับ WebSocket: ต้องอนุมัติเพิ่ม endpoint + auth + test
