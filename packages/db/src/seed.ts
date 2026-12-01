import { createHash } from "node:crypto";
import { PERMISSIONS, ROLE_DEFS } from "@mcru/shared";
import { prisma } from "./index.ts";
import { seedEquipmentLookups } from "./seedEquipment.ts";

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "ChangeMe!2569";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_SEED !== "true") {
    throw new Error("ปฏิเสธการ seed ใน production (ตั้ง ALLOW_PROD_SEED=true ถ้าจำเป็นจริง)");
  }

  for (const code of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: code },
    });
  }
  const permissions = await prisma.permission.findMany();
  const permissionId = new Map(permissions.map((p) => [p.code, p.id]));

  for (const def of ROLE_DEFS) {
    const role = await prisma.role.upsert({
      where: { code: def.code },
      update: { nameTh: def.nameTh },
      create: { code: def.code, nameTh: def.nameTh },
    });
    const wanted = def.permissions
      .map((code) => permissionId.get(code))
      .filter((id): id is string => Boolean(id));
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (wanted.length > 0) {
      await prisma.rolePermission.createMany({
        data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })),
        skipDuplicates: true,
      });
    }
  }

  const passwordHash = await Bun.password.hash(SEED_PASSWORD, { algorithm: "argon2id" });
  const users = [
    { username: "admin", fullName: "ผู้ดูแลระบบ", roles: ["super_admin", "approver"], email: "admin@mcru.local" },
    { username: "netadmin", fullName: "สมชาย ใจดี", roles: ["network_admin", "approver"], email: "netadmin@mcru.local" },
    { username: "operator", fullName: "สมหญิง ตั้งใจ", roles: ["operator"], email: "operator@mcru.local" },
    { username: "viewer", fullName: "ผู้บริหาร (อ่านอย่างเดียว)", roles: ["management"], email: "viewer@mcru.local" },
    { username: "approver2", fullName: "ผู้อนุมัติ (สำรอง)", roles: ["approver"], email: "approver2@mcru.local" },
    { username: "security", fullName: "ผู้ดูแลความปลอดภัย", roles: ["security_admin"], email: "security@mcru.local" },
  ] as const;

  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { username: u.username },
      update: { fullName: u.fullName, isActive: true, email: u.email },
      create: { username: u.username, fullName: u.fullName, email: u.email, passwordHash },
    });
    const roles = await prisma.role.findMany({ where: { code: { in: [...u.roles] } } });
    await prisma.userRole.deleteMany({ where: { userId: user.id } });
    await prisma.userRole.createMany({
      data: roles.map((r) => ({ userId: user.id, roleId: r.id })),
      skipDuplicates: true,
    });
  }

  const devices = [
    {
      name: "sim-core-01",
      type: "core_switch" as const,
      layer: "core" as const,
      vendor: "SimVendor",
      model: "SIM-100G",
      mgmtIp: "192.0.2.10",
      locationText: "ศูนย์ข้อมูล",
      origin: "simulated" as const,
      status: "verified" as const,
      firmwareVersion: "sim-1.0.0",
    },
    {
      name: "sim-dist-aks-01",
      type: "distribution_switch" as const,
      layer: "distribution" as const,
      vendor: "SimVendor",
      model: "SIM-10G",
      mgmtIp: "198.51.100.20",
      locationText: "อาคาร ICT",
      origin: "simulated" as const,
      status: "verified" as const,
    },
    {
      name: "sim-ap-aks-114",
      type: "access_point" as const,
      layer: "access" as const,
      vendor: "SimVendor",
      model: "SIM-AP",
      mgmtIp: "203.0.113.57",
      locationText: "อาคาร ICT · ห้อง 204",
      origin: "simulated" as const,
      status: "verified" as const,
    },
    {
      name: "sim-edge-fw-01",
      type: "firewall" as const,
      layer: "core" as const,
      vendor: "SimVendor",
      model: "SIM-FW",
      mgmtIp: "192.0.2.1",
      locationText: "ศูนย์ข้อมูล",
      origin: "simulated" as const,
      status: "manual" as const,
    },
  ];

  const deviceByName = new Map<string, string>();
  for (const d of devices) {
    const dev = await prisma.device.upsert({
      where: { name: d.name },
      update: { ...d, parentId: null },
      create: { ...d },
    });
    deviceByName.set(d.name, dev.id);
  }
  const coreId = deviceByName.get("sim-core-01")!;
  const distId = deviceByName.get("sim-dist-aks-01")!;
  const apId = deviceByName.get("sim-ap-aks-114")!;

  await prisma.device.update({ where: { id: distId }, data: { parentId: coreId } });
  await prisma.device.update({ where: { id: apId }, data: { parentId: distId } });

  const ifaces = [
    { ifIndex: 1, ifName: "Gi1/0/1", ifAlias: "uplink-to-fw", ifHighSpeedMbps: 10000, operStatus: "up" },
    { ifIndex: 2, ifName: "Gi1/0/2", ifAlias: "to-dist-aks", ifHighSpeedMbps: 10000, operStatus: "up" },
    { ifIndex: 3, ifName: "Gi1/0/3", ifAlias: "to-dist-lib", ifHighSpeedMbps: 10000, operStatus: "down" },
  ];
  for (const i of ifaces) {
    await prisma.interface.upsert({
      where: { deviceId_ifIndex: { deviceId: coreId, ifIndex: i.ifIndex } },
      update: i,
      create: { ...i, deviceId: coreId },
    });
  }

  const rule = await prisma.alertRule.upsert({
    where: { name: "Utilization WAN > 80% ต่อเนื่อง 15 นาที" },
    update: {},
    create: {
      name: "Utilization WAN > 80% ต่อเนื่อง 15 นาที",
      metric: "if_utilization",
      operator: ">",
      threshold: 80,
      durationSec: 900,
      severity: "high",
      status: "approved",
    },
  });

  await prisma.alert.upsert({
    where: { id: "00000000-0000-4000-8000-0000000000a1" },
    update: {},
    create: {
      id: "00000000-0000-4000-8000-0000000000a1",
      ruleId: rule.id,
      deviceId: apId,
      severity: "high",
      state: "open",
      fingerprint: "sim-ap-down-114",
      value: 1,
      message: "sim-ap-aks-114 ไม่ตอบสนอง SNMP ต่อเนื่อง 3 รอบ",
      startedAt: new Date(Date.now() - 52 * 60_000),
    },
  });

  const incident = await prisma.incident.upsert({
    where: { no: "INC-2569-0042" },
    update: {},
    create: {
      no: "INC-2569-0042",
      severity: "high",
      status: "investigating",
      channel: "nms",
      detectedByNms: true,
      deviceId: apId,
      reporter: "ระบบ NMS",
      department: "งานบริการเครือข่าย",
      locationText: "อาคาร ICT · sim-ap-aks-114 · uplink",
      symptom: "AP ไม่ตอบสนอง SNMP ต่อเนื่อง 3 รอบ ผู้ใช้ 12 คนหลุด",
      impactScope: "นักศึกษา/บุคลากรห้อง 204–206 ประมาณ 40 คน",
      startedAt: new Date(Date.now() - 52 * 60_000),
    },
  });

  const steps = [
    { stepNo: 1, startedAt: new Date(Date.now() - 52 * 60_000), endedAt: new Date(Date.now() - 47 * 60_000) },
    { stepNo: 2, startedAt: new Date(Date.now() - 47 * 60_000), endedAt: new Date(Date.now() - 41 * 60_000) },
    { stepNo: 3, startedAt: new Date(Date.now() - 40 * 60_000) },
  ];
  await prisma.incidentStep.createMany({
    data: steps.map((s) => ({ ...s, incidentId: incident.id })),
    skipDuplicates: true,
  });

  const alert = await prisma.alert.findUnique({ where: { id: "00000000-0000-4000-8000-0000000000a1" } });
  if (alert) {
    await prisma.incidentAlert.upsert({
      where: { incidentId_alertId: { incidentId: incident.id, alertId: alert.id } },
      update: {},
      create: { incidentId: incident.id, alertId: alert.id },
    });
  }

  console.log("seed complete");
  console.log(`users: admin/netadmin/operator/viewer · password (dev): ${SEED_PASSWORD}`);
  console.log(`devices: ${devices.length} · incident: INC-2569-0042`);
}

async function seedChanges() {
  const core = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
  const netadmin = await prisma.user.findUnique({ where: { username: "netadmin" } });
  if (!core || !netadmin) return;

  const content = [
    "hostname sim-core-01",
    "!",
    "vlan 10",
    " name USERS",
    "vlan 20",
    " name SERVERS",
    "!",
    "interface GigabitEthernet1/0/1",
    " description uplink-to-fw",
    " switchport mode trunk",
    "!",
    "interface GigabitEthernet1/0/2",
    " description to-dist-aks",
    " switchport mode trunk",
    "!",
    "end",
  ].join("\n");
  const sha256 = createHash("sha256").update(content, "utf8").digest("hex");

  let backup = await prisma.configBackup.findFirst({ where: { deviceId: core.id, filename: "sim-core-01.cfg" } });
  if (!backup) {
    backup = await prisma.configBackup.create({
      data: { deviceId: core.id, filename: "sim-core-01.cfg", content, sha256, source: "manual" },
    });
  }

  const windowStart = new Date(Date.now() + 86_400_000);
  const windowEnd = new Date(Date.now() + 90_000_000);
  const demoChange = await prisma.change.upsert({
    where: { no: "CHG-2569-0001" },
    update: {},
    create: {
      no: "CHG-2569-0001",
      title: "เพิ่ม VLAN 40 สำหรับอาคารเรียนใหม่",
      deviceId: core.id,
      requestorId: netadmin.id,
      description: "เพิ่ม VLAN และ trunk ให้อาคารเรียนใหม่",
      reason: "รองรับอาคารเรียนใหม่ที่เปิดใช้งานเดือนหน้า",
      impact: "ผู้ใช้ VLAN 10 อาจหลุดไม่เกิน 5 นาที",
      risk: "medium",
      windowStart,
      windowEnd,
      rollbackPlan: "restore config จาก backup แล้ว reload",
      backupId: backup.id,
      status: "pending_approval",
    },
  });
  const existingNote = await prisma.notification.findFirst({
    where: { userId: netadmin.id, link: `/changes/${demoChange.id}` },
  });
  if (!existingNote) {
    await prisma.notification.create({
      data: {
        userId: netadmin.id,
        type: "change.submitted",
        title: `Change ${demoChange.no} อยู่ระหว่างรออนุมัติ`,
        body: demoChange.title,
        link: `/changes/${demoChange.id}`,
      },
    });
  }

  const existingWindow = await prisma.maintenanceWindow.findFirst({ where: { title: "ปรับ firmware Core Switch (ตัวอย่าง)" } });
  if (!existingWindow) {
    await prisma.maintenanceWindow.create({
      data: {
        title: "ปรับ firmware Core Switch (ตัวอย่าง)",
        startsAt: windowStart,
        endsAt: windowEnd,
        scopeType: "device",
        deviceId: core.id,
        reason: "ปรับ firmware ตามแผน",
        approvedById: netadmin.id,
      },
    });
  }
}

async function seedIpam() {
  const core = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
  const ap = await prisma.device.findFirst({ where: { name: "sim-ap-aks-114" } });
  const subnets = [
    { cidr: "192.0.2.0/24", name: "SIM Management", vlanId: 99, gateway: "192.0.2.1", purpose: "จัดการอุปกรณ์จำลอง" },
    { cidr: "192.168.10.0/24", name: "VLAN USERS", vlanId: 10, gateway: "192.168.10.1", purpose: "ผู้ใช้ทั่วไป" },
    { cidr: "203.0.113.0/24", name: "SIM WAN", vlanId: null, gateway: "203.0.113.1", purpose: "ลิงก์ภายนอกจำลอง" },
  ];
  const byCidr = new Map<string, string>();
  for (const s of subnets) {
    const subnet = await prisma.ipSubnet.upsert({
      where: { cidr: s.cidr },
      update: { name: s.name, vlanId: s.vlanId, gateway: s.gateway, purpose: s.purpose },
      create: s,
    });
    byCidr.set(s.cidr, subnet.id);
  }

  const entries: Array<{ cidr: string; ip: string; status: string; deviceId?: string; note?: string }> = [
    { cidr: "192.0.2.0/24", ip: "192.0.2.1", status: "reserved", note: "Gateway" },
    ...(core ? [{ cidr: "192.0.2.0/24", ip: core.mgmtIp, status: "used", deviceId: core.id, note: "Core management" }] : []),
    { cidr: "192.168.10.0/24", ip: "192.168.10.1", status: "reserved", note: "Gateway" },
    { cidr: "192.168.10.0/24", ip: "192.168.10.10", status: "used", note: "เวิร์กสเตชันตัวอย่าง" },
    { cidr: "192.168.10.0/24", ip: "192.168.10.11", status: "reserved", note: "เครื่องพิมพ์" },
    { cidr: "203.0.113.0/24", ip: "203.0.113.1", status: "reserved", note: "Gateway" },
    ...(ap ? [{ cidr: "203.0.113.0/24", ip: ap.mgmtIp, status: "used", deviceId: ap.id, note: "AP management" }] : []),
  ];
  for (const e of entries) {
    const subnetId = byCidr.get(e.cidr);
    if (!subnetId) continue;
    await prisma.ipAddress.upsert({
      where: { subnetId_ip: { subnetId, ip: e.ip } },
      update: { status: e.status, deviceId: e.deviceId ?? null, note: e.note ?? null },
      create: { subnetId, ip: e.ip, status: e.status, deviceId: e.deviceId ?? null, note: e.note ?? null },
    });
  }
}

async function seedPhase5() {
  await prisma.device.updateMany({ where: { name: "sim-core-01" }, data: { snmpVersion: "3" } });
  await prisma.device.updateMany({ where: { name: "sim-dist-aks-01" }, data: { snmpVersion: "3" } });
  await prisma.device.updateMany({
    where: { name: "sim-ap-aks-114" },
    data: { snmpVersion: "2c", snmpDefaultCommunity: true },
  });
  await prisma.device.updateMany({
    where: { name: "sim-edge-fw-01" },
    data: { snmpVersion: "2c", mgmtExposed: true },
  });

  const core = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
  if (core) {
    const interfaces = await prisma.interface.findMany({ where: { deviceId: core.id }, orderBy: { ifIndex: "asc" } });
    const yesterday = new Date();
    yesterday.setUTCHours(0, 0, 0, 0);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    for (let index = 0; index < interfaces.length; index++) {
      const iface = interfaces[index]!;
      for (let offset = 0; offset < 90; offset++) {
        if (index === 2 && offset < 5) continue; // เว้นข้อมูลเพื่อทดสอบความครบถ้วน
        const date = new Date(yesterday.getTime() - offset * 86_400_000);
        const base = 60_000_000_000 + index * 8_000_000_000;
        const wave = Math.round(Math.sin((offset / 7) * Math.PI) * 15_000_000_000);
        const inBytes = BigInt(base + wave + (offset % 5) * 500_000_000);
        const outBytes = BigInt(Math.round(Number(inBytes) * 0.42));
        await prisma.trafficDaily.upsert({
          where: { interfaceId_date: { interfaceId: iface.id, date } },
          update: { inBytes, outBytes, source: "simulated" },
          create: { interfaceId: iface.id, date, inBytes, outBytes, source: "simulated" },
        });
      }
    }
  }

  const seeded = await prisma.securityEvent.count({ where: { source: "seed" } });
  if (seeded === 0) {
    const now = new Date();
    await prisma.securityEvent.createMany({
      data: [
        {
          source: "seed",
          severity: "high",
          title: "ตรวจพบการสแกนพอร์ตจากภายนอก",
          description: "SIEM พบการสแกนพอร์ต 22/3389 จาก IP ภายนอก",
          stage: 3,
          status: "open",
          flagsLegal: true,
          flagsPdpa: false,
          reportDueAt: new Date(now.getTime() + 20 * 3600_000),
          lessonDueAt: new Date(now.getTime() + 6 * 86_400_000),
        },
        {
          source: "seed",
          severity: "medium",
          title: "เข้าสู่ระบบอุปกรณ์ผิดปกติหลายครั้ง",
          description: "พบ login ล้มเหลว 5 ครั้งภายใน 2 นาที (ต้องประสาน DPO)",
          stage: 2,
          status: "open",
          flagsLegal: false,
          flagsPdpa: true,
          lessonDueAt: new Date(now.getTime() + 5 * 86_400_000),
        },
        {
          source: "seed",
          severity: "low",
          title: "อัปเดตซิกเนเจอร์ Wazuh ล่าช้า",
          description: "ซิกเนเจอร์ล่าช้ากว่า 24 ชั่วโมง",
          stage: 7,
          status: "closed",
          flagsLegal: false,
          flagsPdpa: false,
        },
      ],
    });
  }
}

async function seedPhase5b() {
  const existingHold = await prisma.legalHold.findFirst({ where: { caseNo: "คดีตัวอย่าง 2569/001" } });
  if (!existingHold) {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - 30);
    const end = new Date();
    end.setUTCHours(23, 59, 59, 0);
    const hold = await prisma.legalHold.create({
      data: {
        caseNo: "คดีตัวอย่าง 2569/001",
        title: "เก็บข้อมูลจราจรตามหมายเรียก (ตัวอย่าง)",
        agency: "สำนักงานตำรวจแห่งชาติ (ตัวอย่าง)",
        letterRef: "ทดสอบ 001/2569",
        scopeStart: start,
        scopeEnd: end,
        expiresAt: end,
        dataTypes: ["traffic"],
        status: "active",
        approvedAt: new Date(),
      },
    });
    await prisma.disclosureRequest.create({
      data: {
        caseNo: "คดีตัวอย่าง 2569/001",
        agency: "สำนักงานตำรวจแห่งชาติ (ตัวอย่าง)",
        requesterName: "เจ้าหน้าที่ทดสอบ",
        letterRef: "ทดสอบ 001/2569",
        holdId: hold.id,
        scopeStart: start,
        scopeEnd: end,
        dataTypes: ["traffic"],
        status: "pending",
        recipientName: "เจ้าหน้าที่ทดสอบ",
      },
    });
  }
  const existingIntegration = await prisma.integration.findFirst({ where: { type: "wazuh", name: "Wazuh (ตัวอย่าง)" } });
  if (!existingIntegration) {
    await prisma.integration.create({
      data: {
        type: "wazuh",
        name: "Wazuh (ตัวอย่าง)",
        baseUrl: "http://127.0.0.1:55000/security/events",
        enabled: false,
        lastStatus: "ยังไม่ได้เชื่อม",
      },
    });
  }
}

async function seedPhase5d() {
  const ap = await prisma.device.findFirst({ where: { name: "sim-ap-aks-114" } });
  const edge = await prisma.device.findFirst({ where: { name: "sim-edge-fw-01" } });
  const count = await prisma.vulnerability.count();
  if (count === 0) {
    await prisma.vulnerability.createMany({
      data: [
        {
          title: "SNMPv2c เปิดใช้งานบน Access Point",
          severity: "high",
          cveId: "CVE-2022-0001",
          cvss: 7.5,
          deviceId: ap?.id ?? null,
          affectedVersion: "sim-1.0.0",
          fixedVersion: "sim-1.0.2",
          dueAt: new Date(Date.now() + 7 * 86_400_000),
          note: "ควรเปลี่ยนเป็น SNMPv3",
        },
        {
          title: "เฟิร์มแวร์ Firewall ล้าสมัย",
          severity: "medium",
          cvss: 5.3,
          deviceId: edge?.id ?? null,
          dueAt: new Date(Date.now() + 30 * 86_400_000),
          note: "ตรวจสอบกับผู้ขาย",
        },
      ],
    });
  }
  const period = new Date().toISOString().slice(0, 7);
  const review = await prisma.firewallReview.findFirst({ where: { period } });
  if (!review && edge) {
    await prisma.firewallReview.create({
      data: {
        period,
        deviceId: edge.id,
        reviewer: "ผู้ดูแลความปลอดภัย",
        totalRules: 120,
        unusedRules: 12,
        findings: "พบกฎที่ไม่ได้ใช้งาน 12 รายการ และกฎเปิดกว้าง 2 รายการ",
      },
    });
  }
}

async function seedTopology() {
  const demoDevices = [
    { name: "demo-internet", type: "internet_gateway", layer: "appliance", ip: "10.99.0.1", ifs: ["WAN0", "LAN0"] },
    { name: "demo-fw-01", type: "firewall", layer: "core", ip: "10.99.0.2", ifs: ["Gi0/1", "Gi0/2", "Gi0/3"] },
    { name: "demo-core-01", type: "core_switch", layer: "core", ip: "10.99.0.11", ifs: ["Te1/0/1", "Te1/0/2", "Te1/0/3", "Te1/0/4"] },
    { name: "demo-core-02", type: "core_switch", layer: "core", ip: "10.99.0.12", ifs: ["Te1/0/1", "Te1/0/2", "Te1/0/3", "Te1/0/4"] },
    { name: "demo-dist-01", type: "distribution_switch", layer: "distribution", ip: "10.99.0.21", ifs: ["Te1/0/1", "Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-dist-02", type: "distribution_switch", layer: "distribution", ip: "10.99.0.22", ifs: ["Te1/0/1", "Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-dist-03", type: "distribution_switch", layer: "distribution", ip: "10.99.0.23", ifs: ["Te1/0/1", "Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-access-01", type: "access_switch", layer: "access", ip: "10.99.0.31", ifs: ["Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-access-02", type: "access_switch", layer: "access", ip: "10.99.0.32", ifs: ["Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-access-03", type: "access_switch", layer: "access", ip: "10.99.0.33", ifs: ["Gi1/0/1", "Gi1/0/2"] },
    { name: "demo-wlc-01", type: "wireless_controller", layer: "distribution", ip: "10.99.0.41", ifs: ["Gi1/0/1"] },
    { name: "demo-ap-01", type: "access_point", layer: "access", ip: "10.99.0.51", ifs: ["Gi0/1"] },
    { name: "demo-ap-02", type: "access_point", layer: "access", ip: "10.99.0.52", ifs: ["Gi0/1"] },
    { name: "demo-srv-01", type: "server", layer: "server", ip: "10.99.0.61", ifs: ["eth0", "eth1"] },
    { name: "demo-lb-01", type: "load_balancer", layer: "server", ip: "10.99.0.62", ifs: ["eth0", "eth1"] },
  ] as const;

  for (const d of demoDevices) {
    await prisma.device.upsert({
      where: { name: d.name },
      update: { origin: "simulated" },
      create: {
        name: d.name,
        type: d.type,
        layer: d.layer,
        mgmtIp: d.ip,
        vendor: "Demo Vendor",
        model: "DEMO-1",
        locationText: "Demo Building",
        groupText: "Demo Network",
        origin: "simulated",
        status: "manual",
        firmwareVersion: "demo-1.0",
        interfaces: {
          create: d.ifs.map((ifName, index) => ({
            ifIndex: index + 1,
            ifName,
            ifAlias: "Demo interface",
            ifHighSpeedMbps: d.name.includes("core") ? 10000 : 1000,
            adminStatus: "up",
            operStatus: "up",
          })),
        },
      },
    });
  }

  const devices = await prisma.device.findMany({ where: { name: { startsWith: "demo-" } }, include: { interfaces: true } });
  const byName = new Map(devices.map((d) => [d.name, d]));
  const ifOf = (deviceName: string, ifName: string) =>
    byName.get(deviceName)?.interfaces.find((i) => i.ifName === ifName)?.id ?? null;

  const hierarchy: Record<string, [number, number]> = {
    "demo-internet": [600, 0],
    "demo-fw-01": [600, 120],
    "demo-core-01": [400, 240],
    "demo-core-02": [800, 240],
    "demo-dist-01": [250, 370],
    "demo-dist-02": [600, 370],
    "demo-dist-03": [950, 370],
    "demo-lb-01": [1150, 370],
    "demo-access-01": [150, 500],
    "demo-access-02": [400, 500],
    "demo-access-03": [800, 500],
    "demo-wlc-01": [1050, 500],
    "demo-srv-01": [1150, 500],
    "demo-ap-01": [150, 630],
    "demo-ap-02": [400, 630],
  };
  const grid: Record<string, [number, number]> = {};
  demoDevices.forEach((d, index) => {
    grid[d.name] = [100 + (index % 4) * 270, 80 + Math.floor(index / 4) * 170];
  });

  const viewDefs = [
    { name: "Demo - Hierarchical", mode: "hierarchy", desc: "Internet to access (demo)", pos: hierarchy, group: false },
    { name: "Demo - Physical", mode: "physical", desc: "Ports, cables, media (demo)", pos: grid, group: false },
    { name: "Demo - Logical", mode: "logical", desc: "VLAN/zone groups (demo)", pos: hierarchy, group: true },
    { name: "Demo - Data Center", mode: "datacenter", desc: "Core/server/load balancer (demo)", pos: grid, group: false },
  ] as const;

  for (const def of viewDefs) {
    const existing = await prisma.topologyView.findUnique({ where: { name: def.name } });
    if (existing) continue;
    const view = await prisma.topologyView.create({
      data: { name: def.name, mode: def.mode, description: def.desc, isDefault: def.mode === "hierarchy" },
    });
    let groupIdFor: (deviceName: string) => string | null = () => null;
    if (def.group) {
      const management = await prisma.topologyGroup.create({
        data: { viewId: view.id, name: "VLAN 10 - Management", kind: "vlan" },
      });
      const users = await prisma.topologyGroup.create({ data: { viewId: view.id, name: "VLAN 20 - Users", kind: "vlan" } });
      const servers = await prisma.topologyGroup.create({ data: { viewId: view.id, name: "VLAN 30 - Servers", kind: "vlan" } });
      groupIdFor = (name) => {
        if (name.includes("srv") || name.includes("lb")) return servers.id;
        if (name.includes("access") || name.includes("ap")) return users.id;
        return management.id;
      };
    }
    for (const d of demoDevices) {
      const [x, y] = def.pos[d.name] ?? [0, 0];
      await prisma.topologyNode.create({
        data: {
          viewId: view.id,
          deviceId: byName.get(d.name)?.id,
          kind: "device",
          x,
          y,
          groupId: groupIdFor(d.name),
          metadata: { demo: true },
        },
      });
    }
  }

  const linkDefs = [
    ["demo-internet", "LAN0", "demo-fw-01", "Gi0/1", "wan", "wan", "up"],
    ["demo-fw-01", "Gi0/2", "demo-core-01", "Te1/0/1", "fiber", "trunk", "up"],
    ["demo-fw-01", "Gi0/3", "demo-core-02", "Te1/0/2", "fiber", "trunk", "up"],
    ["demo-core-01", "Te1/0/2", "demo-core-02", "Te1/0/1", "fiber", "lacp", "up"],
    ["demo-core-01", "Te1/0/3", "demo-dist-01", "Te1/0/1", "fiber", "trunk", "up"],
    ["demo-core-02", "Te1/0/3", "demo-dist-02", "Te1/0/1", "fiber", "trunk", "up"],
    ["demo-core-01", "Te1/0/4", "demo-dist-03", "Te1/0/1", "fiber", "trunk", "degraded"],
    ["demo-dist-01", "Gi1/0/1", "demo-access-01", "Gi1/0/1", "ethernet", "trunk", "up"],
    ["demo-dist-02", "Gi1/0/1", "demo-access-02", "Gi1/0/1", "ethernet", "trunk", "down"],
    ["demo-dist-03", "Gi1/0/1", "demo-access-03", "Gi1/0/1", "ethernet", "trunk", "up"],
    ["demo-dist-01", "Gi1/0/2", "demo-wlc-01", "Gi1/0/1", "ethernet", "access", "up"],
    ["demo-access-01", "Gi1/0/2", "demo-ap-01", "Gi0/1", "wireless", "access", "up"],
    ["demo-access-02", "Gi1/0/2", "demo-ap-02", "Gi0/1", "wireless", "access", "degraded"],
    ["demo-core-01", "Te1/0/4", "demo-srv-01", "eth0", "ethernet", "access", "up"],
    ["demo-core-02", "Te1/0/4", "demo-lb-01", "eth0", "ethernet", "access", "up"],
    ["demo-lb-01", "eth1", "demo-srv-01", "eth1", "ethernet", "logical", "up"],
  ] as const;

  if ((await prisma.topologyLink.count()) === 0) {
    for (const [src, srcIf, dst, dstIf, media, kind, status] of linkDefs) {
      const source = byName.get(src);
      const target = byName.get(dst);
      if (!source || !target) continue;
      await prisma.topologyLink.create({
        data: {
          sourceDeviceId: source.id,
          sourceInterfaceId: ifOf(src, srcIf),
          targetDeviceId: target.id,
          targetInterfaceId: ifOf(dst, dstIf),
          media,
          kind,
          status,
          origin: "demo",
          confidence: 1,
          verified: true,
          metadata: { demo: true, speedMbps: source.name.includes("core") ? 10000 : 1000 },
        },
      });
    }
  }

  if ((await prisma.discoveryEvidence.count()) === 0) {
    const dist = byName.get("demo-dist-02");
    const ap = byName.get("demo-ap-01");
    if (dist && ap) {
      const evidence = await prisma.discoveryEvidence.create({
        data: {
          source: "lldp",
          deviceId: dist.id,
          ip: dist.mgmtIp,
          confidence: 0.9,
          payload: {
            localDeviceId: dist.id,
            localInterface: "Gi1/0/2",
            neighbors: [{ deviceId: ap.id, remoteInterface: "Gi0/1" }],
          },
        },
      });
      await prisma.topologyLink.create({
        data: {
          sourceDeviceId: dist.id,
          sourceInterfaceId: ifOf("demo-dist-02", "Gi1/0/2"),
          targetDeviceId: ap.id,
          targetInterfaceId: ifOf("demo-ap-01", "Gi0/1"),
          media: "ethernet",
          layer: "l2",
          kind: "access",
          status: "up",
          origin: "discovered",
          confidence: 0.9,
          verified: false,
          metadata: { source: "lldp", evidenceId: evidence.id, demo: true },
        },
      });
    }
  }

  const defaultView = await prisma.topologyView.findFirst({ where: { isDefault: true } });
  if (defaultView && (await prisma.topologySnapshot.count({ where: { viewId: defaultView.id } })) === 0) {
    const nodes = await prisma.topologyNode.findMany({ where: { viewId: defaultView.id } });
    const links = await prisma.topologyLink.findMany();
    await prisma.topologySnapshot.create({
      data: {
        viewId: defaultView.id,
        reason: "seed",
        nodeCount: nodes.length,
        linkCount: links.length,
        graphJson: {
          view: { id: defaultView.id, name: defaultView.name, mode: defaultView.mode },
          nodes: nodes.map((n) => ({ id: n.id, deviceId: n.deviceId, label: n.label, x: n.x, y: n.y })),
          links: links.map((l) => ({ id: l.id, sourceDeviceId: l.sourceDeviceId, targetDeviceId: l.targetDeviceId })),
        },
      },
    });
  }

  for (const [deviceName, severity, message] of [
    ["demo-dist-03", "high", "CPU usage 92% (demo)"],
    ["demo-access-02", "critical", "Access link down (demo)"],
  ] as const) {
    const device = byName.get(deviceName);
    if (!device) continue;
    const fingerprint = `demo:${deviceName}:${severity}`;
    const exists = await prisma.alert.findFirst({ where: { fingerprint } });
    if (!exists) {
      await prisma.alert.create({
        data: { deviceId: device.id, severity, message, fingerprint, state: "open", value: severity === "critical" ? 1 : 92 },
      });
    }
  }
}

main()
  .then(async () => {
    await seedChanges();
    await seedIpam();
    await seedPhase5();
    await seedPhase5b();
    await seedPhase5d();
    await seedTopology();
    await seedEquipmentLookups();
    console.log("seed changes/backups/ipam/phase5 complete");
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
