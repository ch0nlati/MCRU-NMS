import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { prisma } from "@mcru/db";
import { app } from "./app.ts";

const TYPES = [
  ["core_switch", "สวิตช์หลัก", 1], ["distribution_switch", "สวิตช์กระจาย", 2], ["access_switch", "สวิตช์ปลายทาง", 3],
  ["firewall", "ไฟร์วอลล์", 4], ["access_point", "AP", 5], ["wireless_controller", "ตัวควบคุมไร้สาย", 6],
  ["server", "เครื่องแม่ข่าย", 7], ["load_balancer", "Load Balancer", 8], ["internet_gateway", "Internet Gateway", 9], ["other", "อื่น ๆ", 10],
] as const;
const STATUSES = [["manual", "ป้อนเอง"], ["verified", "ยืนยันแล้ว"], ["pending", "รอตรวจสอบ"], ["rejected", "ไม่ผ่านการตรวจสอบ"]] as const;
const SOURCES = [["manual", "บันทึกโดยผู้ใช้งาน"], ["imported", "นำเข้าจากไฟล์"], ["api", "รับข้อมูลจาก API"], ["simulated", "ข้อมูลจำลอง"]] as const;

async function seedLookups() {
  for (const [code, nameTh, sortOrder] of TYPES) {
    await prisma.equipmentType.upsert({ where: { code }, update: { nameTh, sortOrder }, create: { code, nameTh, sortOrder } });
  }
  for (const [code, nameTh] of STATUSES) {
    await prisma.equipmentStatus.upsert({ where: { code }, update: { nameTh }, create: { code, nameTh } });
  }
  for (const [code, nameTh] of SOURCES) {
    await prisma.dataSource.upsert({ where: { code }, update: { nameTh }, create: { code, nameTh } });
  }
}

const BASE = "http://localhost";
const PREFIX = "eq-test-";

async function login(username: string): Promise<{ cookie: string; csrf: string }> {
  const res = await app.handle(
    new Request(`${BASE}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password: "ChangeMe!2569" }),
    }),
  );
  if (res.status !== 200) throw new Error(`login ${username}: ${res.status}`);
  const cookies = res.headers.getSetCookie();
  return {
    cookie: cookies.map((c) => c.split(";")[0]).join("; "),
    csrf: /nms_csrf=([^;]+)/.exec(cookies.join(";"))?.[1] ?? "",
  };
}

function headers(s: { cookie: string; csrf: string }, body = true): Record<string, string> {
  return { cookie: s.cookie, ...(body ? { "content-type": "application/json", "x-csrf-token": s.csrf } : {}) };
}

describe("Network Equipment Inventory API", () => {
  let admin: { cookie: string; csrf: string };
  let viewer: { cookie: string; csrf: string };
  let createdId = "";

  beforeAll(async () => {
    await seedLookups();
    admin = await login("admin");
    viewer = await login("viewer");
  });

  afterAll(async () => {
    await prisma.equipment.deleteMany({ where: { deviceName: { startsWith: PREFIX } } });
  });

  test("types/statuses/sources return string IDs (BigInt-safe)", async () => {
    for (const path of ["types", "statuses", "sources"]) {
      const res = await app.handle(new Request(`${BASE}/api/equipment/${path}`, { headers: headers(admin, false) }));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: Array<{ id: string }> };
      expect(body.data.length).toBeGreaterThan(0);
      expect(typeof body.data[0]!.id).toBe("string");
    }
  });

  test("create validates IP and duplicate, then writes audit", async () => {
    const invalid = await app.handle(
      new Request(`${BASE}/api/equipment`, {
        method: "POST",
        headers: headers(admin),
        body: JSON.stringify({ deviceName: `${PREFIX}invalid`, deviceType: "core_switch", ipAddress: "999.1.1.1" }),
      }),
    );
    expect(invalid.status).toBe(400);

    const body = {
      deviceName: `${PREFIX}core`,
      deviceType: "core_switch",
      ipAddress: "192.0.2.240",
      status: "verified",
      source: "simulated",
      location: "ห้องทดสอบ",
      description: "test",
    };
    const res = await app.handle(new Request(`${BASE}/api/equipment`, { method: "POST", headers: headers(admin), body: JSON.stringify(body) }));
    expect(res.status).toBe(200);
    const data = (await res.json()).data as { id: string; version: number };
    createdId = data.id;
    expect(typeof data.id).toBe("string");

    const dup = await app.handle(new Request(`${BASE}/api/equipment`, { method: "POST", headers: headers(admin), body: JSON.stringify(body) }));
    expect(dup.status).toBe(409);

    const audit = await prisma.auditLog.findFirst({ where: { entityType: "equipment", entityId: createdId, action: "equipment.create" } });
    expect(audit).not.toBeNull();
  });

  test("list filters, updates with version, and viewer cannot write", async () => {
    const list = await app.handle(new Request(`${BASE}/api/equipment?q=${PREFIX}core`, { headers: headers(admin, false) }));
    expect(list.status).toBe(200);
    expect(((await list.json()) as { meta: { total: number } }).meta.total).toBe(1);

    const current = await app.handle(new Request(`${BASE}/api/equipment/${createdId}`, { headers: headers(admin, false) }));
    const version = ((await current.json()) as { data: { version: number } }).data.version;

    const update = await app.handle(
      new Request(`${BASE}/api/equipment/${createdId}`, {
        method: "PUT",
        headers: headers(admin),
        body: JSON.stringify({ version, deviceName: `${PREFIX}core`, deviceType: "core_switch", ipAddress: "192.0.2.240", status: "verified", source: "simulated", location: "ห้องทดสอบ 2" }),
      }),
    );
    expect(update.status).toBe(200);
    expect(((await update.json()) as { data: { location: string } }).data.location).toBe("ห้องทดสอบ 2");

    const forbidden = await app.handle(
      new Request(`${BASE}/api/equipment`, {
        method: "POST",
        headers: headers(viewer),
        body: JSON.stringify({ deviceName: `${PREFIX}viewer`, deviceType: "server", ipAddress: "192.0.2.241" }),
      }),
    );
    expect(forbidden.status).toBe(403);
  });

  test("import CSV reports invalid rows and creates valid rows", async () => {
    const csv = `device_name,device_type,ip_address,status,source,location\n${PREFIX}import-1,server,192.0.2.242,manual,imported,ห้องทดสอบ\n${PREFIX}import-bad,server,not-an-ip,manual,imported,ห้องทดสอบ\n`;
    const res = await app.handle(new Request(`${BASE}/api/equipment/import`, { method: "POST", headers: headers(admin), body: JSON.stringify({ csv }) }));
    expect(res.status).toBe(200);
    const data = (await res.json()).data as { created: number; errors: Array<{ row: number; message: string }> };
    expect(data.created).toBe(1);
    expect(data.errors.length).toBe(1);
  });

  test("bulk verify selected devices", async () => {
    const ids: string[] = [];
    for (const [suffix, ip] of [["bulk-a", "192.0.2.243"], ["bulk-b", "192.0.2.244"]] as const) {
      const res = await app.handle(
        new Request(`${BASE}/api/equipment`, {
          method: "POST",
          headers: headers(admin),
          body: JSON.stringify({ deviceName: `${PREFIX}${suffix}`, deviceType: "access_switch", ipAddress: ip, status: "pending", source: "imported" }),
        }),
      );
      expect(res.status).toBe(200);
      ids.push(((await res.json()) as { data: { id: string } }).data.id);
    }
    const forbidden = await app.handle(
      new Request(`${BASE}/api/equipment/bulk-verify`, { method: "POST", headers: headers(viewer), body: JSON.stringify({ ids }) }),
    );
    expect(forbidden.status).toBe(403);
    const res = await app.handle(
      new Request(`${BASE}/api/equipment/bulk-verify`, { method: "POST", headers: headers(admin), body: JSON.stringify({ ids }) }),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { verified: number } }).data.verified).toBe(2);
    for (const id of ids) {
      const detail = await app.handle(new Request(`${BASE}/api/equipment/${id}`, { headers: headers(admin, false) }));
      expect(((await detail.json()) as { data: { status: string } }).data.status).toBe("verified");
    }
  });

  test("statistics, CSV export, IPv6, soft delete, and viewer delete is forbidden", async () => {
    const ipv6 = await app.handle(
      new Request(`${BASE}/api/equipment`, {
        method: "POST",
        headers: headers(admin),
        body: JSON.stringify({ deviceName: `${PREFIX}ipv6`, deviceType: "server", ipAddress: "2001:db8::10" }),
      }),
    );
    expect(ipv6.status).toBe(200);
    const ipv6Id = ((await ipv6.json()) as { data: { id: string } }).data.id;

    const stats = await app.handle(new Request(`${BASE}/api/equipment/statistics`, { headers: headers(admin, false) }));
    expect(stats.status).toBe(200);
    expect(((await stats.json()) as { data: { total: number } }).data.total).toBeGreaterThanOrEqual(2);

    const csv = await app.handle(new Request(`${BASE}/api/equipment/export?format=csv`, { headers: headers(admin, false) }));
    expect(csv.status).toBe(200);
    expect((await csv.text()).includes("device_name")).toBe(true);

    const viewerDelete = await app.handle(new Request(`${BASE}/api/equipment/${ipv6Id}`, { method: "DELETE", headers: headers(viewer) }));
    expect(viewerDelete.status).toBe(403);

    const del = await app.handle(new Request(`${BASE}/api/equipment/${ipv6Id}`, { method: "DELETE", headers: headers(admin) }));
    expect(del.status).toBe(200);
    const after = await app.handle(new Request(`${BASE}/api/equipment/${ipv6Id}`, { headers: headers(admin, false) }));
    expect(after.status).toBe(404);
  });
});
