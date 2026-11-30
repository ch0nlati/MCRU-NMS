# MCRU-NMS — Thai UI Labels (Glossary)

| รายการ | ค่า |
|---|---|
| วัตถุประสงค์ | ใช้คำเดียวกันทุกหน้าจอ และตรงกับคู่มือปฏิบัติงาน |
| หลัก | ศัพท์เทคนิคที่ใช้กันทั่วไปคงภาษาอังกฤษ (Availability, MTTR, Interface) — ที่เหลือใช้ไทย |
| สถานะ | ร่าง — ใช้ใน Phase 3 Prototype และ P4 |

---

## 1. บทบาทและสิทธิ์

| ไทย | อังกฤษ/รหัส | หมายเหตุ |
|---|---|---|
| ผู้ดูแลระบบ | Super Administrator | สิทธิ์สูงสุด |
| ผู้ดูแลเครือข่าย | Network Administrator | งานอุปกรณ์/เปลี่ยน แปลง |
| ผู้ดูแลความปลอดภัย | Security Administrator | เหตุการณ์/ข้อมูลจราจร |
| ผู้ปฏิบัติงาน | Network Operator | รับแจ้ง/ตรวจประจำวัน |
| ผู้บริหาร/อ่านอย่างเดียว | Management / Read Only | ดูรายงาน |
| ผู้อนุมัติ | Approver | สิทธิ์เสริม |

## 2. ระดับความรุนแรงและสถานะ

| ไทย | รหัส | ใช้ |
|---|---|---|
| วิกฤต | critical | Alert/Incident/Security |
| สูง | high | — |
| ปานกลาง | medium | — |
| ต่ำ | low | — |
| เปิด | open | Alert |
| รับทราบแล้ว | ack | Alert |
| ถูกระงับ | suppressed | Alert (พร้อมเหตุผล) |
| ปิด | closed | Alert/Incident |
| ใหม่ | new | Incident |
| ประเมินแล้ว | assessed | Incident |
| กำลังตรวจหา | investigating | Incident |
| ประสานผู้ให้บริการ | vendor_escalated | Incident |
| กำลังแก้ไข | resolving | Incident |
| กำลังทดสอบ | verifying | Incident |
| รอวิเคราะห์ RCA | rca_pending | Incident |
| วิเคราะห์แล้ว | rca_done | Incident |
| ยกเลิก | cancelled | ต้องมีเหตุผล |
| ร่าง | draft | Change |
| วิเคราะห์ผลกระทบแล้ว | impact_analyzed | Change |
| รออนุมัติ | pending_approval | Change |
| ไม่อนุมัติ | rejected | Change |
| อนุมัติแล้ว | approved | Change |
| กำหนดช่วงเวลาแล้ว | scheduled | Change |
| สำรองคอนฟิกแล้ว | backed_up | Change |
| กำลังดำเนินการ | in_progress | Change |
| ทดสอบ | testing | Change |
| ย้อนคืนแล้ว | rolled_back | Change |
| เสร็จสิ้น | completed | Change/Security |
| ตรวจพบ | detected | Security |
| คัดกรองแล้ว | triaged | Security |
| แจ้งเตือนผิดพลาด | false_positive | Security |
| ควบคุมเหตุแล้ว | contained | Security |
| กำจัดสาเหตุแล้ว | eradicated | Security |
| กู้คืนแล้ว | recovered | Security |
| รายงานแล้ว | reported | Security |
| ทบทวนบทเรียนแล้ว | lessons_learned | Security |

## 3. งานประจำและ Checklist

| ไทย | ความหมาย |
|---|---|
| ตรวจประจำวัน | Daily Checklist |
| ปกติ | normal |
| ผิดปกติ | abnormal |
| ไม่ทราบ | unknown (ยังไม่มีข้อมูล) |
| ลงนาม | sign |
| ผู้ตรวจ | inspector |
| หมายเหตุ | note |
| งานตามรอบ | routine task |
| ทุกวัน/สัปดาห์/เดือน/ภาคการศึกษา/ปี | daily/weekly/monthly/semester/yearly |

## 4. ตัวชี้วัดและหน่วย

| ไทย | อังกฤษ | หน่วย |
|---|---|---|
| ความพร้อมใช้งาน | Availability | % |
| ระยะเวลาแก้ไขเฉลี่ย | MTTR | นาที/ชั่วโมง |
| ค่าเปอร์เซ็นไทล์ที่ 95 | 95th Percentile | % |
| อัตราส่งผ่านข้อมูล | Throughput | bps |
| ปริมาณการใช้ | Utilization | % |
| ค่าหน่วงเวลา | Latency | ms |
| อัตราการสูญหายของแพ็กเก็ต | Packet Loss | % |
| ค่าฐาน | Baseline | — |
| แนวโน้ม | Trend | — |
| เวลาหยุดให้บริการ | Downtime | นาที |
| ร้อยละการเปลี่ยนแปลงที่ต้องย้อนคืน | Rollback rate | % |

## 5. อุปกรณ์และเครือข่าย

| ไทย | อังกฤษ |
|---|---|
| เราเตอร์ | Router |
| ไฟร์วอลล์ | Firewall |
| สวิตช์หลัก | Core Switch |
| สวิตช์กระจาย | Distribution Switch |
| สวิตช์ปลายทาง | Access Switch |
| อุปกรณ์กระจายสัญญาณไร้สาย | Access Point (AP) |
| ตัวควบคุมไร้สาย | Wireless Controller |
| พอร์ต | Interface |
| ลิงก์ | Link |
| ผังเครือข่าย | Topology |
| เครือข่ายจัดการ | Management VLAN |
| หมายเลข IP | IP Address |
| หมายเลข MAC | MAC Address |
| เฟิร์มแวร์ | Firmware |
| วันสิ้นสุดการสนับสนุน | End of Support |
| ผู้รับจ้าง | Vendor/Contractor |
| ประกัน | Warranty |

## 6. กระบวนการและเอกสาร

| ไทย | อังกฤษ | หมายเหตุ |
|---|---|---|
| เหตุขัดข้อง | Incident | แบบบันทึก ภาคผนวก ก |
| คำขอเปลี่ยนแปลง | Change Request | แบบขออนุมัติ ภาคผนวก ข |
| แผนย้อนคืน | Rollback Plan | — |
| ช่วงเวลาดำเนินการ | Maintenance Window | — |
| วิเคราะห์สาเหตุที่แท้จริง | Root Cause Analysis (RCA) | ภายใน 7 วัน |
| ระดับความเสี่ยง | Risk Level | สูง/ปานกลาง/ต่ำ |
| หลักฐาน | Evidence | มี Hash |
| การเก็บต่อ | Legal Hold | ≤ 6 เดือน/ครั้ง |
| คำขอข้อมูลตามกฎหมาย | Legal Request | ต้องอนุมัติ |
| ความครบถ้วนข้อมูลจราจร | Traffic Completeness | 90 วัน |
| ประกาศ/แจ้งเตือน | Notification | — |
| เกณฑ์แจ้งเตือน | Alert Rule | ต้องอนุมัติ |
| ค่าฐาน | Baseline | ≥ 4 สัปดาห์ |

## 7. ปุ่มและข้อความมาตรฐาน

| ไทย | ใช้เมื่อ |
|---|---|
| บันทึก | ฟอร์มทั่วไป |
| บันทึกและดำเนินการต่อ | งานหลายขั้น |
| ส่งขออนุมัติ | Change |
| อนุมัติ / ไม่อนุมัติ | Approver |
| เริ่มดำเนินการ | Change ขั้น 5 |
| บันทึกผลทดสอบ | Change ขั้น 6 |
| ปิดงาน | Incident/Change (ต้องครบช่อง) |
| เปิดใหม่ | เปิด Incident ที่ปิดแล้ว |
| ย้อนคืน | Change ที่ทดสอบไม่ผ่าน |
| รับทราบ | Alert/รายงาน |
| ยืนยันทุกข้อ | Checklist |
| ลงนาม | Checklist |
| พิมพ์แบบบันทึก | Incident (ก) |
| ดาวน์โหลด PDF / Excel / CSV | รายงาน |
| ส่งรายงาน | รายงานเดือน |
| ลองใหม่ | Error |
| ดูรายละเอียด | ตาราง |
| เพิ่มอุปกรณ์ | Inventory |
| ค้นหา | ทุกหน้า |

## 8. ข้อความสถานะว่าง (Empty State) — มาตรฐาน

| สถานการณ์ | ข้อความ |
|---|---|
| ยังไม่มีข้อมูล | "ยังไม่มีข้อมูล — เริ่มจาก <ลิงก์การกระทำ>" |
| รอเชื่อม Prometheus | "รอเชื่อมต่อ Prometheus — ตั้งค่าได้ที่ ตั้งค่า > เชื่อมระบบ" |
| รอเชื่อม SIEM/Wazuh | "รอเชื่อม SIEM/Wazuh (TBD-INT-04)" |
| รอ Wireless Controller | "รอข้อมูลจาก Wireless Controller (TBD-DEV-03)" |
| ข้อมูลไม่พอสำหรับ Baseline | "ข้อมูลยังไม่ครบ 4 สัปดาห์ — จะแสดงค่าฐานเมื่อครบ" |
| ข้อมูลไม่พอสำหรับ Trend | "ต้องมีข้อมูล 12 เดือนขึ้นไป — ปัจจุบันมี N เดือน" |
| ยังไม่มีไฟล์สำรอง | "ยังไม่มีไฟล์สำรองของอุปกรณ์นี้ — สั่งสำรองก่อนดำเนินการ" |

## 9. ข้อความยืนยันที่สำคัญ

- ปิดงาน: "ปิดเหตุขัดข้องเลขที่ … หลังปิดจะแก้ไขไม่ได้ (เว้นแต่เปิดใหม่) — ดำเนินการต่อ?"
- อนุมัติ: "อนุมัติคำขอเปลี่ยนแปลงเลขที่ … ในช่วงเวลา … — ดำเนินการต่อ?"
- ลงนาม Checklist: "ยืนยันผลทั้ง 9 ข้อและลงนามในนาม … — ดำเนินการต่อ?"
- รีเซ็ต MFA: "รีเซ็ต MFA ของ … ต้องระบุเหตุผลและจะถูกบันทึกใน Audit"
- ส่งมอบข้อมูล: "ส่งมอบข้อมูลตามคำขอ … ระบบจะบันทึก Hash และผู้รับ — ดำเนินการต่อ?"
