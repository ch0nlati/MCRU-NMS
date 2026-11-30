# MCRU NMS — Network Topology Module: Data Model (Phase 1)

| รายการ | ค่า |
|---|---|
| DB | PostgreSQL 16 + Prisma 6 |
| สถานะ | ข้อเสนอ — ยังไม่ migrate |

## 1. หลักการ

- **Device/Interface เป็น inventory กลาง** ใช้ร่วมกับ Fault/Config/Performance
- **Topology ไม่ duplicate device** — เก็บเฉพาะความสัมพันธ์/มุมมอง/layout
- **แยก discovered/manual** ด้วย `origin` + `confidence` + `verified`
- **Monitoring status ไม่เก็บถาวรใน Device** — คำนวณจาก alert/metrics ตอนอ่าน
- **Historical** เก็บ snapshot/delta ไม่เก็บ graph ทั้งก้อนทุกวินาที

## 2. ของเดิมที่ใช้ต่อ

```prisma
model Device {
  id, name, type, vendor, model, serial, mgmtIp,
  locationText, groupText, layer, parentId,
  status, origin, verifiedAt, ...
  interfaces Interface[]
}
model Interface {
  id, deviceId, ifIndex, ifName, ifAlias,
  ifHighSpeedMbps, ifSpeedBps, adminStatus, operStatus
}
```

**Gap ที่ต้องแก้:**
- `DeviceType` ยังขาด `load_balancer`, `virtual_machine`, `storage`, `internet_gateway`, `printer`, `other`
- `Device` ไม่มี `hostname`, `mgmtProtocol`, `lastSeen`, `cpuPct`, `memPct` (ควรมาจาก monitoring ไม่ใช่ inventory — เก็บเฉพาะ `hostname/mgmtProtocol`)
- `DeviceStatus` เป็นสถานะ verification ไม่ใช่ operational status

## 3. โมเดลใหม่ (ข้อเสนอ)

### 3.1 TopologyView

```prisma
model TopologyView {
  id          String   @id @default(uuid()) @db.Uuid
  name        String
  mode        TopologyMode   // hierarchy|physical|logical|l2|l3|wan|vlan|datacenter|multisite
  description String?
  filterJson  Json?          // location/type/group
  isDefault   Boolean  @default(false)
  version     Int      @default(1)
  createdById String?  @db.Uuid
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  nodes       TopologyNode[]
  groups      TopologyGroup[]
  @@unique([name])
  @@map("topology_views")
}
```

### 3.2 TopologyNode / Group

```prisma
model TopologyGroup {
  id        String  @id @default(uuid()) @db.Uuid
  viewId    String  @db.Uuid
  name      String
  kind      String  // site|building|rack|vlan|zone
  parentId  String? @db.Uuid
  collapsed Boolean @default(false)
  view      TopologyView @relation(...)
}

model TopologyNode {
  id        String  @id @default(uuid()) @db.Uuid
  viewId    String  @db.Uuid
  deviceId  String? @db.Uuid      // null = internet/cloud/unknown/group
  kind      String  // device|internet|cloud|unknown|group
  label     String?
  groupId   String? @db.Uuid
  x         Float   @default(0)
  y         Float   @default(0)
  width     Float?
  height    Float?
  collapsed Boolean @default(false)
  @@unique([viewId, deviceId])
  @@index([viewId])
}
```

### 3.3 TopologyLink (global physical/logical)

```prisma
enum TopologyMedia { ethernet fiber wireless wan vlan logical }
enum TopologyLayer { l1 l2 l3 }
enum TopologyLinkKind { access trunk lacp lag logical wan }
enum TopologyOrigin { manual discovered imported }
enum LinkOperStatus { up down degraded unknown }

model TopologyLink {
  id                String  @id @default(uuid()) @db.Uuid
  sourceDeviceId    String  @db.Uuid
  sourceInterfaceId String? @db.Uuid
  targetDeviceId    String  @db.Uuid
  targetInterfaceId String? @db.Uuid
  media             TopologyMedia
  layer             TopologyLayer
  kind              TopologyLinkKind
  status            LinkOperStatus @default(unknown)
  origin            TopologyOrigin @default(manual)
  confidence        Float?
  verified          Boolean @default(false)
  verifiedById      String? @db.Uuid
  verifiedAt        DateTime?
  metadata          Json?    // speed, vlan, notes (ไม่ใส่ credential)
  firstSeen         DateTime @default(now())
  lastSeen          DateTime @default(now())
  createdById       String? @db.Uuid
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt
  @@unique([sourceDeviceId, sourceInterfaceId, targetDeviceId, targetInterfaceId, kind])
  @@index([sourceDeviceId])
  @@index([targetDeviceId])
  @@map("topology_links")
}
```

**Link metrics** (utilization/loss/latency) ไม่เก็บในตารางนี้ — อ่านจาก metrics provider/Prometheus ตาม `sourceInterfaceId`/`targetInterfaceId`; historical เก็บ snapshot

### 3.4 Historical

```prisma
model TopologySnapshot {
  id        String   @id @default(uuid()) @db.Uuid
  viewId    String?  @db.Uuid
  takenAt   DateTime @default(now())
  reason    String   // scheduled|manual|change
  graphHash String
  graphJson Json
  @@index([viewId, takenAt])
  @@map("topology_snapshots")
}

model TopologyChange {
  id        String   @id @default(uuid()) @db.Uuid
  snapshotId String? @db.Uuid
  entityType String  // device|link|node
  entityId  String
  changeType String  // add|remove|update
  beforeJson Json?
  afterJson  Json?
  actorId    String? @db.Uuid
  createdAt  DateTime @default(now())
  @@index([createdAt])
  @@map("topology_changes")
}
```

### 3.5 Discovery Evidence / Credentials

```prisma
enum DiscoverySource { icmp snmp lldp cdp arp mac routing manual }

model DiscoveryEvidence {
  id          String  @id @default(uuid()) @db.Uuid
  scopeId     String? @db.Uuid
  deviceId    String? @db.Uuid
  source      DiscoverySource
  payload     Json    // neighbor/if/route (ห้ามมี credential)
  confidence  Float?
  collectedAt DateTime @default(now())
  @@index([deviceId, source])
  @@map("discovery_evidence")
}

model SnmpCredential {
  id           String  @id @default(uuid()) @db.Uuid
  deviceId     String? @db.Uuid
  version      String  // v2c|v3
  communityEnc String? // v2c เข้ารหัส
  authEnc      String? // v3
  privEnc      String?
  createdById  String? @db.Uuid
  rotatedAt    DateTime?
  @@index([deviceId])
  @@map("snmp_credentials")
}
```

## 4. Status ที่ไม่ควรเก็บใน DB

| ค่า | แหล่ง |
|---|---|
| device online/down | Alert/Core availability + metrics last sample |
| CPU/RAM | monitoring provider |
| interface up/down | Interface.operStatus |
| link utilization/loss/latency | Prometheus/SNMP adapter |
| link up/down | Interface + alerts |

API response รวมเป็น `status` + `dataOrigin` + `lastUpdated` โดยไม่เขียนทับ Device

## 5. Index / Performance

- graph read: `TopologyNode(viewId)`, `TopologyLink(sourceDeviceId/targetDeviceId)`
- history: `(viewId, takenAt)`, `(createdAt)`
- evidence: `(deviceId, source)`, `(scopeId, collectedAt)`
- partition/snapshot retention เมื่อ graph ใหญ่ (>2,000 nodes)

## 6. Migration Plan (Phase 2)

1. เพิ่ม enum values + models ข้างต้น
2. Seed demo view/nodes/links (ติด `origin=demo`/`simulated`)
3. Backfill nodes จาก Device ปัจจุบัน (hierarchy view)
4. API อ่านจาก topology models; ไม่แตะ Monitoring tables
5. เพิ่ม tests สำหรับ CRUD/link uniqueness/status resolver
