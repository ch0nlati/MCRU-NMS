import snmp from "net-snmp";
import { prisma } from "@mcru/db";
import { decryptSecret } from "./crypto.ts";

const OIDS = {
  sysDescr: "1.3.6.1.2.1.1.1.0",
  sysName: "1.3.6.1.2.1.1.5.0",
  sysUpTime: "1.3.6.1.2.1.1.3.0",
  ifNumber: "1.3.6.1.2.1.2.1.0",
};
const LLDP_REM_TABLE = "1.0.8802.1.1.2.1.4.1";

type SnmpDevice = {
  id: string;
  name: string;
  mgmtIp: string;
  snmpVersion: string | null;
  snmpPort: number | null;
  snmpCommunityEnc: string | null;
  snmpUser: string | null;
  snmpAuthEnc: string | null;
  snmpPrivEnc: string | null;
  snmpSecurityLevel: string | null;
};

function getVarbinds(session: any, oids: string[]): Promise<any[]> {
  return new Promise((resolve, reject) => {
    session.get(oids, (error: Error | null, varbinds: any[]) => {
      if (error) return reject(error);
      if (!varbinds || varbinds.length === 0) return reject(new Error("SNMP ไม่ตอบกลับ"));
      resolve(varbinds);
    });
  });
}

function tableRows(session: any, oid: string): Promise<Record<string, Record<string, unknown>>> {
  return new Promise((resolve) => {
    session.table(oid, 20, (error: Error | null, table: Record<string, Record<string, unknown>>) => {
      if (error || !table) return resolve({});
      resolve(table);
    });
  });
}

/** สร้าง session ตาม credential (v2c/v3) — แยกเพื่อทดสอบ */
export function createSnmpSession(device: SnmpDevice) {
  const port = device.snmpPort ?? 161;
  if (device.snmpVersion === "v3" && device.snmpUser) {
    const user: Record<string, unknown> = { name: device.snmpUser };
    const level = device.snmpSecurityLevel ?? (device.snmpAuthEnc ? (device.snmpPrivEnc ? "authPriv" : "authNoPriv") : "noAuthNoPriv");
    user.level = level === "authPriv" ? snmp.SecurityLevel.authPriv : level === "authNoPriv" ? snmp.SecurityLevel.authNoPriv : snmp.SecurityLevel.noAuthNoPriv;
    if (device.snmpAuthEnc) {
      user.authProtocol = snmp.AuthProtocols.sha;
      user.authKey = decryptSecret(device.snmpAuthEnc);
    }
    if (device.snmpPrivEnc) {
      user.privProtocol = snmp.PrivProtocols.aes;
      user.privKey = decryptSecret(device.snmpPrivEnc);
    }
    return snmp.createV3Session(device.mgmtIp, user, { version: snmp.Version3, port, timeout: 2500, retries: 1 });
  }
  const community = device.snmpCommunityEnc ? decryptSecret(device.snmpCommunityEnc) : (process.env.SNMP_COMMUNITY ?? "");
  if (!community) throw new Error("อุปกรณ์ยังไม่มี SNMP credential");
  return snmp.createSession(device.mgmtIp, community, { version: snmp.Version2c, port, timeout: 2000, retries: 1 });
}

/** SNMP v2c GET ค่าพื้นฐาน (ใช้ใน test/mock) */
export async function pollSnmpSystem(ip: string, community: string, port = 161) {
  const session = snmp.createSession(ip, community, { version: snmp.Version2c, port, timeout: 2000, retries: 1 });
  try {
    return await systemInfo(session);
  } finally {
    session.close();
  }
}

async function systemInfo(session: any) {
  const varbinds = await getVarbinds(session, [OIDS.sysDescr, OIDS.sysName, OIDS.sysUpTime, OIDS.ifNumber]);
  const map = new Map<string, unknown>();
  for (const v of varbinds) {
    if (!snmp.isVarbindError?.(v)) map.set(String(v.oid), v.value);
  }
  return {
    sysDescr: map.get(OIDS.sysDescr) ? String(map.get(OIDS.sysDescr)) : null,
    sysName: map.get(OIDS.sysName) ? String(map.get(OIDS.sysName)) : null,
    sysUpTime: map.get(OIDS.sysUpTime) ? Number(map.get(OIDS.sysUpTime)) : null,
    ifNumber: map.get(OIDS.ifNumber) ? Number(map.get(OIDS.ifNumber)) : null,
  };
}

/** แปลง LLDP remote table → neighbors (ทดสอบได้โดยไม่ต้องมีอุปกรณ์) */
export function parseLldpTable(table: Record<string, Record<string, unknown>>) {
  const neighbors: Array<{ sysName: string; portId: string; localPortNum: number }> = [];
  for (const [index, row] of Object.entries(table)) {
    const parts = index.split(".").map((p) => Number(p));
    if (parts.length < 3) continue;
    const localPortNum = parts[1] ?? 0;
    const sysName = row[9] === undefined || row[9] === null ? "" : String(row[9]).replace(/\0+$/, "").trim();
    const portId = row[7] === undefined || row[7] === null ? "" : String(row[7]).replace(/\0+$/, "").trim();
    if (!sysName) continue;
    neighbors.push({ sysName, portId, localPortNum });
  }
  return neighbors.sort((a, b) => a.sysName.localeCompare(b.sysName));
}

/** poll SNMP + LLDP และสร้าง proposed links */
export async function collectSnmpDevice(deviceId: string) {
  const device = (await prisma.device.findUnique({ where: { id: deviceId } })) as SnmpDevice | null;
  if (!device) throw new Error("ไม่พบอุปกรณ์");
  const session = createSnmpSession(device);
  try {
    const info = await systemInfo(session);
    const table = await tableRows(session, LLDP_REM_TABLE);
    const neighbors = parseLldpTable(table);
    const evidence = await prisma.discoveryEvidence.create({
      data: {
        source: "snmp",
        deviceId: device.id,
        ip: device.mgmtIp,
        confidence: 1,
        payload: { ...info, oids: OIDS, polledAt: new Date().toISOString() } as object,
      },
    });
    if (neighbors.length > 0) {
      await prisma.discoveryEvidence.create({
        data: {
          source: "lldp",
          deviceId: device.id,
          ip: device.mgmtIp,
          confidence: 0.9,
          payload: { localDeviceId: device.id, neighbors } as object,
        },
      });
    }
    const remoteDevices = await prisma.device.findMany({ where: { name: { in: neighbors.map((n) => n.sysName) } } });
    const remoteByName = new Map(remoteDevices.map((d) => [d.name, d]));
    let proposed = 0;
    for (const n of neighbors) {
      const remote = remoteByName.get(n.sysName);
      if (!remote || remote.id === device.id) continue;
      const exists = await prisma.topologyLink.findFirst({
        where: {
          OR: [
            { sourceDeviceId: device.id, targetDeviceId: remote.id },
            { sourceDeviceId: remote.id, targetDeviceId: device.id },
          ],
        },
      });
      if (exists) continue;
      const [localIf, remoteIf] = await Promise.all([
        prisma.interface.findFirst({ where: { deviceId: device.id, ifIndex: n.localPortNum } }),
        prisma.interface.findFirst({ where: { deviceId: remote.id, ifName: n.portId } }),
      ]);
      await prisma.topologyLink.create({
        data: {
          sourceDeviceId: device.id,
          sourceInterfaceId: localIf?.id ?? null,
          targetDeviceId: remote.id,
          targetInterfaceId: remoteIf?.id ?? null,
          media: "ethernet",
          layer: "l2",
          kind: "trunk",
          status: "unknown",
          origin: "discovered",
          confidence: 0.9,
          verified: false,
          metadata: { source: "lldp", remotePortId: n.portId },
        },
      });
      proposed++;
    }
    return { evidence, info, neighbors, proposed };
  } finally {
    session.close();
  }
}
