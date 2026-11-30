# Phase 2D — LLDP Walk, SNMPv3, Prometheus Mapping, Fault Propagation

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ (โค้ด + test parser/mock; ยังไม่ทดสอบอุปกรณ์จริง)** |
| วันที่ | 28 พฤศจิกายน 2569 |

## 1. LLDP-MIB Walk

- `collectSnmpDevice` ใช้ `session.table("1.0.8802.1.1.2.1.4.1")` (lldpRemTable)
- `parseLldpTable` แปลง row index (`timeMark.localPortNum.remIndex`) เป็น neighbor:
  - `sysName` (column 9), `portId` (column 7), `localPortNum`
- สร้าง `discovery_evidence(source=lldp)` + **proposed TopologyLink** (`origin=discovered`, `verified=false`)
- match อุปกรณ์ปลายทางด้วย `sysName`; interface local ตาม `ifIndex`, remote ตาม `ifName=portId`
- มี unit test parser (case ปกติ/Buffer/ไม่มี sysName)

## 2. SNMPv3

- `Device` เพิ่ม `snmpUser`, `snmpAuthEnc`, `snmpPrivEnc`, `snmpSecurityLevel`
- `PUT /devices/:id/snmp-credential` รองรับ:
  - `version=v2c` + community
  - `version=v3` + username + authKey/privKey + securityLevel
- เก็บ auth/priv เข้ารหัส AES-256-GCM; ไม่ส่งกลับ
- `createSnmpSession` ใช้ `snmp.createV3Session` (SHA/AES) ตาม level
- **ยังไม่ทดสอบกับอุปกรณ์ v3 จริง** (ไม่มีอุปกรณ์)

## 3. Prometheus Link Mapping

- `GET /topology/links/:id/metrics`:
  - `simulated` → 48 จุด
  - `prometheus` + interface → `prometheusUtilization(instance=mgmtIp, ifName, speed)` 24 ชม.
  - ไม่มีข้อมูล → `points=null` + note
- ใช้ mapping จาก `sourceInterface.ifName` / `ifHighSpeedMbps`
- ยังไม่ได้ทดสอบกับ Prometheus จริงใน CI (ใช้ mock adapter test เดิม)

## 4. Fault Propagation

- `GET /topology/views/:id/impact?deviceId=`
- BFS ตามทิศทาง link (source→target), จำกัด 500 อุปกรณ์
- คืน `affected[{deviceId,nodeId,label,depth}]`
- UI NodePanel: อุปกรณ์ critical → แสดง "Fault impact: กระทบ N อุปกรณ์" + ชื่อ 5 รายการแรก

## 5. หลักฐาน

- Typecheck 4/4
- Tests **90/90** (เพิ่ม LLDP parser 2 + impact + snapshot/metrics)
- E2E **31 ภาพ** · responsive **20 หน้า @390–1024**
- ตัวอย่าง impact: `demo-access-02` (critical) → กระทบ 1 อุปกรณ์ (AP-02)
- SNMP mock v2c ยังผ่าน (sysName/ifNumber)

## 6. ข้อจำกัด

1. LLDP table ยังไม่ทดสอบกับ agent จริง (parser + flow test แล้ว)
2. SNMPv3 ยังไม่ทดสอบกับอุปกรณ์จริง
3. Prometheus link query ยังไม่ทดสอบ end-to-end
4. Fault propagation แสดงเฉพาะ panel ยังไม่ highlight บนแผนที่
5. Snapshot ยัง manual; ยังไม่มี auto ตามการเปลี่ยนแปลง
6. ยังไม่มี UI ตั้ง SNMP credential

## 7. ตรวจรับ

```http
PUT /api/v1/devices/<id>/snmp-credential
{ "version": "v3", "username": "nms", "authKey": "...", "privKey": "...", "securityLevel": "authPriv" }

POST /api/v1/topology/devices/<id>/collect
GET  /api/v1/topology/views/<view>/impact?deviceId=<id>
GET  /api/v1/topology/links/<link>/metrics
```
เปิด `/topology` → คลิกอุปกรณ์สีแดง → ดู Fault impact
