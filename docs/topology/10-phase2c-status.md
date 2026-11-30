# Phase 2C — SNMP Collector, Link Metrics, Historical Topology

| รายการ | ค่า |
|---|---|
| สถานะ | **เสร็จ (SNMP v2c + metrics simulated + snapshot)** |
| วันที่ | 28 พฤศจิกายน 2569 |
| ข้อมูล | Demo/Mock — ยังไม่ทดสอบกับอุปกรณ์จริง |

## 1. SNMP Collector (v2c)

- ใช้ `net-snmp` (SNMP v1/v2c/v3) — รอบนี้รองรับ **v2c GET**
- ดึง `sysDescr`, `sysName`, `sysUpTime`, `ifNumber`
- Credential เก็บใน `Device.snmpCommunityEnc` (AES-256-GCM) + `snmpPort`
- `PUT /api/v1/devices/:id/snmp-credential` (inventory.write) — รับ community, port; ไม่ส่งค่ากลับ
- `POST /api/v1/topology/devices/:id/collect` (topology.write) — poll + เก็บ `discovery_evidence(source=snmp)` + audit
- ทดสอบกับ **mock SNMP agent** (net-snmp agent) ผ่าน test จริง: sysName/ifNumber ตรง

**ยังไม่ทำ:** LLDP-MIB walk, SNMPv3 (auth/priv), credential rotation UI, collector scheduler

## 2. Link Metrics

- `GET /api/v1/topology/links/:id/metrics`
- provider `simulated` → 48 จุด (24 ชม.) + `dataOrigin=simulated`
- provider `prometheus` → ยังไม่ map interface labels (คืน null + note)
- UI LinkPanel แสดง sparkline 24 ชม. และ Unknown อย่างถูกต้อง
- **ไม่แสดงค่า simulated เป็นค่าจริง** — ระบุ origin ชัดเจน

## 3. Historical Topology

- `topology_snapshots` เก็บ graph JSON + node/link count
- `POST /topology/views/:id/snapshot` (topology.write + audit)
- `GET /topology/views/:id/snapshots` (50 ล่าสุด)
- `GET /topology/snapshots/:id` (graph JSON)
- `GET /topology/snapshots/:id/diff?against=<id>` — added/removed nodes/links
- UI `/topology/history` + ปุ่ม Snapshot ใน Topology Workspace
- Seed snapshot 1 รายการ

## 4. หลักฐาน

- Typecheck 4/4
- Tests: **88/88** (SNMP mock + snapshot/diff + link metrics)
- E2E **31 ภาพ** · responsive **20 หน้า** @390–1024
- Graph: 15 nodes/17 links; link metrics 48 points (simulated)
- Snapshot: 15 nodes/17 links

## 5. ข้อจำกัด (Phase 2D)

1. LLDP/CDP ยังรับจาก collector ภายนอก (evidence API) — ยังไม่ walk LLDP-MIB ในตัว
2. SNMPv3 auth/priv ยังไม่รองรับ
3. Prometheus link mapping (interface labels) ยังไม่ทำ
4. Snapshot ยังไม่ auto ตามการเปลี่ยนแปลง/รายวัน
5. ยังไม่มี Fault Propagation
6. ยังไม่มี UI ตั้ง SNMP credential (ใช้ API)

## 6. ตรวจรับ

```powershell
# ตั้ง credential (dev)
# PUT /api/v1/devices/<id>/snmp-credential {"community":"public","port":161}
# POST /api/v1/topology/devices/<id>/collect

# ดู metrics
GET /api/v1/topology/links/<id>/metrics

# snapshot
POST /api/v1/topology/views/<id>/snapshot {"reason":"manual"}
GET  /api/v1/topology/views/<id>/snapshots
GET  /api/v1/topology/snapshots/<new>/diff?against=<old>
```

เปิด `/topology` → คลิกเส้นเชื่อม → ดูกราฟ 24 ชม. · กด **Snapshot** → `/topology/history`
