# MCRU NMS — Network Topology Module: UI/UX Wireframe (Phase 1)

## 1. หน้าจอหลัก: Topology Map (NOC Style)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ MCRU-NMS / Topology      [Hierarchy][Physical][Logical][DC]   ⚙  👤       │
├────────────────────────────────────────────────────────────────────────────┤
│ [Total 120] [Online 110] [Offline 3] [Warning 5] [Links 180] [Failed 4]   │
├────────────────────────────────────────────────────────────────────────────┤
│ [🔎 Search name/IP] [Type ▼] [Location ▼] [Status ▼] [Group ▼] [Export]  │
├───────────────────────────────────────────────┬────────────────────────────┤
│                                               │  Device Panel              │
│          NETWORK TOPOLOGY CANVAS              │  core-01                   │
│                                               │  Type: Core Switch         │
│   [Internet]                                  │  IP: 10.0.0.1              │
│       │                                       │  Vendor: ...               │
│   [Firewall]──[Core-01]═══[Core-02]           │  Status: Online            │
│       │            │           │              │  CPU 21% / RAM 44%         │
│   [Dist-01]    [Dist-02]   [Dist-03]          │  Interfaces: 24 up/0 down  │
│       │            │           │              │  Last seen: 2s ago         │
│   [Access]      [Access]    [Access]          │  [Open Alerts] [History]   │
│                                               │                            │
│   Legend: ●Online ●Warning ●Degraded ●Down ●Unknown                       │
├───────────────────────────────────────────────┴────────────────────────────┤
│ Alert rail: 🔴 core-02 link down · 🟠 dist-03 CPU 92% · ...               │
└────────────────────────────────────────────────────────────────────────────┘
```

## 2. โหมดการแสดงผล 4 รูปแบบ

| โหมด | ลำดับชั้น | ใช้เมื่อ |
|---|---|---|
| **Hierarchical** | Internet→FW→Core→Dist→Access→End | ภาพรวมผู้บริหาร/NOC |
| **Physical** | Device+Port+Cable+Speed | ตรวจสาย/พอร์ตจริง |
| **Logical** | VLAN/Subnet/Gateway/Routing | ตรวจ segmentation |
| **Data Center** | Backbone/Server/Storage/FW/LB | ห้อง Data Center |

เพิ่มภายหลัง: L2/L3, WAN/LAN, VLAN, Multi-Site (ใช้ layout ต่างกันในโมดูล view)

## 3. Canvas

- React Flow: node/edge, zoom 10–200%, fit view, mini-map
- Auto-layout เริ่มต้น (hierarchical/layered) + บันทึก manual drag ต่อ view
- Cluster/group: ยุบ/ขยายได้, แสดงจำนวนซ่อน
- Node: icon ตามชนิด + ชื่อ + IP (ถ้ามี) + status ring + alert badge
- Edge: สีตาม status, style ตาม media (fiber/wireless/WAN), label speed ถ้า zoom พอ
- คลิก node → Device Panel; คลิก edge → Link Panel
- Double-click group → zoom เข้า
- Drag/node movement บันทึก debounce + version conflict

## 4. สีสถานะ (ต้องมีข้อความ/ไอคอนร่วม ไม่ใช้สีอย่างเดียว)

| สถานะ | สี | ตัวอย่าง |
|---|---|---|
| Online | เขียว | ปกติ |
| Warning | เหลือง | CPU/RAM/bandwidth เกิน warning |
| Degraded | ส้ม | interface down บางส่วน/loss สูง |
| Critical/Down | แดง | อุปกรณ์/link down |
| Unknown | เทา | ไม่มีข้อมูล monitoring |

ทุก panel แสดง `source: real/simulated/demo` และ `lastUpdated`

## 5. Device Panel

- Header: name, type icon, status + origin
- Tabs: Overview / Interfaces / Alerts / History
- Fields: IP, hostname, vendor/model, location, mgmt protocol, lastSeen, CPU/RAM, interface up/down
- ไม่มีข้อมูล = "Unknown / Not Configured"
- ปุ่ม: Open Device, View Alerts, History, Edit (ตามสิทธิ์)
- ห้ามแสดง SNMP community/secret

## 6. Link Panel

- Source → Target + interface names
- Media/kind/layer, speed, utilization, loss, latency, errors/discards, status, lastUpdated
- Sparkline 24h (จาก metrics API)
- ปุ่ม Verify (discovered), Edit metadata, Delete (manual + สิทธิ์)
- ถ้า discovered: แสดง confidence + evidence source (LLDP/CDP/SNMP)

## 7. Toolbar / Filters

- Search name/IP/hostname (debounce 300ms)
- Type multi-select, Location, Status, Group, Origin (real/demo)
- Toggle labels, edge labels, mini-map
- Export SVG/PNG/JSON
- Refresh + last updated
- Filter ต้องอยู่ใน URL query เพื่อแชร์มุมมองได้

## 8. Summary Cards

Total Devices · Online · Offline · Warning · Total Links · Active Links · Failed Links · Critical Alerts
- คลิกการ์ด → filter canvas
- คลิก critical → Alert Management

## 9. Dark/Light Mode

- ใช้ CSS variables/`data-theme`
- พื้น canvas dark: #0B1220, grid subtle, node card #111827
- Light: #F8FAFC, node white
- สีสถานะต้องผ่าน contrast ≥4.5:1 สำหรับข้อความ
- จำค่า theme ใน localStorage + ตาม system

## 10. Responsive

- ≥1280: 3 คอลัมน์ (canvas + panel)
- 768–1279: panel เป็น drawer
- <768: canvas เต็มจอ + bottom sheet; toolbar scroll แนวนอน
- ไม่บังคับแก้ topology บนมือถือ (ดูอย่างเดียว) ใน Phase 2

## 11. Accessibility

- Keyboard: Tab ไป node, Enter เปิด panel, +/- zoom, 0 fit
- aria-label บน node/edge, role="button"
- แจ้งสถานะด้วยข้อความ ไม่ใช้สีอย่างเดียว
- ลด motion ตาม prefers-reduced-motion

## 12. Performance UX

- >500 nodes: cluster ตาม group + render viewport
- Loading skeleton, empty state, error state พร้อม retry
- แสดง banner "Demo Data" เมื่อ origin=demo/simulated
- ป้องกัน layout กระตุก: บันทึกตำแหน่งเมื่อ drag end ไม่ใช่ทุก pixel

## 13. Acceptance (UI)

- [ ] 4 โหมดสลับได้และ layout แยกกัน
- [ ] zoom/pan/drag/search/filter/detail panel
- [ ] status legend ตรงตาม resolver
- [ ] dark/light + responsive 390/768/1280
- [ ] demo badge ชัดเจน
- [ ] screenshots + Playwright test
