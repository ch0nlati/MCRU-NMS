# MCRU NMS — Network Topology Module: Functional & Non-Functional Requirements (Phase 1)

| รายการ | ค่า |
|---|---|
| Module | Network Topology Diagram / Network Map |
| Phase | 1 — Requirement Assessment (ยังไม่อนุมัติพัฒนา) |
| วันที่ | 28 พฤศจิกายน 2569 |
| อ้างอิง | Prompt โมดูล Topology, คู่มือ NMS ข้อ 2.1.3/ภาพ 2.2, Phase 1 หลัก |
| สถานะ | รออนุมัติ Gate T1 |

## 1. เป้าหมาย

1. แสดงโครงสร้างเครือข่ายแบบ interactive 4 รูปแบบขึ้นไป: Hierarchical, Physical, Logical, Data Center
2. แสดงสถานะอุปกรณ์/Link จาก Monitoring จริงเท่านั้น (หรือระบุ Demo ชัดเจน)
3. ค้นหาและยืนยัน Topology อัตโนมัติ (ICMP/SNMP/LLDP/CDP/ARP/MAC/Route)
4. แยก Topology Data ออกจาก Monitoring Data เพื่อพัฒนาอิสระ
5. รองรับ Network ขนาดใหญ่และ historical topology

## 2. ขอบเขต

### In scope
- Topology views/layouts, nodes, links, groups
- Device/Link detail panels
- Status overlay จาก alert/interface/metrics
- Discovery evidence + ยืนยันก่อนบันทึก
- Fault propagation และ historical snapshots
- Export แผนภาพ
- RBAC/audit/credential encryption

### Out of scope (Phase นี้)
- แก้ไข Monitoring Engine
- เปลี่ยน Authentication หลัก
- เก็บ packet capture / NetFlow ดิบ
- รับประกัน SNMP ทุก Vendor
- Mobile app

## 3. Personas / สิทธิ์

| บทบาท | สิทธิ์ |
|---|---|
| Viewer | ดู topology/link/device (อ่านเท่านั้น) |
| Operator | ดู + เปิด alert + export |
| Network Admin | เพิ่ม/แก้ device/link/layout, ยืนยัน discovery |
| Security Admin | ดู topology, จัดการ credential, audit |
| Admin | จัดการทุกอย่าง + ตั้งค่า view เริ่มต้น |

## 4. Functional Requirements

### 4.1 Topology Views
| ID | Requirement | Priority |
|---|---|---|
| TOP-VIEW-01 | มีมุมมอง Hierarchical (Internet→Firewall→Core→Distribution→Access→End) | Must |
| TOP-VIEW-02 | มีมุมมอง Physical (device/port/cable/speed) | Must |
| TOP-VIEW-03 | มีมุมมอง Logical (VLAN/subnet/routing/gateway) | Must |
| TOP-VIEW-04 | มีมุมมอง Data Center (server/storage/FW/LB/backbone) | Should |
| TOP-VIEW-05 | รองรับ L2/L3, WAN/LAN, VLAN, Multi-Site | Should |
| TOP-VIEW-06 | ผู้ใช้สลับ view ได้โดยไม่กระทบ layout อื่น | Must |
| TOP-VIEW-07 | กำหนด view เริ่มต้นได้ | Should |

### 4.2 Devices
| ID | Requirement |
|---|---|
| TOP-DEV-01 | รองรับ Core/Distribution/Access/Router/FW/LB/WLC/AP/Server/VM/Storage/Gateway/Printer/Other |
| TOP-DEV-02 | แสดง name/IP/hostname/type/vendor/model/location/protocol/status/lastSeen/CPU/RAM/interface |
| TOP-DEV-03 | ค่าไม่มีข้อมูลต้องแสดง Unknown/Not Configured — ห้ามเดา |
| TOP-DEV-04 | แยก discovered/manual/verified/retired |
| TOP-DEV-05 | เพิ่ม/แก้/ลบ device ผ่าน UI (ตามสิทธิ์) |

### 4.3 Links
| ID | Requirement |
|---|---|
| TOP-LINK-01 | รองรับ Ethernet/Fiber/Wireless/WAN/VLAN/Logical/Trunk/LACP |
| TOP-LINK-02 | เก็บ source/dest device+interface, speed, utilization, status, loss, latency, errors, lastUpdated |
| TOP-LINK-03 | คลิก link ดูรายละเอียดได้ |
| TOP-LINK-04 | เพิ่ม/แก้/ลบ link (manual) พร้อม audit |
| TOP-LINK-05 | ป้องกัน loop/self-link และ duplicate link |
| TOP-LINK-06 | แยก discovered link กับ manual link และมี confidence/verified |

### 4.4 Real-time Status
| ID | Requirement |
|---|---|
| TOP-RT-01 | สถานะสี: Green/Yellow/Orange/Red/Gray ตามที่กำหนด |
| TOP-RT-02 | สถานะมาจาก alert/interface/metrics จริง ไม่สุ่ม |
| TOP-RT-03 | แสดง device down/up, interface down, link down, CPU/RAM/bandwidth/loss/latency |
| TOP-RT-04 | อัปเดตแผนที่อัตโนมัติเมื่อสถานะเปลี่ยน |
| TOP-RT-05 | ทุกสถานะมี `dataOrigin` (real/simulated/test) |

### 4.5 Interaction
| ID | Requirement |
|---|---|
| TOP-INT-01 | Zoom/Pan |
| TOP-INT-02 | Drag & drop ตำแหน่งอุปกรณ์ (บันทึกต่อ view) |
| TOP-INT-03 | เพิ่ม/แก้/ลบ device และ link |
| TOP-INT-04 | Search name/IP |
| TOP-INT-05 | Filter type/location/status |
| TOP-INT-06 | Group/expand/collapse |
| TOP-INT-07 | Device/Link detail panel |
| TOP-INT-08 | Monitoring history |
| TOP-INT-09 | Export diagram (SVG/PNG/JSON) |
| TOP-INT-10 | Keyboard navigation/accessibility |

### 4.6 Discovery
| ID | Requirement |
|---|---|
| TOP-DISC-01 | ICMP discovery |
| TOP-DISC-02 | SNMP v2c/v3 (read-only) |
| TOP-DISC-03 | LLDP/CDP neighbor |
| TOP-DISC-04 | ARP/MAC table |
| TOP-DISC-05 | Routing table/interface discovery |
| TOP-DISC-06 | แยก evidence ที่ค้นพบจากข้อมูล manual |
| TOP-DISC-07 | ต้องยืนยันก่อนนำเข้า topology จริง |
| TOP-DISC-08 | ป้องกัน SNMP credential รั่วไหล |

### 4.7 Dashboard / History
| ID | Requirement |
|---|---|
| TOP-DASH-01 | Summary: total/online/offline/warning devices, total/active/failed links, critical alerts |
| TOP-DASH-02 | ลิงก์ไป Dashboard/Alert |
| TOP-HIST-01 | Historical topology snapshot ตามช่วงเวลา |
| TOP-HIST-02 | ดูอุปกรณ์/links ที่เพิ่ม/ลบ/เปลี่ยน |
| TOP-HIST-03 | Fault propagation: แยก root cause กับผลกระทบต่อเนื่อง |

## 5. Non-Functional Requirements

| ID | Requirement | เป้าหมาย |
|---|---|---|
| TOP-NFR-01 | Graph โหลด | ≤3s ที่ 500 nodes / 2,000 links |
| TOP-NFR-02 | Interaction | pan/zoom ≥30fps ในเบราว์เซอร์มาตรฐาน |
| TOP-NFR-03 | Scale | ออกแบบรองรับ 2,000 devices / 10,000 links (TBD-TOP-06) |
| TOP-NFR-04 | Realtime latency | ≤5s จาก event ถึง UI |
| TOP-NFR-05 | Availability | ตาม NMS หลัก 99.5% |
| TOP-NFR-06 | Security | RBAC, audit, SNMP creds encrypted, no secrets in frontend |
| TOP-NFR-07 | Compatibility | Chrome/Edge/Firefox ล่าสุด, responsive ≥1280 เป็นหลัก |
| TOP-NFR-08 | Accessibility | WCAG 2.1 AA เท่าที่ทำได้, ไม่ใช้สีอย่างเดียว |
| TOP-NFR-09 | i18n | UI ไทย, ตัวเลขอารบิก |
| TOP-NFR-10 | Observability | log/audit/metrics ของ topology API |

## 6. กฎข้อมูล (Data Authenticity)

1. ห้ามสร้าง IP/จำนวนอุปกรณ์จริงขึ้นเอง
2. ข้อมูล Demo ต้องติดป้าย `simulated`/`demo` ทุกจุด
3. สถานะ Monitoring ต้องมาจาก alert/metrics provider จริง
4. ค่าที่ไม่รู้ต้องเป็น `null` + UI แสดง Unknown/Not Configured
5. Discovery evidence ต้องเก็บ source + timestamp + confidence

## 7. สถานะปัจจุบันเทียบข้อกำหนด

| ความสามารถ | ปัจจุบัน | Gap |
|---|---|---|
| Hierarchical cards | มี (parent/child) | ยังไม่ใช่ interactive graph |
| Physical/Logical/DC views | ไม่มี | ต้องสร้าง view/link model |
| Device fields | มีบางส่วน | ขาด CPU/RAM/lastSeen/hostname |
| Link model | ไม่มี | ต้องสร้าง TopologyLink |
| Real-time | SSE dashboard เท่านั้น | ต้องมี topology events |
| Discovery | TCP port scan | ICMP/SNMP/LLDP/CDP/ARP/MAC ยังไม่มี |
| Status overlay | alert count | ยังไม่มี status resolver |
| Historical | ไม่มี | snapshot/change |
| Export | ไม่มี | SVG/PNG/JSON |
| Dark mode | ยังไม่มี | ต้องออกแบบ |

## 8. Acceptance Criteria (Phase 2 Demo)

- [ ] แสดง graph 4 views ด้วย Demo Data ที่ติดป้ายชัดเจน
- [ ] zoom/pan/drag/search/filter/detail panel ใช้งานได้
- [ ] status สีมาจากข้อมูล demo ที่ระบุ origin
- [ ] link detail + device detail ครบ
- [ ] responsive และ dark/light
- [ ] ไม่มี SNMP credential ใน frontend
- [ ] tests + screenshots

## 9. เอกสารต่อเนื่อง

- `02-architecture.md`
- `03-data-model.md`
- `04-api-spec.md`
- `05-ui-wireframe.md`
- `06-risks-tbd.md`
- `07-gate-t1.md`
