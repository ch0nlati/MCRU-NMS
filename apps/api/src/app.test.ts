import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "bun:test";
import { prisma } from "@mcru/db";
import { app } from "./app.ts";
import { pushPendingConfigs } from "./configMaintenance.ts";
import { captureConfigToGit } from "./configStore.ts";
import { withLease } from "./lease.ts";
import { syncEnabledIntegrations } from "./siem.ts";
import { currentIsoWeek } from "./reports.ts";
import snmp from "net-snmp";
import { totpCode } from "./totp.ts";

const BASE = "http://localhost";

type Session = { cookie: string; csrf: string };

async function login(username: string, password = "ChangeMe!2569"): Promise<Session> {
  const res = await app.handle(
    new Request(`${BASE}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    }),
  );
  if (res.status !== 200) throw new Error(`login ${username} failed: ${res.status} ${await res.text()}`);
  const cookies = res.headers.getSetCookie();
  const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  const csrf = /nms_csrf=([^;]+)/.exec(cookies.join(";"))?.[1] ?? "";
  return { cookie, csrf };
}

function authed(session: Session, extra: Record<string, string> = {}): Record<string, string> {
  return { cookie: session.cookie, "x-csrf-token": session.csrf, ...extra };
}

async function json(res: Response) {
  return (await res.json()) as Record<string, unknown>;
}

describe("MCRU-NMS API — Phase 4 slice", () => {
  let admin: Session;
  let netadmin: Session;
  let operator: Session;
  let viewer: Session;
  let approver2: Session;
  let legal2: Session;

  beforeAll(async () => {
    // ให้ chain เริ่มใหม่ทุกครั้งที่รันชุดทดสอบ (เฉพาะ DB ทดสอบ)
    await prisma.$executeRawUnsafe("TRUNCATE TABLE audit_logs RESTART IDENTITY CASCADE");
    const approverRole = await prisma.role.findUnique({ where: { code: "approver" } });
    const securityRole = await prisma.role.findUnique({ where: { code: "security_admin" } });
    const passwordHash = await Bun.password.hash("ChangeMe!2569", { algorithm: "argon2id" });
    const emails: Record<string, string> = {
      admin: "admin@mcru.local",
      netadmin: "netadmin@mcru.local",
      operator: "operator@mcru.local",
      viewer: "viewer@mcru.local",
    };
    for (const [username, email] of Object.entries(emails)) {
      await prisma.user.update({ where: { username }, data: { email } }).catch(() => undefined);
    }
    const second = await prisma.user.upsert({
      where: { username: "approver2" },
      update: { isActive: true, email: "approver2@mcru.local" },
      create: { username: "approver2", fullName: "ผู้อนุมัติสอง", email: "approver2@mcru.local", passwordHash },
    });
    if (approverRole) {
      await prisma.userRole.deleteMany({ where: { userId: second.id } });
      await prisma.userRole.create({ data: { userId: second.id, roleId: approverRole.id } });
    }
    const legalUser = await prisma.user.upsert({
      where: { username: "legal2" },
      update: { isActive: true, email: "legal2@mcru.local" },
      create: { username: "legal2", fullName: "เจ้าหน้าที่กฎหมาย", email: "legal2@mcru.local", passwordHash },
    });
    if (securityRole) {
      await prisma.userRole.deleteMany({ where: { userId: legalUser.id } });
      await prisma.userRole.create({ data: { userId: legalUser.id, roleId: securityRole.id } });
    }
    admin = await login("admin");
    netadmin = await login("netadmin");
    operator = await login("operator");
    viewer = await login("viewer");
    approver2 = await login("approver2");
    legal2 = await login("legal2");
  });

  test("health ตอบ ok และ DB up", async () => {
    const res = await app.handle(new Request(`${BASE}/internal/health`));
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.status).toBe("ok");
    expect(body.db).toBe("up");
  });

  test("ล็อกอินรหัสผ่านผิด → 401", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/v1/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "wrong" }),
      }),
    );
    expect(res.status).toBe(401);
    const body = await json(res);
    expect(body.type).toContain("UNAUTHENTICATED");
  });

  test("admin มีสิทธิ์ครบและ /auth/me ทำงาน", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/auth/me`, { headers: authed(admin) }));
    expect(res.status).toBe(200);
    const body = await json(res);
    const user = body.user as { username: string; permissions: string[] };
    expect(user.username).toBe("admin");
    expect(user.permissions).toContain("incident.close");
    expect(user.permissions).toContain("audit.verify");
  });

  test("operator สร้างอุปกรณ์ไม่ได้ → 403", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/v1/devices`, {
        method: "POST",
        headers: authed(operator, { "content-type": "application/json" }),
        body: JSON.stringify({ name: "sim-should-fail", type: "access_switch", layer: "access", mgmtIp: "203.0.113.250" }),
      }),
    );
    expect(res.status).toBe(403);
  });

  test("mutation ไม่มี CSRF → 403", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/v1/devices`, {
        method: "POST",
        headers: { cookie: netadmin.cookie, "content-type": "application/json" },
        body: JSON.stringify({ name: "sim-no-csrf", type: "access_switch", layer: "access", mgmtIp: "203.0.113.249" }),
      }),
    );
    expect(res.status).toBe(403);
  });

  test("netadmin สร้างอุปกรณ์ + ห้ามซ้ำ → 409", async () => {
    await prisma.device.deleteMany({ where: { name: { startsWith: "sim-test-" } } });
    const suffix = Date.now().toString().slice(-6);
    const payload = {
      name: `sim-test-${suffix}`,
      type: "access_switch",
      layer: "access",
      mgmtIp: `198.51.100.${Number(suffix.slice(-2)) + 100}`,
      origin: "simulated",
    };
    const res = await app.handle(
      new Request(`${BASE}/api/v1/devices`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify(payload),
      }),
    );
    expect(res.status).toBe(200);
    const created = await json(res);
    expect((created.data as { name: string }).name).toBe(payload.name);

    const dup = await app.handle(
      new Request(`${BASE}/api/v1/devices`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify(payload),
      }),
    );
    expect(dup.status).toBe(409);
  });

  test("viewer อ่านรายการอุปกรณ์ได้ แต่ปิด Incident ไม่ได้", async () => {
    const list = await app.handle(new Request(`${BASE}/api/v1/devices?page=1&pageSize=2`, { headers: authed(viewer) }));
    expect(list.status).toBe(200);
    const body = await json(list);
    expect((body.meta as { pageSize: number }).pageSize).toBe(2);

    const close = await app.handle(
      new Request(`${BASE}/api/v1/incidents/00000000-0000-4000-8000-0000000000ff/close`, {
        method: "POST",
        headers: authed(viewer, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "x", resolution: "y", downtimeMinutes: 1 }),
      }),
    );
    expect(close.status).toBe(403);
  });

  test("Incident: เปิด → ปิดไม่ครบช่องไม่ได้ → ปิดสำเร็จ", async () => {
    const create = await app.handle(
      new Request(`${BASE}/api/v1/incidents`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          severity: "medium",
          symptom: "ทดสอบระบบ: AP ไม่ตอบสนอง",
          channel: "nms",
          detectedByNms: true,
        }),
      }),
    );
    expect(create.status).toBe(200);
    const created = await json(create);
    const incident = created.data as { id: string; no: string; steps: unknown[] };
    expect(incident.no).toMatch(/^INC-\d{4}-\d{4}$/);
    expect(incident.steps.length).toBe(7);

    const invalid = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "   ", resolution: "แก้ไขแล้ว", downtimeMinutes: -1 }),
      }),
    );
    expect(invalid.status).toBe(422);

    const closed = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "สาย uplink หลุด", resolution: "เปลี่ยนสาย", downtimeMinutes: 25 }),
      }),
    );
    expect(closed.status).toBe(200);
    const closedBody = await json(closed);
    expect((closedBody.data as { status: string }).status).toBe("closed");

    const again = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "ซ้ำ", resolution: "ซ้ำ", downtimeMinutes: 1 }),
      }),
    );
    expect(again.status).toBe(409);
  });

  test("Incident: เปิด → ทำงานครบขั้น → ปิด → RCA → MTTR", async () => {
    const create = await app.handle(
      new Request(`${BASE}/api/v1/incidents`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          severity: "high",
          symptom: "ทดสอบ workflow: ลิงก์Distribution ขาด",
          channel: "nms",
          detectedByNms: true,
        }),
      }),
    );
    expect(create.status).toBe(200);
    const incident = (await json(create)).data as { id: string; no: string };

    const assess = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/assess`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ severity: "critical", impactScope: "ทั้งอาคาร ICT" }),
      }),
    );
    expect(assess.status).toBe(200);
    expect(((await json(assess)).data as { status: string }).status).toBe("assessed");

    const detail = await app.handle(new Request(`${BASE}/api/v1/incidents/${incident.id}`, { headers: authed(netadmin) }));
    const detailData = (await json(detail)).data as {
      sla: Array<{ stepNo: number; targetMinutes: number | null; overdue: boolean }>;
      responseMinutes: number | null;
      steps: Array<{ stepNo: number; startedAt: string | null; endedAt: string | null }>;
    };
    expect(detailData.sla).toHaveLength(7);
    expect(detailData.sla[2]?.targetMinutes).toBe(30);
    expect(detailData.responseMinutes).not.toBeNull();
    expect(detailData.steps[1]?.endedAt).not.toBeNull();
    expect(detailData.steps[2]?.startedAt).not.toBeNull();

    const inv = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/investigation/complete`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ note: "พบสาย fiber หลุดที่ตู้ Distribution" }),
      }),
    );
    expect(inv.status).toBe(200);
    expect(((await json(inv)).data as { status: string }).status).toBe("resolving");

    const res = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/resolution/complete`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "สาย fiber หลุด", resolution: "เชื่อมสายใหม่และทดสอบแสง" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(((await json(res)).data as { status: string }).status).toBe("verifying");

    const ver = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/verification/complete`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ note: "ผู้ใช้ยืนยันใช้งานได้" }),
      }),
    );
    expect(ver.status).toBe(200);

    const close = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "สาย fiber หลุด", resolution: "เชื่อมสายใหม่", downtimeMinutes: 45 }),
      }),
    );
    expect(close.status).toBe(200);
    const closed = (await json(close)).data as { status: string; steps: Array<{ stepNo: number; endedAt: string | null; startedAt: string | null }> };
    expect(closed.status).toBe("closed");
    expect(closed.steps[5]?.endedAt).not.toBeNull();
    expect(closed.steps[6]?.startedAt).not.toBeNull();

    const rca = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/rca`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ rootCause: "จุดเชื่อมสายไม่ได้มาตรฐาน", method: "5whys", actions: ["ปรับปรุงจุดเชื่อม", "ตรวจซ้ำรายเดือน"] }),
      }),
    );
    expect(rca.status).toBe(200);
    expect(((await json(rca)).data as { dueAt: string }).dueAt).toBeDefined();

    const month = new Date().toISOString().slice(0, 7);
    const mttr = await app.handle(new Request(`${BASE}/api/v1/kpi/mttr?month=${month}`, { headers: authed(netadmin) }));
    expect(mttr.status).toBe(200);
    const mttrData = await json(mttr);
    expect((mttrData.count as number)).toBeGreaterThan(0);
    expect((mttrData.mttrMinutes as number)).toBeGreaterThan(0);
  });

  test("Incident: ปิดงานด้วยช่องว่าง/ค่าติดลบไม่ได้ และปิดซ้ำไม่ได้", async () => {
    const create = await app.handle(
      new Request(`${BASE}/api/v1/incidents`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ severity: "medium", symptom: "ทดสอบ validation", channel: "phone" }),
      }),
    );
    const incident = (await json(create)).data as { id: string };

    const invalid = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "   ", resolution: "แก้ไขแล้ว", downtimeMinutes: -1 }),
      }),
    );
    expect(invalid.status).toBe(422);

    const closed = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "สาย uplink หลุด", resolution: "เปลี่ยนสาย", downtimeMinutes: 25 }),
      }),
    );
    expect(closed.status).toBe(200);

    const again = await app.handle(
      new Request(`${BASE}/api/v1/incidents/${incident.id}/close`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cause: "ซ้ำ", resolution: "ซ้ำ", downtimeMinutes: 1 }),
      }),
    );
    expect(again.status).toBe(409);
  });

  test("MFA: enroll → confirm → login ต้องยืนยันรหัส → session ใช้งานได้", async () => {
    const username = `mfa_tester_${Date.now()}`;
    const passwordHash = await Bun.password.hash("ChangeMe!2569", { algorithm: "argon2id" });
    const role = await prisma.role.findUnique({ where: { code: "operator" } });
    if (!role) throw new Error("missing operator role");
    const user = await prisma.user.create({
      data: {
        username,
        fullName: "ผู้ทดสอบ MFA",
        passwordHash,
        roles: { create: { roleId: role.id } },
      },
    });

    try {
      const firstLogin = await login(username);
      const enroll = await app.handle(
        new Request(`${BASE}/api/v1/auth/mfa/enroll`, { method: "POST", headers: authed(firstLogin) }),
      );
      expect(enroll.status).toBe(200);
      const secret = ((await json(enroll)).secret as string) ?? "";
      expect(secret.length).toBeGreaterThan(10);

      const confirm = await app.handle(
        new Request(`${BASE}/api/v1/auth/mfa/confirm`, {
          method: "POST",
          headers: authed(firstLogin, { "content-type": "application/json" }),
          body: JSON.stringify({ code: totpCode(secret) }),
        }),
      );
      expect(confirm.status).toBe(200);

      const logout = await app.handle(
        new Request(`${BASE}/api/v1/auth/logout`, { method: "POST", headers: authed(firstLogin) }),
      );
      expect(logout.status).toBe(200);

      const secondLogin = await app.handle(
        new Request(`${BASE}/api/v1/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, password: "ChangeMe!2569" }),
        }),
      );
      expect(secondLogin.status).toBe(200);
      const secondBody = await json(secondLogin);
      expect(secondBody.mfaRequired).toBe(true);
      const cookies = secondLogin.headers.getSetCookie();
      const pendingCookie = cookies.map((c) => c.split(";")[0]).join("; ");
      const pendingCsrf = /nms_csrf=([^;]+)/.exec(cookies.join(";"))?.[1] ?? "";

      const blocked = await app.handle(new Request(`${BASE}/api/v1/auth/me`, { headers: { cookie: pendingCookie } }));
      expect(blocked.status).toBe(401);

      const verify = await app.handle(
        new Request(`${BASE}/api/v1/auth/mfa/verify`, {
          method: "POST",
          headers: { cookie: pendingCookie, "x-csrf-token": pendingCsrf, "content-type": "application/json" },
          body: JSON.stringify({ code: totpCode(secret) }),
        }),
      );
      expect(verify.status).toBe(200);

      const me = await app.handle(new Request(`${BASE}/api/v1/auth/me`, { headers: { cookie: pendingCookie } }));
      expect(me.status).toBe(200);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  test("MFA: รหัสผิด → 401 และยังไม่ปลดล็อก session", async () => {
    const username = `mfa_wrong_${Date.now()}`;
    const passwordHash = await Bun.password.hash("ChangeMe!2569", { algorithm: "argon2id" });
    const role = await prisma.role.findUnique({ where: { code: "operator" } });
    if (!role) throw new Error("missing operator role");
    const user = await prisma.user.create({
      data: { username, fullName: "ผู้ทดสอบ MFA ผิด", passwordHash, roles: { create: { roleId: role.id } } },
    });
    try {
      const firstLogin = await login(username);
      const enroll = await app.handle(new Request(`${BASE}/api/v1/auth/mfa/enroll`, { method: "POST", headers: authed(firstLogin) }));
      const secret = ((await json(enroll)).secret as string) ?? "";
      await app.handle(
        new Request(`${BASE}/api/v1/auth/mfa/confirm`, {
          method: "POST",
          headers: authed(firstLogin, { "content-type": "application/json" }),
          body: JSON.stringify({ code: totpCode(secret) }),
        }),
      );
      await app.handle(new Request(`${BASE}/api/v1/auth/logout`, { method: "POST", headers: authed(firstLogin) }));

      const secondLogin = await app.handle(
        new Request(`${BASE}/api/v1/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, password: "ChangeMe!2569" }),
        }),
      );
      const cookies = secondLogin.headers.getSetCookie();
      const pendingCookie = cookies.map((c) => c.split(";")[0]).join("; ");
      const pendingCsrf = /nms_csrf=([^;]+)/.exec(cookies.join(";"))?.[1] ?? "";
      const verify = await app.handle(
        new Request(`${BASE}/api/v1/auth/mfa/verify`, {
          method: "POST",
          headers: { cookie: pendingCookie, "x-csrf-token": pendingCsrf, "content-type": "application/json" },
          body: JSON.stringify({ code: "000000" }),
        }),
      );
      expect(verify.status).toBe(401);
      const me = await app.handle(new Request(`${BASE}/api/v1/auth/me`, { headers: { cookie: pendingCookie } }));
      expect(me.status).toBe(401);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  test("Alert rule: ผู้เสนอ ≠ ผู้อนุมัติ (SoD) และอนุมัติสำเร็จ", async () => {
    const name = `เกณฑ์ทดสอบ ${Date.now()}`;
    const propose = await app.handle(
      new Request(`${BASE}/api/v1/rules`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ name, metric: "if_utilization", operator: ">", threshold: 85, durationSec: 600, severity: "high" }),
      }),
    );
    expect(propose.status).toBe(200);
    const rule = (await json(propose)).data as { id: string; status: string };
    expect(rule.status).toBe("pending_approval");

    const selfApprove = await app.handle(
      new Request(`${BASE}/api/v1/rules/${rule.id}/approve`, { method: "POST", headers: authed(netadmin) }),
    );
    expect(selfApprove.status).toBe(403);

    const approve = await app.handle(
      new Request(`${BASE}/api/v1/rules/${rule.id}/approve`, { method: "POST", headers: authed(admin) }),
    );
    expect(approve.status).toBe(200);
    expect(((await json(approve)).data as { status: string }).status).toBe("approved");
  });

  test("Alert: ระงับการแจ้งเตือนลูกเมื่ออุปกรณ์แม่มีแจ้งเตือน", async () => {
    const token = "test-token";
    const parentFp = `parent-${Date.now()}`;
    const parentIngest = await app.handle(
      new Request(`${BASE}/internal/alerts`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          alerts: [
            { fingerprint: parentFp, status: "firing", labels: { alertname: "CoreDown", severity: "critical", instance: "198.51.100.20" }, annotations: { summary: "Distribution Switch แจ้งเตือน" } },
          ],
        }),
      }),
    );
    expect(parentIngest.status).toBe(200);

    const childFp = `child-${Date.now()}`;
    const childIngest = await app.handle(
      new Request(`${BASE}/internal/alerts`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          alerts: [
            { fingerprint: childFp, status: "firing", labels: { alertname: "APDown", severity: "high", instance: "203.0.113.57" }, annotations: { summary: "AP ลูกหลุด" } },
          ],
        }),
      }),
    );
    expect(childIngest.status).toBe(200);
    expect(((await json(childIngest)).suppressed as number)).toBe(1);

    const list = await app.handle(new Request(`${BASE}/api/v1/alerts?state=suppressed&pageSize=100`, { headers: authed(operator) }));
    const items = (await json(list)).data as Array<{ fingerprint: string; suppressedReason: string | null }>;
    const child = items.find((i) => i.fingerprint === childFp);
    expect(child).toBeDefined();
    expect(child?.suppressedReason).toContain("อุปกรณ์แม่");
  });

  test("Discovery: สร้าง scope → อนุมัติ (SoD) → สแกน localhost → นำเข้าเป็นอุปกรณ์", async () => {
    const cidr = "127.0.0.1/32";
    const importedName = "disc-127-0-0-1";
    await prisma.device.deleteMany({ where: { name: importedName } });
    await prisma.discoveryScope.deleteMany({ where: { cidr } });

    const server = Bun.serve({ port: 0, fetch: () => new Response("ok") });
    try {
      const create = await app.handle(
        new Request(`${BASE}/api/v1/discovery/scopes`, {
          method: "POST",
          headers: authed(netadmin, { "content-type": "application/json" }),
          body: JSON.stringify({ cidr, purpose: "ทดสอบ Discovery ในเครื่องพัฒนา" }),
        }),
      );
      expect(create.status).toBe(200);
      const scope = (await json(create)).data as { id: string; status: string };
      expect(scope.status).toBe("pending");

      const selfApprove = await app.handle(
        new Request(`${BASE}/api/v1/discovery/scopes/${scope.id}/approve`, { method: "POST", headers: authed(netadmin) }),
      );
      expect(selfApprove.status).toBe(403);

      const approve = await app.handle(
        new Request(`${BASE}/api/v1/discovery/scopes/${scope.id}/approve`, { method: "POST", headers: authed(admin) }),
      );
      expect(approve.status).toBe(200);

      const scan = await app.handle(
        new Request(`${BASE}/api/v1/discovery/scopes/${scope.id}/scan`, {
          method: "POST",
          headers: authed(netadmin, { "content-type": "application/json" }),
          body: JSON.stringify({ ports: [server.port] }),
        }),
      );
      expect(scan.status).toBe(200);
      const scanBody = await json(scan);
      expect(scanBody.hits as number).toBe(1);
      const candidates = scanBody.candidates as Array<{ id: string; ip: string; openPorts: number[] }>;
      const candidate = candidates.find((c) => c.ip === "127.0.0.1");
      expect(candidate).toBeDefined();
      expect(candidate?.openPorts).toContain(server.port);

      const imported = await app.handle(
        new Request(`${BASE}/api/v1/discovery/candidates/${candidate!.id}/import`, { method: "POST", headers: authed(netadmin) }),
      );
      expect(imported.status).toBe(200);
      expect(((await json(imported)).data as { name: string }).name).toBe(importedName);
    } finally {
      server.stop(true);
      await prisma.device.deleteMany({ where: { name: importedName } });
      await prisma.discoveryScope.deleteMany({ where: { cidr } });
    }
  });

  test("Checklist: ลงนามก่อนยืนยันครบไม่ได้ → ยืนยัน 9 ข้อ → ลงนาม", async () => {
    const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const runDate = new Date(`${date}T00:00:00.000Z`);
    await prisma.checklistRun.deleteMany({ where: { runDate } });

    const today = await app.handle(new Request(`${BASE}/api/v1/checklist/today`, { headers: authed(operator) }));
    expect(today.status).toBe(200);
    const run = (await json(today)).data as { id: string; items: Array<{ no: number; result: string }> };
    expect(run.items).toHaveLength(9);

    const early = await app.handle(
      new Request(`${BASE}/api/v1/checklist/${run.id}/sign`, { method: "POST", headers: authed(operator) }),
    );
    expect(early.status).toBe(422);

    for (const item of run.items) {
      const result = item.no === 4 ? "abnormal" : "normal";
      const res = await app.handle(
        new Request(`${BASE}/api/v1/checklist/${run.id}/items/${item.no}/confirm`, {
          method: "POST",
          headers: authed(operator, { "content-type": "application/json" }),
          body: JSON.stringify({ result, note: item.no === 4 ? "AP หลุด 1 ตัว" : undefined }),
        }),
      );
      expect(res.status).toBe(200);
    }

    const sign = await app.handle(
      new Request(`${BASE}/api/v1/checklist/${run.id}/sign`, { method: "POST", headers: authed(operator) }),
    );
    expect(sign.status).toBe(200);
    const signed = (await json(sign)).data as { signedAt: string | null; status: string };
    expect(signed.signedAt).not.toBeNull();
    expect(signed.status).toBe("signed");

    const again = await app.handle(
      new Request(`${BASE}/api/v1/checklist/${run.id}/sign`, { method: "POST", headers: authed(operator) }),
    );
    expect(again.status).toBe(409);
  });

  test("Topology: คืนโครงสร้างต้นไม้และจำนวนแจ้งเตือนต่ออุปกรณ์", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/topology`, { headers: authed(operator) }));
    expect(res.status).toBe(200);
    const body = await json(res);
    const data = body.data as { tree: Array<{ name: string; children: unknown[] }>; count: number };
    expect(data.count).toBeGreaterThan(0);
    const core = data.tree.find((n) => n.name === "sim-core-01");
    expect(core).toBeDefined();
    expect(Array.isArray(core?.children)).toBe(true);
  });

  test("Performance: links มี 95th/Utilization และ availability คำนวณได้", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/performance/links`, { headers: authed(operator) }));
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.provider).toBe("simulated");
    const links = body.links as Array<{ currentUtilPct: number | null; p95_24h: number | null; p95_30d: number | null; series: unknown[] }>;
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) {
      if (link.currentUtilPct === null || link.p95_24h === null || link.p95_30d === null) continue; // interface down
      expect(link.currentUtilPct).toBeGreaterThanOrEqual(0);
      expect(link.currentUtilPct).toBeLessThanOrEqual(100);
      expect(link.p95_24h).toBeGreaterThan(0);
      expect(link.p95_30d).toBeGreaterThan(0);
      expect(link.series).toHaveLength(288);
    }

    const month = new Date().toISOString().slice(0, 7);
    const av = await app.handle(new Request(`${BASE}/api/v1/kpi/availability?month=${month}`, { headers: authed(operator) }));
    expect(av.status).toBe(200);
    const avData = (await json(av)).data as { availabilityPct: number; targetPct: number };
    expect(avData.availabilityPct).toBeGreaterThanOrEqual(avData.targetPct);
  });

  test("Dashboard live: online+offline = total และมี traffic series", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/dashboard/live`, { headers: authed(operator) }));
    expect(res.status).toBe(200);
    const body = await json(res);
    const devices = body.devices as { total: number; online: number; offline: number };
    expect(devices.online + devices.offline).toBe(devices.total);
    const traffic = body.traffic as { series: unknown[]; currentUtilPct: number };
    expect(traffic.series).toHaveLength(288);
    expect(traffic.currentUtilPct).toBeGreaterThanOrEqual(0);
  });

  test("Realtime SSE: ส่ง hello และ content-type ถูกต้อง", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/events/stream`, { headers: authed(operator) }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type") ?? "").toContain("text/event-stream");
    const reader = res.body?.getReader();
    expect(reader).toBeDefined();
    const first = await reader!.read();
    const text = new TextDecoder().decode(first.value);
    expect(text).toContain("hello");
    await reader!.cancel();
  });

  test("Maintenance Window: ระงับแจ้งเตือนที่อยู่ในช่วง Maintenance", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-ap-aks-114" } });
    expect(device).not.toBeNull();
    await prisma.maintenanceWindow.deleteMany({ where: { title: "ทดสอบ MW" } });

    const create = await app.handle(
      new Request(`${BASE}/api/v1/maintenance-windows`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          title: "ทดสอบ MW",
          startsAt: new Date(Date.now() - 3600_000).toISOString(),
          endsAt: new Date(Date.now() + 3600_000).toISOString(),
          scopeType: "device",
          deviceId: device!.id,
          reason: "ทดสอบ suppression",
        }),
      }),
    );
    expect(create.status).toBe(200);

    const fingerprint = `mw-test-${Date.now()}`;
    const ingest = await app.handle(
      new Request(`${BASE}/internal/alerts`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({
          alerts: [
            {
              fingerprint,
              status: "firing",
              labels: { alertname: "MWTest", instance: device!.mgmtIp, severity: "high" },
              annotations: { summary: "ทดสอบ Maintenance" },
            },
          ],
        }),
      }),
    );
    expect(ingest.status).toBe(200);
    const alert = await prisma.alert.findFirst({ where: { fingerprint } });
    expect(alert?.state).toBe("suppressed");
    expect(alert?.suppressedReason ?? "").toContain("Maintenance Window");

    await prisma.alert.deleteMany({ where: { fingerprint } });
    await prisma.maintenanceWindow.deleteMany({ where: { title: "ทดสอบ MW" } });
  });

  test("Config Backup: อัปโหลด sha256 และ diff สองเวอร์ชัน", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "test-config-" } } });

    async function upload(filename: string, content: string) {
      const res = await app.handle(
        new Request(`${BASE}/api/v1/configs`, {
          method: "POST",
          headers: authed(netadmin, { "content-type": "application/json" }),
          body: JSON.stringify({ deviceId: device!.id, filename, content }),
        }),
      );
      expect(res.status).toBe(200);
      return (await json(res)).data as { id: string; sha256: string };
    }

    const first = await upload("test-config-1.txt", "interface Gi1/0/1\n description uplink\n shutdown\n");
    const second = await upload("test-config-2.txt", "interface Gi1/0/1\n description uplink-to-core\n");
    expect(first.sha256).toHaveLength(64);
    expect((first as { gitCommit?: string }).gitCommit).toMatch(/^[0-9a-f]{40}$/);

    const stored = await prisma.configBackup.findUnique({ where: { id: first.id } });
    expect(stored?.content.startsWith("enc:")).toBe(true);
    expect(stored?.content.includes("interface Gi1/0/1")).toBe(false);

    const detail = await app.handle(new Request(`${BASE}/api/v1/configs/${first.id}`, { headers: authed(netadmin) }));
    expect(detail.status).toBe(200);
    expect(((await json(detail)).data as { content: string }).content).toContain("interface Gi1/0/1");

    const diff = await app.handle(
      new Request(`${BASE}/api/v1/configs/diff?from=${first.id}&to=${second.id}`, { headers: authed(netadmin) }),
    );
    expect(diff.status).toBe(200);
    const d = (await json(diff)).data as { added: number; removed: number; unified: string };
    expect(d.added).toBeGreaterThan(0);
    expect(d.removed).toBeGreaterThan(0);
    expect(d.unified).toContain("+interface Gi1/0/1".slice(0, 0) + "description uplink-to-core");

    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "test-config-" } } });
  });

  test("Change: draft → submit → อนุมัติ (SoD) → แนบ backup → start → test", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ Change" } } });
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "test-chg-" } } });

    const create = await app.handle(
      new Request(`${BASE}/api/v1/changes`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          deviceId: device!.id,
          title: "ทดสอบ Change",
          description: "เปลี่ยน VLAN",
          reason: "จำเป็นต่อการขยายเครือข่าย",
          impact: "ผู้ใช้ VLAN 10 หลุดไม่เกิน 5 นาที",
          risk: "medium",
          windowStart: new Date(Date.now() + 86_400_000).toISOString(),
          windowEnd: new Date(Date.now() + 90_000_000).toISOString(),
          rollbackPlan: "restore config จาก backup",
        }),
      }),
    );
    expect(create.status).toBe(200);
    const change = (await json(create)).data as { id: string; no: string; status: string };
    expect(change.no.startsWith("CHG-")).toBe(true);
    expect(change.status).toBe("draft");

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/submit`, { method: "POST", headers: authed(netadmin) }),
    );
    expect(submit.status).toBe(200);

    const approve = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/approve`, { method: "POST", headers: authed(admin) }),
    );
    expect(approve.status).toBe(200);

    const backupRes = await app.handle(
      new Request(`${BASE}/api/v1/configs`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ deviceId: device!.id, filename: "test-chg-before.txt", content: "hostname core\n" }),
      }),
    );
    const backup = (await json(backupRes)).data as { id: string };

    const attach = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/backup`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ backupId: backup.id }),
      }),
    );
    expect(attach.status).toBe(200);

    const start = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/start`, { method: "POST", headers: authed(netadmin) }),
    );
    expect(start.status).toBe(200);

    const testRes = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/test`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ result: "pass", registryUpdated: true, note: "ทดสอบผ่าน" }),
      }),
    );
    expect(testRes.status).toBe(200);
    expect(((await json(testRes)).data as { status: string }).status).toBe("completed");

    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ Change" } } });
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "test-chg-" } } });
  });

  test("Oxidized: internal capture เขียนคอนฟิกลง Git และคืน commit", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "oxidized-test-" } } });

    const res = await app.handle(
      new Request(`${BASE}/internal/configs/${device!.id}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ filename: "oxidized-test-1.cfg", content: "hostname sim-core-01\nend\n" }),
      }),
    );
    expect(res.status).toBe(200);
    const backup = (await json(res)).data as { gitCommit: string };
    expect(backup.gitCommit).toMatch(/^[0-9a-f]{40}$/);

    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "oxidized-test-" } } });
  });

  test("Remote Git: push commit ไป bare repository", () => {
    const dir = mkdtempSync(join(tmpdir(), "mcru-git-"));
    try {
      const bare = join(dir, "remote.git");
      const init = Bun.spawnSync({ cmd: ["git", "init", "--bare", bare], stdout: "pipe", stderr: "pipe" });
      expect(init.exitCode).toBe(0);

      const result = captureConfigToGit("sim-core-01", "remote-test.cfg", "hostname core\nend\n", bare, "main");
      expect(result.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(result.pushed).toBe(true);

      const rev = Bun.spawnSync({ cmd: ["git", "--git-dir", bare, "rev-parse", "main"], stdout: "pipe", stderr: "pipe" });
      expect(rev.exitCode).toBe(0);
      expect(rev.stdout.toString().trim()).toBe(result.commit);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("Email: Change submit สร้าง outbox และ process ส่งสำเร็จ", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ Email" } } });

    const create = await app.handle(
      new Request(`${BASE}/api/v1/changes`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          deviceId: device!.id,
          title: "ทดสอบ Email",
          reason: "ทดสอบ email outbox",
          impact: "ไม่มี",
          risk: "medium",
          windowStart: new Date(Date.now() + 86_400_000).toISOString(),
          windowEnd: new Date(Date.now() + 90_000_000).toISOString(),
          rollbackPlan: "restore backup",
        }),
      }),
    );
    expect(create.status).toBe(200);
    const change = (await json(create)).data as { id: string; no: string };

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/submit`, { method: "POST", headers: authed(netadmin) }),
    );
    expect(submit.status).toBe(200);

    const outbox = await app.handle(new Request(`${BASE}/api/v1/admin/email-outbox`, { headers: authed(admin) }));
    expect(outbox.status).toBe(200);
    const body = await json(outbox);
    const rows = body.data as Array<{ toEmail: string; subject: string; status: string }>;
    expect(rows.some((r) => r.toEmail === "admin@mcru.local" && r.subject.includes(change.no))).toBe(true);
    expect(((body.counts as { queued: number }).queued)).toBeGreaterThanOrEqual(1);

    const process = await app.handle(
      new Request(`${BASE}/internal/email/process`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ limit: 50 }),
      }),
    );
    expect(process.status).toBe(200);
    expect(((await json(process)).data as { sent: number }).sent).toBeGreaterThanOrEqual(1);

    const scheduler = await app.handle(new Request(`${BASE}/api/v1/admin/scheduler`, { headers: authed(admin) }));
    expect(scheduler.status).toBe(200);
    expect(((await json(scheduler)).data as { started: boolean }).started).toBe(false);

    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ Email" } } });
    await prisma.notification.deleteMany({ where: { link: { contains: change.id } } });
    await prisma.emailOutbox.deleteMany({ where: { subject: { contains: change.no } } });
  });

  test("IPAM: Subnet/Address ตรวจช่วง IP และกันซ้ำ", async () => {
    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.50.0/24" } });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/ipam/subnets`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ cidr: "192.168.50.0/24", name: "ทดสอบ VLAN 50", vlanId: 50, gateway: "192.168.50.1" }),
      }),
    );
    expect(create.status).toBe(200);
    const subnet = (await json(create)).data as { id: string };

    const add = await app.handle(
      new Request(`${BASE}/api/v1/ipam/subnets/${subnet.id}/addresses`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ ip: "192.168.50.10", status: "used", note: "ทดสอบ" }),
      }),
    );
    expect(add.status).toBe(200);

    const duplicate = await app.handle(
      new Request(`${BASE}/api/v1/ipam/subnets/${subnet.id}/addresses`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ ip: "192.168.50.10", status: "used" }),
      }),
    );
    expect(duplicate.status).toBe(409);

    const outside = await app.handle(
      new Request(`${BASE}/api/v1/ipam/subnets/${subnet.id}/addresses`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ ip: "192.168.51.10", status: "used" }),
      }),
    );
    expect(outside.status).toBe(400);

    const list = await app.handle(new Request(`${BASE}/api/v1/ipam/subnets`, { headers: authed(netadmin) }));
    expect(list.status).toBe(200);
    const data = ((await json(list)).data as Array<{ id: string; usedAddresses: number }>).find((s) => s.id === subnet.id);
    expect(data?.usedAddresses).toBe(1);

    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.50.0/24" } });
  });

  test("Config retention: ลบเวอร์ชันเก่าและเก็บล่าสุดตามจำนวน", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-edge-fw-01" } });
    expect(device).not.toBeNull();
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "retention-test-" } } });
    for (let i = 0; i < 5; i++) {
      await prisma.configBackup.create({
        data: {
          deviceId: device!.id,
          filename: `retention-test-${i}.cfg`,
          sha256: "a".repeat(64),
          content: `enc:legacy-${i}`,
          capturedAt: new Date(Date.now() - (100 + i) * 86_400_000),
        },
      });
    }
    const res = await app.handle(
      new Request(`${BASE}/internal/config/retention`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ days: 30, keepLatest: 2 }),
      }),
    );
    expect(res.status).toBe(200);
    const result = (await json(res)).data as { deleted: number };
    expect(result.deleted).toBeGreaterThanOrEqual(3);
    const remaining = await prisma.configBackup.count({ where: { filename: { startsWith: "retention-test-" } } });
    expect(remaining).toBe(2);
    await prisma.configBackup.deleteMany({ where: { filename: { startsWith: "retention-test-" } } });
  });

  test("IPAM: import CSV และ export กลับได้", async () => {
    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.70.0/24" } });
    const csv = [
      "type,cidr,name,vlanId,gateway,ip,status,deviceName,note",
      "subnet,192.168.70.0/24,VLAN TEST,70,192.168.70.1,,,,",
      "address,192.168.70.0/24,,,,192.168.70.10,used,sim-core-01,imported",
    ].join("\n");
    const res = await app.handle(
      new Request(`${BASE}/api/v1/ipam/import`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ csv }),
      }),
    );
    expect(res.status).toBe(200);
    const summary = (await json(res)).data as { subnetsCreated: number; addressesUpserted: number };
    expect(summary.subnetsCreated).toBe(1);
    expect(summary.addressesUpserted).toBe(1);

    const exp = await app.handle(new Request(`${BASE}/api/v1/ipam/export`, { headers: authed(netadmin) }));
    expect(exp.status).toBe(200);
    expect(exp.headers.get("content-type") ?? "").toContain("text/csv");
    const text = await exp.text();
    expect(text).toContain("192.168.70.10");
    expect(text).toContain("VLAN TEST");

    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.70.0/24" } });
  });

  test("CAB: Change ความเสี่ยงสูงต้องอนุมัติ 2 คน (และคนเดิมซ้ำไม่ได้)", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ CAB" } } });

    const create = await app.handle(
      new Request(`${BASE}/api/v1/changes`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          deviceId: device!.id,
          title: "ทดสอบ CAB",
          reason: "ทดสอบ multi-level approval",
          impact: "ไม่มี",
          risk: "high",
          windowStart: new Date(Date.now() + 86_400_000).toISOString(),
          windowEnd: new Date(Date.now() + 90_000_000).toISOString(),
          rollbackPlan: "restore backup",
        }),
      }),
    );
    expect(create.status).toBe(200);
    const change = (await json(create)).data as { id: string; requiredApprovals: number };
    expect(change.requiredApprovals).toBe(2);

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/submit`, { method: "POST", headers: authed(netadmin) }),
    );
    expect(submit.status).toBe(200);

    const adminNotes = await app.handle(new Request(`${BASE}/api/v1/notifications`, { headers: authed(admin) }));
    expect(adminNotes.status).toBe(200);
    const adminList = ((await json(adminNotes)).data as Array<{ type: string; link: string | null }>);
    expect(adminList.some((n) => n.type === "change.pending_approval" && n.link === `/changes/${change.id}`)).toBe(true);

    const operatorNotes = await app.handle(new Request(`${BASE}/api/v1/notifications`, { headers: authed(operator) }));
    const operatorList = ((await json(operatorNotes)).data as Array<{ link: string | null }>);
    expect(operatorList.some((n) => n.link === `/changes/${change.id}`)).toBe(false);

    const first = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/approve`, { method: "POST", headers: authed(admin) }),
    );
    expect(first.status).toBe(200);
    const afterFirst = (await json(first)).data as { status: string; approvals: unknown[] };
    expect(afterFirst.status).toBe("pending_approval");
    expect(afterFirst.approvals).toHaveLength(1);

    const duplicate = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/approve`, { method: "POST", headers: authed(admin) }),
    );
    expect(duplicate.status).toBe(409);

    const second = await app.handle(
      new Request(`${BASE}/api/v1/changes/${change.id}/approve`, { method: "POST", headers: authed(approver2) }),
    );
    expect(second.status).toBe(200);
    const afterSecond = (await json(second)).data as { status: string; approvals: unknown[] };
    expect(afterSecond.status).toBe("approved");
    expect(afterSecond.approvals).toHaveLength(2);

    await prisma.change.deleteMany({ where: { title: { startsWith: "ทดสอบ CAB" } } });
    await prisma.notification.deleteMany({ where: { link: { contains: change.id } } });
  });

  test("Scheduler lease: กันงานซ้ำ และรับต่อเมื่อ lease หมดอายุ", async () => {
    await prisma.schedulerLease.deleteMany({ where: { name: "test-lease" } });
    const first = await withLease("test-lease", 5000, async () => {
      const second = await withLease("test-lease", 5000, async () => "second");
      return second.ran;
    });
    expect(first.ran).toBe(true);
    expect(first.result).toBe(false);

    await prisma.schedulerLease.create({
      data: { name: "test-lease", holder: "old-holder", expiresAt: new Date(Date.now() - 1000) },
    });
    const third = await withLease("test-lease", 5000, async () => "third");
    expect(third.ran).toBe(true);
    expect(third.result).toBe("third");
    await prisma.schedulerLease.deleteMany({ where: { name: "test-lease" } });
  });

  test("Git push retry: capture ล้มเหลวไม่ throw และ pushPending สำเร็จภายหลัง", async () => {
    const device = await prisma.device.findFirst({ where: { name: "sim-core-01" } });
    expect(device).not.toBeNull();
    const badRemote = join(tmpdir(), `missing-remote-${Date.now()}`);
    const capture = captureConfigToGit("sim-core-01", "push-test.cfg", "hostname core\n", badRemote, "main", {
      retry: 1,
      delayMs: 0,
    });
    expect(capture.pushed).toBe(false);
    expect(capture.pushAttempts).toBe(2);

    const dir = mkdtempSync(join(tmpdir(), "mcru-push-"));
    try {
      const bare = join(dir, "remote.git");
      expect(Bun.spawnSync({ cmd: ["git", "init", "--bare", bare], stdout: "pipe", stderr: "pipe" }).exitCode).toBe(0);
      const row = await prisma.configBackup.create({
        data: {
          deviceId: device!.id,
          filename: "push-test.cfg",
          sha256: "a".repeat(64),
          content: "enc:x",
          gitCommit: capture.commit,
          gitPushed: false,
        },
      });
      const result = await pushPendingConfigs(bare, "main");
      expect(result.failed).toBe(0);
      expect(result.pushed).toBeGreaterThanOrEqual(1);
      const after = await prisma.configBackup.findUnique({ where: { id: row.id } });
      expect(after?.gitPushed).toBe(true);
      await prisma.configBackup.deleteMany({ where: { filename: "push-test.cfg" } });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("IPAM scan: พบอุปกรณ์นอก Subnet และสร้าง IP ที่ขาด", async () => {
    await prisma.device.deleteMany({ where: { name: { startsWith: "scan-test-" } } });
    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.80.0/24" } });
    await prisma.ipSubnet.create({ data: { cidr: "192.168.80.0/24", name: "scan-test subnet" } });
    const inside = await prisma.device.create({
      data: { name: "scan-test-in", type: "access_switch", layer: "access", mgmtIp: "192.168.80.10" },
    });
    await prisma.device.create({
      data: { name: "scan-test-out", type: "access_switch", layer: "access", mgmtIp: "198.51.100.77" },
    });

    const res = await app.handle(new Request(`${BASE}/api/v1/ipam/scan`, { method: "POST", headers: authed(netadmin) }));
    expect(res.status).toBe(200);
    const data = (await json(res)).data as {
      created: Array<{ device: string; ip: string }>;
      outside: Array<{ device: string; ip: string }>;
    };
    expect(data.created.some((c) => c.device === "scan-test-in" && c.ip === "192.168.80.10")).toBe(true);
    expect(data.outside.some((o) => o.device === "scan-test-out")).toBe(true);

    const addr = await prisma.ipAddress.findFirst({ where: { ip: "192.168.80.10" } });
    expect(addr?.deviceId).toBe(inside.id);

    await prisma.ipSubnet.deleteMany({ where: { cidr: "192.168.80.0/24" } });
    await prisma.device.deleteMany({ where: { name: { startsWith: "scan-test-" } } });
  });

  test("Accounting: นำเข้าข้อมูลรายวัน + completeness + storage", async () => {
    const iface = await prisma.interface.findFirst({ where: { device: { name: "sim-core-01" } } });
    expect(iface).not.toBeNull();
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - 1);
    const day = date.toISOString().slice(0, 10);

    const ingest = await app.handle(
      new Request(`${BASE}/internal/traffic/daily`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({
          rows: [{ interfaceId: iface!.id, date: day, inBytes: 5_000_000_000, outBytes: 1_000_000_000, source: "test" }],
        }),
      }),
    );
    expect(ingest.status).toBe(200);
    expect(((await json(ingest)).upserted as number)).toBe(1);

    const traffic = await app.handle(new Request(`${BASE}/api/v1/accounting/traffic?days=7`, { headers: authed(admin) }));
    expect(traffic.status).toBe(200);
    const rows = ((await json(traffic)).data as Array<{ inBytes: string; date: string }>);
    expect(rows.some((r) => r.date === day && r.inBytes === "5000000000")).toBe(true);

    const completeness = await app.handle(new Request(`${BASE}/api/v1/accounting/completeness?days=90`, { headers: authed(admin) }));
    expect(completeness.status).toBe(200);
    const c = ((await json(completeness)).data as { completenessPct: number; present: number });
    expect(c.present).toBeGreaterThanOrEqual(1);
    expect(c.completenessPct).toBeGreaterThan(0);

    const storage = await app.handle(new Request(`${BASE}/api/v1/accounting/storage`, { headers: authed(admin) }));
    expect(storage.status).toBe(200);
    const s = ((await json(storage)).data as { totalBytes: string; capacityGb: number });
    expect(typeof s.totalBytes).toBe("string");
    expect(s.capacityGb).toBeGreaterThan(0);

    await prisma.trafficDaily.deleteMany({ where: { source: "test" } });
  });

  test("Security: สร้างเหตุการณ์ → เก็บธงกฎหมาย → เลื่อนขั้น + posture", async () => {
    await prisma.securityEvent.deleteMany({ where: { source: "test" } });
    await prisma.device.updateMany({ where: { name: "sim-ap-aks-114" }, data: { snmpVersion: "2c", snmpDefaultCommunity: true } });

    const create = await app.handle(
      new Request(`${BASE}/api/v1/security/events`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ title: "ทดสอบเหตุการณ์ความปลอดภัย", severity: "high", flagsLegal: true, flagsPdpa: true }),
      }),
    );
    expect(create.status).toBe(200);
    const event = (await json(create)).data as { id: string; stage: number; reportDueAt: string | null };
    expect(event.stage).toBe(1);
    expect(event.reportDueAt).not.toBeNull();

    const advance = await app.handle(
      new Request(`${BASE}/api/v1/security/events/${event.id}/advance`, { method: "POST", headers: authed(admin) }),
    );
    expect(advance.status).toBe(200);
    const next = (await json(advance)).data as { stage: number };
    expect(next.stage).toBe(2);

    const posture = await app.handle(new Request(`${BASE}/api/v1/security/posture`, { headers: authed(admin) }));
    expect(posture.status).toBe(200);
    const p = ((await json(posture)).data as { findings: Array<{ issue: string }> });
    expect(p.findings.some((f) => f.issue.includes("SNMPv2c"))).toBe(true);

    const summary = await app.handle(new Request(`${BASE}/api/v1/security/summary`, { headers: authed(admin) }));
    expect(summary.status).toBe(200);

    await prisma.securityEvent.deleteMany({ where: { source: "test" } });
  });

  test("Reports: สร้างรายงาน 7 KPI → ต้องมีข้อเสนอ → submit แล้วแก้ไม่ได้", async () => {
    const month = new Date().toISOString().slice(0, 7);
    await prisma.monthlyReport.deleteMany({ where: { month } });

    const get = await app.handle(new Request(`${BASE}/api/v1/reports/monthly?month=${month}`, { headers: authed(admin) }));
    expect(get.status).toBe(200);
    const report = (await json(get)).data as { id: string; status: string; content: { kpis: unknown[] } };
    expect(report.status).toBe("draft");
    expect(report.content.kpis).toHaveLength(7);

    const early = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(early.status).toBe(422);

    const patch = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ recommendations: "เพิ่ม backup link และทบทวน firewall รายเดือน", satisfactionScore: 4.5 }),
      }),
    );
    expect(patch.status).toBe(200);

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(submit.status).toBe(200);
    const submitted = (await json(submit)).data as { status: string; hash: string };
    expect(submitted.status).toBe("submitted");
    expect(submitted.hash).toHaveLength(64);

    const again = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(again.status).toBe(409);

    const csv = await app.handle(new Request(`${BASE}/api/v1/reports/monthly/${month}/export.csv`, { headers: authed(admin) }));
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain("kpi");

    await prisma.monthlyReport.deleteMany({ where: { month } });
  });

  test("Legal: Hold (SoD) → Disclosure → approve → deliver พร้อม hash", async () => {
    const caseNo = "ทดสอบคดี 5b";
    await prisma.disclosureRequest.deleteMany({ where: { caseNo } });
    await prisma.legalHold.deleteMany({ where: { caseNo } });
    const end = new Date();
    const start = new Date(Date.now() - 10 * 86_400_000);

    const create = await app.handle(
      new Request(`${BASE}/api/v1/legal/holds`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          caseNo,
          title: "ทดสอบ Legal Hold",
          scopeStart: start.toISOString(),
          scopeEnd: end.toISOString(),
          dataTypes: ["traffic"],
        }),
      }),
    );
    expect(create.status).toBe(200);
    const hold = (await json(create)).data as { id: string; status: string };
    expect(hold.status).toBe("pending");

    const approve = await app.handle(
      new Request(`${BASE}/api/v1/legal/holds/${hold.id}/approve`, { method: "POST", headers: authed(legal2) }),
    );
    expect(approve.status).toBe(200);
    expect(((await json(approve)).data as { status: string }).status).toBe("active");

    const disclosureRes = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          caseNo,
          agency: "หน่วยงานทดสอบ",
          requesterName: "เจ้าหน้าที่ทดสอบ",
          letterRef: "ทดสอบ 5b/2569",
          holdId: hold.id,
          scopeStart: start.toISOString(),
          scopeEnd: end.toISOString(),
          dataTypes: ["traffic"],
        }),
      }),
    );
    expect(disclosureRes.status).toBe(200);
    const disclosure = (await json(disclosureRes)).data as { id: string; status: string };
    expect(disclosure.status).toBe("pending");

    const approveDisclosure = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/approve`, { method: "POST", headers: authed(legal2) }),
    );
    expect(approveDisclosure.status).toBe(200);

    const deliver = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/deliver`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ recipientName: "เจ้าหน้าที่รับข้อมูล" }),
      }),
    );
    expect(deliver.status).toBe(200);
    const delivered = (await json(deliver)).data as { status: string; fileHash: string; rowCount: number };
    expect(delivered.status).toBe("delivered");
    expect(delivered.fileHash).toHaveLength(64);
    expect(delivered.rowCount).toBeGreaterThanOrEqual(0);

    const exportRes = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/export`, { headers: authed(admin) }),
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type") ?? "").toContain("text/csv");
    expect(exportRes.headers.get("x-file-sha256")).toBe(delivered.fileHash);

    await prisma.disclosureRequest.deleteMany({ where: { caseNo } });
    await prisma.legalHold.deleteMany({ where: { caseNo } });
  });

  test("Traffic retention: ข้อมูลที่ติด Legal Hold ต้องไม่ถูกลบ", async () => {
    const iface = await prisma.interface.findFirst({ where: { device: { name: "sim-core-01" } } });
    expect(iface).not.toBeNull();
    const oldDate = new Date();
    oldDate.setUTCHours(0, 0, 0, 0);
    oldDate.setUTCDate(oldDate.getUTCDate() - 200);
    await prisma.trafficDaily.deleteMany({ where: { interfaceId: iface!.id, date: oldDate } });
    await prisma.trafficDaily.create({
      data: { interfaceId: iface!.id, date: oldDate, inBytes: 1n, outBytes: 1n, source: "test-retention" },
    });
    const hold = await prisma.legalHold.create({
      data: {
        caseNo: "ทดสอบ retention",
        title: "Hold สำหรับ retention",
        scopeStart: new Date(oldDate.getTime() - 86_400_000),
        scopeEnd: new Date(oldDate.getTime() + 86_400_000),
        expiresAt: new Date(oldDate.getTime() + 86_400_000),
        dataTypes: ["traffic"],
        status: "active",
      },
    });

    const first = await app.handle(
      new Request(`${BASE}/internal/traffic/retention`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ days: 90 }),
      }),
    );
    expect(first.status).toBe(200);
    expect(((await json(first)).data as { protected: number }).protected).toBeGreaterThanOrEqual(1);
    expect(await prisma.trafficDaily.findFirst({ where: { interfaceId: iface!.id, date: oldDate } })).not.toBeNull();

    await prisma.legalHold.update({ where: { id: hold.id }, data: { status: "released" } });
    const second = await app.handle(
      new Request(`${BASE}/internal/traffic/retention`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ days: 90 }),
      }),
    );
    expect(second.status).toBe(200);
    expect(await prisma.trafficDaily.findFirst({ where: { interfaceId: iface!.id, date: oldDate } })).toBeNull();
    await prisma.legalHold.deleteMany({ where: { caseNo: "ทดสอบ retention" } });
  });

  test("SIEM connector: sync จาก mock API และ dedupe", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: () =>
        Response.json({
          alerts: [{ id: "evt-1", severity: "high", title: "ตรวจพบการบุกรุก (ทดสอบ)" }],
        }),
    });
    try {
      await prisma.integration.deleteMany({ where: { name: "SIEM ทดสอบ" } });
      await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: "siem:" } } });
      const create = await app.handle(
        new Request(`${BASE}/api/v1/integrations`, {
          method: "POST",
          headers: authed(admin, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "SIEM ทดสอบ", type: "siem", baseUrl: `http://127.0.0.1:${server.port}/alerts`, enabled: true }),
        }),
      );
      expect(create.status).toBe(200);
      const integration = (await json(create)).data as { id: string };

      const sync = await app.handle(
        new Request(`${BASE}/api/v1/integrations/${integration.id}/sync`, { method: "POST", headers: authed(admin) }),
      );
      expect(sync.status).toBe(200);
      expect(((await json(sync)).data as { created: number }).created).toBe(1);

      const syncAgain = await app.handle(
        new Request(`${BASE}/api/v1/integrations/${integration.id}/sync`, { method: "POST", headers: authed(admin) }),
      );
      expect(((await json(syncAgain)).data as { updated: number }).updated).toBe(1);
      expect(await prisma.securityEvent.count({ where: { externalId: { startsWith: `${integration.id}:` } } })).toBe(1);

      await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `${integration.id}:` } } });
      await prisma.integration.deleteMany({ where: { id: integration.id } });
    } finally {
      server.stop(true);
    }
  });

  test("Reports export: XLSX และ PDF ใช้งานได้", async () => {
    if (process.env.SKIP_PDF_TEST === "1") return;
    const month = new Date().toISOString().slice(0, 7);
    await prisma.monthlyReport.deleteMany({ where: { month } });
    const get = await app.handle(new Request(`${BASE}/api/v1/reports/monthly?month=${month}`, { headers: authed(admin) }));
    expect(get.status).toBe(200);

    const xlsx = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}/export.xlsx`, { headers: authed(admin) }),
    );
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-type") ?? "").toContain("spreadsheetml");
    const xbuf = new Uint8Array(await xlsx.arrayBuffer());
    expect(xbuf[0]).toBe(0x50);
    expect(xbuf[1]).toBe(0x4b);

    const pdf = await app.handle(
      new Request(`${BASE}/api/v1/reports/monthly/${month}/export.pdf`, { headers: authed(admin) }),
    );
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type") ?? "").toContain("application/pdf");
    const pbuf = new Uint8Array(await pdf.arrayBuffer());
    expect(new TextDecoder().decode(pbuf.slice(0, 4))).toBe("%PDF");

    await prisma.monthlyReport.deleteMany({ where: { month } });
  });

  test("Admin users: สร้าง/ปิดใช้งาน/รีเซ็ต MFA และกันปิดตัวเอง", async () => {
    await prisma.user.deleteMany({ where: { username: "testuser5c" } });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/users`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          username: "testuser5c",
          fullName: "ผู้ใช้ทดสอบ",
          email: "testuser5c@mcru.local",
          password: "TestPass!2569",
          roles: ["operator"],
        }),
      }),
    );
    expect(create.status).toBe(200);
    const created = (await json(create)).data as { id: string };

    const list = await app.handle(new Request(`${BASE}/api/v1/users`, { headers: authed(admin) }));
    expect(list.status).toBe(200);
    expect(((await json(list)).data as Array<{ username: string }>).some((u) => u.username === "testuser5c")).toBe(true);

    const disable = await app.handle(
      new Request(`${BASE}/api/v1/users/${created.id}`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ isActive: false }),
      }),
    );
    expect(disable.status).toBe(200);

    const reset = await app.handle(
      new Request(`${BASE}/api/v1/users/${created.id}/reset-mfa`, { method: "POST", headers: authed(admin) }),
    );
    expect(reset.status).toBe(200);

    const selfDisable = await app.handle(
      new Request(`${BASE}/api/v1/users/${(await (async () => {
        const me = await app.handle(new Request(`${BASE}/api/v1/auth/me`, { headers: authed(admin) }));
        return ((await json(me)).user as { id: string }).id;
      })())}`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ isActive: false }),
      }),
    );
    expect(selfDisable.status).toBe(400);
    await prisma.user.deleteMany({ where: { username: "testuser5c" } });
  });

  test("Disclosure multi-type: ส่งมอบ JSON รวม incidents/security/audit", async () => {
    const caseNo = "ทดสอบคดี multi";
    await prisma.disclosureRequest.deleteMany({ where: { caseNo } });
    await prisma.legalHold.deleteMany({ where: { caseNo } });
    const end = new Date();
    const start = new Date(Date.now() - 30 * 86_400_000);
    const hold = await prisma.legalHold.create({
      data: {
        caseNo,
        title: "Hold multi",
        scopeStart: start,
        scopeEnd: end,
        expiresAt: end,
        dataTypes: ["traffic", "incidents", "security", "audit"],
        status: "active",
      },
    });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          caseNo,
          agency: "หน่วยงานทดสอบ",
          requesterName: "เจ้าหน้าที่",
          letterRef: "multi/2569",
          holdId: hold.id,
          scopeStart: start.toISOString(),
          scopeEnd: end.toISOString(),
          dataTypes: ["traffic", "incidents", "security", "audit"],
        }),
      }),
    );
    expect(create.status).toBe(200);
    const disclosure = (await json(create)).data as { id: string };
    const approve = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/approve`, { method: "POST", headers: authed(legal2) }),
    );
    expect(approve.status).toBe(200);
    const deliver = await app.handle(
      new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/deliver`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ recipientName: "ผู้รับ" }),
      }),
    );
    expect(deliver.status).toBe(200);
    const delivered = (await json(deliver)) as { contentType: string; data: { fileHash: string } };
    expect(delivered.contentType).toContain("application/json");

    const exp = await app.handle(new Request(`${BASE}/api/v1/legal/disclosures/${disclosure.id}/export`, { headers: authed(admin) }));
    expect(exp.status).toBe(200);
    expect(exp.headers.get("content-type") ?? "").toContain("application/json");
    const text = await exp.text();
    expect(text).toContain('"incidents"');
    expect(text).toContain('"security"');
    expect(exp.headers.get("x-file-sha256")).toBe(delivered.data.fileHash);

    await prisma.disclosureRequest.deleteMany({ where: { caseNo } });
    await prisma.legalHold.deleteMany({ where: { caseNo } });
  });

  test("Vulnerability: ทะเบียนช่องโหว่ + ปิดงาน", async () => {
    await prisma.vulnerability.deleteMany({ where: { title: { startsWith: "ทดสอบช่องโหว่" } } });
    const device = await prisma.device.findFirst({ where: { name: "sim-ap-aks-114" } });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/security/vulnerabilities`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ title: "ทดสอบช่องโหว่ CVE", severity: "high", deviceId: device!.id, cveId: "CVE-2026-0001", cvss: 8.1 }),
      }),
    );
    expect(create.status).toBe(200);
    const vuln = (await json(create)).data as { id: string; status: string };
    expect(vuln.status).toBe("open");

    const patch = await app.handle(
      new Request(`${BASE}/api/v1/security/vulnerabilities/${vuln.id}`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ status: "closed", fixedVersion: "sim-1.0.1", note: "อัปเดตแล้ว" }),
      }),
    );
    expect(patch.status).toBe(200);
    const closed = (await json(patch)).data as { status: string; resolvedAt: string | null };
    expect(closed.status).toBe("closed");
    expect(closed.resolvedAt).not.toBeNull();

    const list = await app.handle(new Request(`${BASE}/api/v1/security/vulnerabilities?status=closed`, { headers: authed(admin) }));
    expect(list.status).toBe(200);
    expect(((await json(list)).data as Array<{ id: string }>).some((v) => v.id === vuln.id)).toBe(true);
    await prisma.vulnerability.deleteMany({ where: { title: { startsWith: "ทดสอบช่องโหว่" } } });
  });

  test("Firewall review: สร้าง → submit แล้วแก้ไม่ได้", async () => {
    const period = "2026-11";
    await prisma.firewallReview.deleteMany({ where: { period, reviewer: "ทดสอบ 5d" } });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ period, reviewer: "ทดสอบ 5d", totalRules: 120, unusedRules: 12, findings: "กฎที่ไม่ได้ใช้ 12 รายการ" }),
      }),
    );
    expect(create.status).toBe(200);
    const review = (await json(create)).data as { id: string; status: string };
    expect(review.status).toBe("draft");

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews/${review.id}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(submit.status).toBe(200);
    expect(((await json(submit)).data as { status: string }).status).toBe("submitted");

    const edit = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews/${review.id}`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ unusedRules: 1 }),
      }),
    );
    expect(edit.status).toBe(409);
    await prisma.firewallReview.deleteMany({ where: { period, reviewer: "ทดสอบ 5d" } });
  });

  test("SIEM scheduler: syncEnabledIntegrations ซิงก์ทุกตัวที่เปิด", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: () => Response.json({ alerts: [{ id: "sched-1", severity: "medium", title: "Scheduler test" }] }),
    });
    try {
      await prisma.integration.deleteMany({ where: { name: "SIEM Scheduler Test" } });
      const integration = await prisma.integration.create({
        data: { name: "SIEM Scheduler Test", type: "siem", baseUrl: `http://127.0.0.1:${server.port}/alerts`, enabled: true },
      });
      const result = await syncEnabledIntegrations();
      expect(result.checked).toBeGreaterThanOrEqual(1);
      expect(result.created).toBeGreaterThanOrEqual(1);
      expect(await prisma.securityEvent.count({ where: { externalId: { startsWith: `${integration.id}:` } } })).toBe(1);
      await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `${integration.id}:` } } });
      await prisma.integration.deleteMany({ where: { id: integration.id } });
    } finally {
      server.stop(true);
    }
  });

  test("Syslog auth failures: เกินเกณฑ์สร้างเหตุการณ์ และ dedupe ในรอบเดียว", async () => {
    const ip = "203.0.113.77";
    await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `authfail:${ip}:` } } });
    await prisma.authFailureBucket.deleteMany({ where: { sourceIp: ip } });
    const send = (count: number) =>
      app.handle(
        new Request(`${BASE}/internal/security/auth-failures`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer test-token" },
          body: JSON.stringify({
            events: Array.from({ length: count }, (_, i) => ({ sourceIp: ip, username: `user${i}`, type: "ssh" })),
            threshold: 5,
            windowSec: 300,
          }),
        }),
      );

    const first = await send(3);
    expect(first.status).toBe(200);
    expect(((await json(first)).data as { created: number }).created).toBe(0);

    const second = await send(3);
    expect(second.status).toBe(200);
    expect(((await json(second)).data as { created: number }).created).toBe(1);

    const third = await send(2);
    expect(third.status).toBe(200);
    const thirdData = (await json(third)).data as { created: number; suppressed: number };
    expect(thirdData.created).toBe(0);
    expect(await prisma.securityEvent.count({ where: { externalId: { startsWith: `authfail:${ip}:` } } })).toBe(1);

    const summary = await app.handle(new Request(`${BASE}/api/v1/security/summary`, { headers: authed(admin) }));
    expect(((await json(summary)).data as { authFailures24h: number }).authFailures24h).toBeGreaterThanOrEqual(8);

    await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `authfail:${ip}:` } } });
    await prisma.authFailureBucket.deleteMany({ where: { sourceIp: ip } });
  });

  test("Firewall hit count: นำเข้ากฎและคำนวณกฎไม่ได้ใช้", async () => {
    const period = "2026-12";
    await prisma.firewallReview.deleteMany({ where: { period, reviewer: "ทดสอบ hit" } });
    const create = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ period, reviewer: "ทดสอบ hit", totalRules: 0, unusedRules: 0 }),
      }),
    );
    expect(create.status).toBe(200);
    const review = (await json(create)).data as { id: string };

    const rules = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews/${review.id}/rules`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({
          rules: [
            { id: "R-001", action: "permit", hits: 0 },
            { id: "R-002", action: "deny", hits: 0 },
            { id: "R-003", action: "permit", hits: 42 },
          ],
        }),
      }),
    );
    expect(rules.status).toBe(200);
    const updated = (await json(rules)).data as { totalRules: number; unusedRules: number; hitCountUpdatedAt: string | null };
    expect(updated.totalRules).toBe(3);
    expect(updated.unusedRules).toBe(2);
    expect(updated.hitCountUpdatedAt).not.toBeNull();

    const submit = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews/${review.id}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(submit.status).toBe(200);
    const after = await app.handle(
      new Request(`${BASE}/api/v1/security/firewall-reviews/${review.id}/rules`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ rules: [{ id: "R-009", hits: 1 }] }),
      }),
    );
    expect(after.status).toBe(409);
    await prisma.firewallReview.deleteMany({ where: { period, reviewer: "ทดสอบ hit" } });
  });

  test("Weekly report: สรุป 7 วัน + KPI และปฏิเสธ week ผิดรูป", async () => {
    const ok = await app.handle(new Request(`${BASE}/api/v1/reports/weekly`, { headers: authed(admin) }));
    expect(ok.status).toBe(200);
    const data = (await json(ok)).data as { week: string; start: string; end: string; kpis: unknown[]; sections: Record<string, unknown> };
    expect(data.week).toMatch(/^\d{4}-W\d{2}$/);
    expect(new Date(data.end).getTime() - new Date(data.start).getTime()).toBe(7 * 86_400_000);
    expect(data.kpis.length).toBe(4);
    expect(data.sections.incidents).toBeDefined();

    const bad = await app.handle(new Request(`${BASE}/api/v1/reports/weekly?week=bad`, { headers: authed(admin) }));
    expect(bad.status).toBe(400);
  });

  test("Annual report: 12 เดือน + KPI และปฏิเสธปีผิด", async () => {
    const ok = await app.handle(new Request(`${BASE}/api/v1/reports/annual?year=2026`, { headers: authed(admin) }));
    expect(ok.status).toBe(200);
    const data = (await json(ok)).data as { year: number; months: unknown[]; kpis: unknown[]; totals: { incidents: number } };
    expect(data.year).toBe(2026);
    expect(data.months.length).toBe(12);
    expect(data.kpis.length).toBe(3);
    expect(typeof data.totals.incidents).toBe("number");

    const bad = await app.handle(new Request(`${BASE}/api/v1/reports/annual?year=abc`, { headers: authed(admin) }));
    expect(bad.status).toBe(400);
  });

  test("Wazuh auth mode: ขอ token ด้วย Basic แล้วดึง alerts ด้วย Bearer", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: (req) => {
        const url = new URL(req.url);
        if (url.pathname === "/security/user/authenticate") {
          if (!(req.headers.get("authorization") ?? "").startsWith("Basic ")) return new Response("no basic", { status: 401 });
          return Response.json({ data: { token: "test-token-5h" } });
        }
        if (req.headers.get("authorization") !== "Bearer test-token-5h") return new Response("no token", { status: 401 });
        return Response.json({ data: { affected_items: [{ id: "wazuh-1", rule: { level: 10, description: "Wazuh alert" } }] } });
      },
    });
    try {
      await prisma.integration.deleteMany({ where: { name: "Wazuh auth test" } });
      const create = await app.handle(
        new Request(`${BASE}/api/v1/integrations`, {
          method: "POST",
          headers: authed(admin, { "content-type": "application/json" }),
          body: JSON.stringify({
            name: "Wazuh auth test",
            type: "wazuh",
            baseUrl: `http://127.0.0.1:${server.port}/alerts`,
            authMode: "wazuh",
            username: "wazuh",
            password: "Secret!2569",
            enabled: true,
          }),
        }),
      );
      expect(create.status).toBe(200);
      const integration = (await json(create)).data as { id: string; password: string | null };
      expect(integration.password).toBe("***");
      const row = await prisma.integration.findUnique({ where: { id: integration.id } });
      expect(row?.password).not.toBe("Secret!2569");

      const sync = await app.handle(
        new Request(`${BASE}/api/v1/integrations/${integration.id}/sync`, { method: "POST", headers: authed(admin) }),
      );
      expect(sync.status).toBe(200);
      expect(((await json(sync)).data as { created: number }).created).toBe(1);
      expect(await prisma.securityEvent.count({ where: { externalId: { startsWith: `${integration.id}:` } } })).toBe(1);
      await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `${integration.id}:` } } });
      await prisma.integration.deleteMany({ where: { id: integration.id } });
    } finally {
      server.stop(true);
    }
  });

  test("Weekly lock: submit แล้วได้ hash และแก้ไม่ได้", async () => {
    const week = currentIsoWeek();
    await prisma.periodReport.deleteMany({ where: { kind: "weekly", period: week } });
    const submit = await app.handle(
      new Request(`${BASE}/api/v1/reports/weekly/${week}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(submit.status).toBe(200);
    const submitted = (await json(submit)).data as { status: string; hash: string | null; submittedAt: string | null };
    expect(submitted.status).toBe("submitted");
    expect(submitted.hash).toHaveLength(64);
    expect(submitted.submittedAt).not.toBeNull();

    const get = await app.handle(new Request(`${BASE}/api/v1/reports/weekly?week=${week}`, { headers: authed(admin) }));
    expect(((await json(get)).data as { status: string }).status).toBe("submitted");

    const again = await app.handle(
      new Request(`${BASE}/api/v1/reports/weekly/${week}/submit`, { method: "POST", headers: authed(admin) }),
    );
    expect(again.status).toBe(409);
    await prisma.periodReport.deleteMany({ where: { kind: "weekly", period: week } });
  });

  test("Topology 2A: graph, summary และบันทึก layout", async () => {
    await prisma.topologyView.deleteMany({ where: { name: "Test Topology View" } });
    const devices = await prisma.device.findMany({
      where: { name: { in: ["sim-core-01", "sim-edge-fw-01"] } },
      orderBy: { name: "asc" },
    });
    expect(devices.length).toBe(2);
    const view = await prisma.topologyView.create({ data: { name: "Test Topology View", mode: "hierarchy" } });
    const a = await prisma.topologyNode.create({
      data: { viewId: view.id, deviceId: devices[0]!.id, kind: "device", x: 10, y: 20 },
    });
    const b = await prisma.topologyNode.create({
      data: { viewId: view.id, deviceId: devices[1]!.id, kind: "device", x: 100, y: 200 },
    });
    await prisma.topologyLink.deleteMany({
      where: { sourceDeviceId: devices[0]!.id, targetDeviceId: devices[1]!.id },
    });
    const link = await prisma.topologyLink.create({
      data: {
        sourceDeviceId: devices[0]!.id,
        targetDeviceId: devices[1]!.id,
        media: "ethernet",
        layer: "l2",
        kind: "trunk",
        status: "up",
        origin: "manual",
        verified: true,
      },
    });

    const views = await app.handle(new Request(`${BASE}/api/v1/topology/views`, { headers: authed(admin) }));
    expect(views.status).toBe(200);
    expect(((await json(views)).data as Array<{ id: string }>).some((v) => v.id === view.id)).toBe(true);

    const graph = await app.handle(new Request(`${BASE}/api/v1/topology/views/${view.id}/graph`, { headers: authed(admin) }));
    expect(graph.status).toBe(200);
    const data = (await json(graph)).data as {
      nodes: Array<{ id: string; status: string; dataOrigin: string }>;
      links: Array<{ id: string; status: string }>;
      summary: { devices: number; links: number };
    };
    expect(data.nodes.length).toBe(2);
    expect(data.links.length).toBe(1);
    expect(data.summary.devices).toBe(2);
    expect(data.summary.links).toBe(1);
    expect(["real", "simulated", "test"]).toContain(data.nodes[0]!.dataOrigin);

    const layout = await app.handle(
      new Request(`${BASE}/api/v1/topology/views/${view.id}/layout`, {
        method: "PATCH",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ nodes: [{ id: a.id, x: 33, y: 44 }] }),
      }),
    );
    expect(layout.status).toBe(200);
    const moved = await prisma.topologyNode.findUniqueOrThrow({ where: { id: a.id } });
    expect(moved.x).toBe(33);
    expect(moved.y).toBe(44);

    const snap1 = await app.handle(
      new Request(`${BASE}/api/v1/topology/views/${view.id}/snapshot`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "test-1" }),
      }),
    );
    expect(snap1.status).toBe(200);
    const snap1Data = (await json(snap1)).data as { id: string };
    const snap2 = await app.handle(
      new Request(`${BASE}/api/v1/topology/views/${view.id}/snapshot`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "test-2" }),
      }),
    );
    expect(snap2.status).toBe(200);
    const snap2Data = (await json(snap2)).data as { id: string };
    const list = await app.handle(new Request(`${BASE}/api/v1/topology/views/${view.id}/snapshots`, { headers: authed(admin) }));
    expect(((await json(list)).data as unknown[]).length).toBeGreaterThanOrEqual(2);
    const diff = await app.handle(
      new Request(`${BASE}/api/v1/topology/snapshots/${snap2Data.id}/diff?against=${snap1Data.id}`, { headers: authed(admin) }),
    );
    expect(diff.status).toBe(200);

    const metrics = await app.handle(new Request(`${BASE}/api/v1/topology/links/${link.id}/metrics`, { headers: authed(admin) }));
    expect(metrics.status).toBe(200);

    const impact = await app.handle(
      new Request(`${BASE}/api/v1/topology/views/${view.id}/impact?deviceId=${devices[0]!.id}`, { headers: authed(admin) }),
    );
    expect(impact.status).toBe(200);
    const impactData = (await json(impact)).data as { count: number; affected: Array<{ deviceId: string; depth: number; path: string[] }> };
    expect(impactData.count).toBe(1);
    expect(impactData.affected[0]!.deviceId).toBe(devices[1]!.id);
    expect(impactData.affected[0]!.depth).toBe(1);
    expect(impactData.affected[0]!.path.length).toBe(2);

    await prisma.topologyNode.update({ where: { id: a.id }, data: { x: 99, y: 99 } });
    const restore = await app.handle(
      new Request(`${BASE}/api/v1/topology/snapshots/${snap1Data.id}/restore`, { method: "POST", headers: authed(admin) }),
    );
    expect(restore.status).toBe(200);
    expect(((await json(restore)).data as { restored: number }).restored).toBeGreaterThan(0);
    const restored = await prisma.topologyNode.findUniqueOrThrow({ where: { id: a.id } });
    expect(restored.x).toBe(33);

    await prisma.topologyLink.deleteMany({ where: { sourceDeviceId: devices[0]!.id, targetDeviceId: devices[1]!.id } });
    await prisma.topologyNode.delete({ where: { id: b.id } });
    const fullRestore = await app.handle(
      new Request(`${BASE}/api/v1/topology/snapshots/${snap1Data.id}/restore`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ mode: "merge" }),
      }),
    );
    expect(fullRestore.status).toBe(200);
    const fullRestoreData = (await json(fullRestore)).data as { createdNodes: number; createdLinks: number };
    expect(fullRestoreData.createdNodes).toBeGreaterThanOrEqual(1);
    expect(fullRestoreData.createdLinks).toBeGreaterThanOrEqual(1);
    expect(await prisma.topologyNode.count({ where: { viewId: view.id } })).toBe(2);

    const alert = await prisma.alert.create({
      data: {
        deviceId: devices[0]!.id,
        severity: "critical",
        state: "open",
        fingerprint: `test:impact:${Date.now()}`,
        message: "test critical for impact",
      },
    });
    const graph2 = await app.handle(new Request(`${BASE}/api/v1/topology/views/${view.id}/graph`, { headers: authed(admin) }));
    const graph2Data = (await json(graph2)).data as {
      nodes: Array<{ deviceId: string; impacted: boolean; status: string }>;
      links: Array<{ impacted: boolean }>;
      summary: { impacted: number; impactedLinks: number };
    };
    expect(graph2Data.nodes.find((n) => n.deviceId === devices[0]!.id)?.status).toBe("critical");
    expect(graph2Data.nodes.find((n) => n.deviceId === devices[1]!.id)?.impacted).toBe(true);
    expect(graph2Data.summary.impacted).toBeGreaterThanOrEqual(1);
    expect(graph2Data.summary.impactedLinks).toBeGreaterThanOrEqual(1);
    await prisma.alert.delete({ where: { id: alert.id } });

    await prisma.topologyLink.deleteMany({ where: { sourceDeviceId: devices[0]!.id, targetDeviceId: devices[1]!.id } });
    await prisma.topologyView.delete({ where: { id: view.id } });
    void b;
  });

  test("Discovery 2B: LLDP evidence → proposed link → verify", async () => {
    const core = await prisma.device.findUnique({ where: { name: "sim-core-01" } });
    const edge = await prisma.device.findUnique({ where: { name: "sim-edge-fw-01" } });
    expect(core).not.toBeNull();
    expect(edge).not.toBeNull();
    await prisma.topologyLink.deleteMany({ where: { sourceDeviceId: core!.id, targetDeviceId: edge!.id, origin: "discovered" } });

    const noAuth = await app.handle(
      new Request(`${BASE}/internal/discovery/evidence`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: "lldp" }),
      }),
    );
    expect(noAuth.status).toBe(401);

    const ingest = await app.handle(
      new Request(`${BASE}/internal/discovery/evidence`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({
          source: "lldp",
          deviceId: core!.id,
          confidence: 0.92,
          payload: {
            localDeviceId: core!.id,
            localInterface: "Gi0/1",
            neighbors: [{ deviceId: edge!.id, remoteInterface: "Gi0/2" }],
          },
        }),
      }),
    );
    expect(ingest.status).toBe(200);
    const ingested = (await json(ingest)).data as { evidence: { id: string }; proposed: number };
    expect(ingested.proposed).toBe(1);

    const proposed = await app.handle(new Request(`${BASE}/api/v1/discovery/proposed`, { headers: authed(admin) }));
    expect(proposed.status).toBe(200);
    const list = (await json(proposed)).data as Array<{ id: string; sourceDevice: { name: string }; targetDevice: { name: string } }>;
    const link = list.find((l) => l.sourceDevice.name === "sim-core-01" && l.targetDevice.name === "sim-edge-fw-01");
    expect(link).toBeDefined();

    const verify = await app.handle(
      new Request(`${BASE}/api/v1/discovery/proposed/${link!.id}/verify`, { method: "POST", headers: authed(admin) }),
    );
    expect(verify.status).toBe(200);
    const row = await prisma.topologyLink.findUnique({ where: { id: link!.id } });
    expect(row?.verified).toBe(true);
    expect(row?.origin).toBe("discovered");

    await prisma.topologyLink.delete({ where: { id: link!.id } });
    await prisma.discoveryEvidence.delete({ where: { id: ingested.evidence.id } });
  });

  test("SNMP collector: v2c กับ mock agent + เก็บ evidence", async () => {
    await prisma.device.deleteMany({ where: { name: "snmp-test-device" } });
    await prisma.discoveryEvidence.deleteMany({ where: { ip: "127.0.0.1" } });
    const agent = snmp.createAgent({ port: 2162, disableAuthorization: true }, () => {});
    const mib = agent.getMib();
    mib.registerProviders([
      { name: "sysDescr", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.1", scalarType: snmp.ObjectType.OctetString, maxAccess: snmp.MaxAccess["read-only"] },
      { name: "sysName", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.5", scalarType: snmp.ObjectType.OctetString, maxAccess: snmp.MaxAccess["read-only"] },
      { name: "sysUpTime", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.3", scalarType: snmp.ObjectType.TimeTicks, maxAccess: snmp.MaxAccess["read-only"] },
      { name: "ifNumber", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.2.1", scalarType: snmp.ObjectType.Integer, maxAccess: snmp.MaxAccess["read-only"] },
    ]);
    mib.setScalarValue("sysDescr", "Demo SNMP Agent");
    mib.setScalarValue("sysName", "snmp-test-device");
    mib.setScalarValue("sysUpTime", 12345);
    mib.setScalarValue("ifNumber", 2);
    await new Promise((r) => setTimeout(r, 250));
    try {
      const device = await prisma.device.create({
        data: { name: "snmp-test-device", type: "server", layer: "server", mgmtIp: "127.0.0.1", origin: "test", status: "manual" },
      });
      const cred = await app.handle(
        new Request(`${BASE}/api/v1/devices/${device.id}/snmp-credential`, {
          method: "PUT",
          headers: authed(admin, { "content-type": "application/json" }),
          body: JSON.stringify({ community: "public", port: 2162 }),
        }),
      );
      expect(cred.status).toBe(200);
      const detail = await app.handle(new Request(`${BASE}/api/v1/devices/${device.id}`, { headers: authed(admin) }));
      const detailData = (await json(detail)).data as Record<string, unknown>;
      expect(detailData.snmpConfigured).toBe(true);
      expect("snmpCommunityEnc" in detailData).toBe(false);
      expect("snmpAuthEnc" in detailData).toBe(false);
      const collect = await app.handle(
        new Request(`${BASE}/api/v1/topology/devices/${device.id}/collect`, { method: "POST", headers: authed(admin) }),
      );
      expect(collect.status).toBe(200);
      const result = (await json(collect)).data as { info: { sysName: string; ifNumber: number } };
      expect(result.info.sysName).toBe("snmp-test-device");
      expect(result.info.ifNumber).toBe(2);
      expect(await prisma.discoveryEvidence.count({ where: { deviceId: device.id, source: "snmp" } })).toBe(1);
      const del = await app.handle(
        new Request(`${BASE}/api/v1/devices/${device.id}/snmp-credential`, { method: "DELETE", headers: authed(admin) }),
      );
      expect(del.status).toBe(200);
      const afterDelete = await app.handle(new Request(`${BASE}/api/v1/devices/${device.id}`, { headers: authed(admin) }));
      expect(((await json(afterDelete)).data as { snmpConfigured: boolean }).snmpConfigured).toBe(false);
      const historyRes = await app.handle(new Request(`${BASE}/api/v1/devices/${device.id}/credential-history`, { headers: authed(admin) }));
      expect(historyRes.status).toBe(200);
      const history = (await json(historyRes)).data as Array<{ action: string }>;
      expect(history.map((h) => h.action)).toContain("device.snmp_credential.set");
      expect(history.map((h) => h.action)).toContain("device.snmp_credential.delete");
      expect(JSON.stringify(history)).not.toContain("public");
      await prisma.discoveryEvidence.deleteMany({ where: { deviceId: device.id } });
      await prisma.device.delete({ where: { id: device.id } });
    } finally {
      await new Promise<void>((resolve) => agent.close(() => resolve()));
    }
  });

  test("Snapshot retention: prune เก็บล่าสุดและลบของเก่า", async () => {
    await prisma.topologyView.deleteMany({ where: { name: "Retention View" } });
    const view = await prisma.topologyView.create({ data: { name: "Retention View", mode: "hierarchy" } });
    for (let i = 0; i < 4; i++) {
      await prisma.topologySnapshot.create({
        data: {
          viewId: view.id,
          reason: `old-${i}`,
          nodeCount: 0,
          linkCount: 0,
          graphJson: { nodes: [], links: [] },
          createdAt: new Date(Date.now() - (i + 2) * 86_400_000),
        },
      });
    }
    await prisma.topologySnapshot.create({
      data: { viewId: view.id, reason: "new", nodeCount: 0, linkCount: 0, graphJson: { nodes: [], links: [] } },
    });
    const res = await app.handle(
      new Request(`${BASE}/api/v1/topology/snapshots/prune`, {
        method: "POST",
        headers: authed(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ days: 1, keep: 2 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(((await json(res)).data as { deleted: number }).deleted).toBeGreaterThanOrEqual(1);
    expect(await prisma.topologySnapshot.count({ where: { viewId: view.id } })).toBe(2);
    await prisma.topologyView.delete({ where: { id: view.id } });
  });

  test("Alert: list + ack", async () => {
    const fingerprint = `test-alert-${Date.now()}`;
    const ingest = await app.handle(
      new Request(`${BASE}/internal/alerts`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({
          alerts: [
            {
              fingerprint,
              status: "firing",
              labels: { alertname: "TestAlert", severity: "high", instance: "192.0.2.1" },
              annotations: { summary: "ทดสอบระบบแจ้งเตือน" },
            },
          ],
        }),
      }),
    );
    expect(ingest.status).toBe(200);
    expect(((await json(ingest)).created as number)).toBeGreaterThan(0);

    const list = await app.handle(new Request(`${BASE}/api/v1/alerts?state=open&pageSize=200`, { headers: authed(operator) }));
    expect(list.status).toBe(200);
    const body = await json(list);
    const items = body.data as Array<{ id: string; state: string; fingerprint: string }>;
    const target = items.find((i) => i.fingerprint === fingerprint);
    expect(target).toBeDefined();
    const ack = await app.handle(
      new Request(`${BASE}/api/v1/alerts/${target!.id}/ack`, { method: "POST", headers: authed(operator) }),
    );
    expect(ack.status).toBe(200);
    expect(((await json(ack)).data as { state: string }).state).toBe("ack");
  });

  test("Audit chain ตรวจผ่าน และพบการเข้าสู่ระบบ", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/v1/admin/audit/verify`, { method: "POST", headers: authed(admin) }),
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.valid).toBe(true);
    expect(Number(body.checked)).toBeGreaterThan(0);

    const list = await app.handle(new Request(`${BASE}/api/v1/admin/audit?pageSize=100`, { headers: authed(admin) }));
    const rows = ((await json(list)).data as Array<{ action: string }>).map((r) => r.action);
    expect(rows.length).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { action: "auth.login.success" } })).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { action: "incident.close" } })).toBeGreaterThan(0);
  });

  test("Dashboard summary มีตัวเลขและระบุส่วนที่ยังรอเชื่อม", async () => {
    const res = await app.handle(new Request(`${BASE}/api/v1/dashboard/summary`, { headers: authed(operator) }));
    expect(res.status).toBe(200);
    const body = await json(res);
    const devices = body.devices as { total: number; online: number | null; note: string };
    expect(devices.total).toBeGreaterThan(0);
    expect(devices.online).toBeNull();
    expect(devices.note).toContain("P4b");
  });

  test("Network Diagram API: CRUD node-to-node, bulk, validation, RBAC", async () => {
    const name = `Diagram Test ${Date.now()}`;
    await prisma.networkDiagram.deleteMany({ where: { name: { startsWith: "Diagram Test " } } });
    const created = await app.handle(
      new Request(`${BASE}/api/v1/diagrams`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ name, description: "node-to-node test" }),
      }),
    );
    expect(created.status).toBe(200);
    const diagram = ((await json(created)).data as { id: string; version: number });
    expect(diagram.version).toBe(1);

    const addNode = async (label: string, x: number, y: number) => {
      const res = await app.handle(
        new Request(`${BASE}/api/v1/diagrams/${diagram.id}/nodes`, {
          method: "POST",
          headers: authed(netadmin, { "content-type": "application/json" }),
          body: JSON.stringify({ label, kind: label === "Core" ? "router" : "switch", x, y }),
        }),
      );
      expect(res.status).toBe(200);
      return (await json(res)).data as { nodes: Array<{ id: string; label: string }>; version: number };
    };
    const withCore = await addNode("Core", 100, 100);
    const core = withCore.nodes.find((n) => n.label === "Core")!;
    const withDist = await addNode("Distribution", 300, 100);
    const dist = withDist.nodes.find((n) => n.label === "Distribution")!;
    const withAccess = await addNode("Access", 500, 100);
    const access = withAccess.nodes.find((n) => n.label === "Access")!;

    const link1 = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/links`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ sourceNodeId: core.id, targetNodeId: dist.id, kind: "fiber", label: "10G" }),
      }),
    );
    expect(link1.status).toBe(200);
    const link2 = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/links`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ sourceNodeId: dist.id, targetNodeId: access.id }),
      }),
    );
    expect(link2.status).toBe(200);

    const duplicate = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/links`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ sourceNodeId: dist.id, targetNodeId: core.id }),
      }),
    );
    expect(duplicate.status).toBe(409);
    const selfLoop = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/links`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ sourceNodeId: core.id, targetNodeId: core.id }),
      }),
    );
    expect(selfLoop.status).toBe(400);

    const moved = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/nodes/${core.id}`, {
        method: "PATCH",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ y: 160 }),
      }),
    );
    expect(moved.status).toBe(200);
    const movedGraph = (await json(moved)).data as { version: number; nodes: Array<{ id: string; x: number; y: number; label: string; kind: string }>; links: Array<{ id: string; sourceNodeId: string; targetNodeId: string }> };
    expect(movedGraph.nodes.find((n) => n.id === core.id)?.y).toBe(160);

    const bulk = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/graph`, {
        method: "PUT",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          version: movedGraph.version,
          nodes: movedGraph.nodes.map((n) => ({ id: n.id, label: n.label, kind: n.kind, x: n.x, y: n.y })),
          links: movedGraph.links.map((l) => ({ id: l.id, sourceNodeId: l.sourceNodeId, targetNodeId: l.targetNodeId })),
        }),
      }),
    );
    expect(bulk.status).toBe(200);
    const bulkGraph = (await json(bulk)).data as { version: number; summary: { nodeCount: number; linkCount: number } };
    expect(bulkGraph.summary.nodeCount).toBe(3);
    expect(bulkGraph.summary.linkCount).toBe(2);

    const stale = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/graph`, {
        method: "PUT",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({
          version: movedGraph.version,
          nodes: movedGraph.nodes.map((n) => ({ id: n.id, label: n.label, kind: n.kind, x: n.x, y: n.y })),
          links: [],
        }),
      }),
    );
    expect(stale.status).toBe(409);

    const validate = await app.handle(new Request(`${BASE}/api/v1/diagrams/${diagram.id}/validate`, { headers: authed(netadmin) }));
    expect(validate.status).toBe(200);
    expect(((await json(validate)).data as { valid: boolean }).valid).toBe(true);

    const viewerCreate = await app.handle(
      new Request(`${BASE}/api/v1/diagrams`, {
        method: "POST",
        headers: authed(viewer, { "content-type": "application/json" }),
        body: JSON.stringify({ name: `${name} viewer` }),
      }),
    );
    expect(viewerCreate.status).toBe(403);

    const removed = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/nodes/${access.id}`, { method: "DELETE", headers: authed(netadmin) }),
    );
    expect(removed.status).toBe(200);
    const afterDelete = (await json(removed)).data as { summary: { nodeCount: number; linkCount: number } };
    expect(afterDelete.summary.nodeCount).toBe(2);
    expect(afterDelete.summary.linkCount).toBe(1);

    const deleted = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}`, { method: "DELETE", headers: authed(netadmin) }),
    );
    expect(deleted.status).toBe(200);
    const missing = await app.handle(new Request(`${BASE}/api/v1/diagrams/${diagram.id}`, { headers: authed(netadmin) }));
    expect(missing.status).toBe(404);
  });

  test("Network Diagram API: bulk graph ต้องมี id และ OpenAPI docs", async () => {
    const docs = await app.handle(new Request(`${BASE}/docs/json`));
    expect(docs.status).toBe(200);
    const spec = (await json(docs)) as { paths?: Record<string, unknown> };
    expect(Object.keys(spec.paths ?? {})).toContain("/api/v1/diagrams/{id}/graph");

    const malformed = await app.handle(new Request(`${BASE}/api/v1/diagrams/not-a-uuid/graph`, { headers: authed(netadmin) }));
    expect(malformed.status).toBe(404);

    const name = `Diagram Test Bulk ${Date.now()}`;
    const created = await app.handle(
      new Request(`${BASE}/api/v1/diagrams`, {
        method: "POST",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ name }),
      }),
    );
    const diagram = ((await json(created)).data as { id: string; version: number });
    const invalid = await app.handle(
      new Request(`${BASE}/api/v1/diagrams/${diagram.id}/graph`, {
        method: "PUT",
        headers: authed(netadmin, { "content-type": "application/json" }),
        body: JSON.stringify({ version: diagram.version, nodes: [{ label: "No ID", x: 0, y: 0 }], links: [] }),
      }),
    );
    expect(invalid.status).toBe(400);
    await prisma.networkDiagram.delete({ where: { id: diagram.id } });
  });
});
