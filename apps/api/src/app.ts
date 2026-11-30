import { createHash } from "node:crypto";
import { captureConfigToGit, openConfig, sealConfig } from "./configStore.ts";
import { pruneConfigBackups } from "./configMaintenance.ts";
import { processEmailOutbox, queueEmail } from "./mailer.ts";
import { schedulerStatus } from "./scheduler.ts";
import { recordHttp, renderPrometheus } from "./httpMetrics.ts";
import { serializeTraffic, storageStats, trafficCompleteness } from "./accounting.ts";
import { buildMonthlyReport } from "./reports.ts";
import { buildAnnualReport, buildWeeklyReport, currentIsoWeek } from "./reports.ts";
import { syncIntegration } from "./siem.ts";
import { buildDisclosureArtifact } from "./disclosure.ts";
import { ingestAuthFailures } from "./authFailures.ts";
import { syslogStatus } from "./syslog.ts";
import { htmlToPdf, reportHtml } from "./pdf.ts";
import * as XLSX from "xlsx";
import { Elysia, t } from "elysia";
import { swagger } from "@elysiajs/swagger";
import { Prisma, prisma } from "@mcru/db";
import {
  ALERT_STATES,
  DEVICE_TYPES,
  INCIDENT_CHANNELS,
  INCIDENT_STATUSES,
  SEVERITIES,
  type AlertState,
  type DeviceType,
  type IncidentChannel,
  type IncidentStatus,
  type Severity,
} from "@mcru/shared";
import { config } from "./config.ts";
import { ApiError, badRequest, conflict, forbidden, notFound, problem, unprocessable } from "./errors.ts";
import { requirePermission, requireUser, createSession, revokeCurrentSession, sessionCookieStrings, clearSessionCookies, assertCsrf, sha256, getPendingMfaSession } from "./auth.ts";
import { writeAudit, verifyAuditChain } from "./audit.ts";
import { decryptSecret, encryptSecret } from "./crypto.ts";
import { generateTotpSecret, otpauthUri, verifyTotp } from "./totp.ts";
import { hostList, ipToInt, parseCidr, type ParsedCidr } from "./cidr.ts";
import { scanHosts } from "./probe.ts";
import { publish, subscribe, subscriberCount } from "./events.ts";
import { getDeviceHealth, getProviderStatus, providerName, prometheusAvailability, prometheusP95, prometheusUtilization, simulatedApMetrics, simulatedAvailability, simulatedLinkSeries, simulatedMonthlySamples } from "./metrics.ts";
import { resolveTopologyStatus } from "./topologyStatus.ts";
import { collectSnmpDevice } from "./snmpCollector.ts";
import { pruneTopologySnapshots } from "./topologySnapshot.ts";
import {
  DIAGRAM_STATUSES,
  DiagramValidationError,
  getDiagramGraph,
  isUuid,
  replaceDiagramGraph,
  validateLinks,
  validateNodes,
} from "./diagramService.ts";
import { percentile95 } from "@mcru/shared";

/* ------------------------------ helpers ------------------------------ */

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    badRequest(`ค่า ${field} ไม่ถูกต้อง`, [{ field, message: `ต้องเป็นหนึ่งใน: ${allowed.join(", ")}` }]);
  }
  return value as T;
}

function pageParams(query: Record<string, string | undefined>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(query.pageSize ?? 50) || 50));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

function meta(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

function jsonWithCookies(body: unknown, cookies: string[], status = 200): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

function userPayload(user: {
  id: string;
  username: string;
  fullName: string;
  roles: Array<{ role: { code: string; nameTh: string } }>;
  mfaEnabled?: boolean;
}) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    mfaEnabled: user.mfaEnabled ?? false,
    roles: user.roles.map((r) => ({ code: r.role.code, nameTh: r.role.nameTh })),
  };
}

async function loadUserForLogin(username: string) {
  return prisma.user.findUnique({
    where: { username },
    include: {
      roles: {
        include: {
          role: {
            include: { permissions: { include: { permission: true } } },
          },
        },
      },
    },
  });
}

function permissionsOf(user: NonNullable<Awaited<ReturnType<typeof loadUserForLogin>>>): string[] {
  const set = new Set<string>();
  for (const ur of user.roles) for (const rp of ur.role.permissions) set.add(rp.permission.code);
  return [...set].sort();
}

function buddhistYear(d = new Date()): number {
  return d.getFullYear() + 543;
}

const CHECKLIST_LABELS = [
  "สถานะลิงก์อินเทอร์เน็ตทุกเส้นปกติ ไม่มีการแจ้งเตือนค้าง",
  "สถานะ Core Switch และ Distribution Switch ปกติ (CPU หน่วยความจำ อุณหภูมิ พัดลม ไฟเลี้ยง)",
  "ปริมาณการใช้ลิงก์หลักไม่เกินเกณฑ์ ไม่มี Error/Discard ผิดปกติ",
  "Wireless Controller และ Access Point ทำงานครบ ไม่มีเครื่องหลุดการเชื่อมต่อ",
  "ระบบพิสูจน์ตัวตนให้บริการได้ และข้อมูลจราจรของวันก่อนหน้าถูกจัดเก็บครบ",
  "Virtual IP ของ Keepalived อยู่ที่เครื่องหลัก และ Galera Cluster มีครบ 3 โหนด",
  "ไม่มีการแจ้งเตือนระดับสูงค้างใน SIEM/Wazuh",
  "งานสำรองค่าคอนฟิกอัตโนมัติของคืนที่ผ่านมาสำเร็จ",
  "ติดตามรายการแจ้งปัญหาที่ค้างในระบบบริการออนไลน์",
];

function bangkokDateString(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

const DIFF_MAX_LINES = 600;

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

function buildLineDiff(aText: string, bText: string) {
  const a = aText.replace(/\r\n/g, "\n").split("\n");
  const b = bText.replace(/\r\n/g, "\n").split("\n");
  if (a.length > DIFF_MAX_LINES || b.length > DIFF_MAX_LINES) {
    return { truncated: true, unified: "", added: null, removed: null, reason: `ไฟล์ยาวเกิน ${DIFF_MAX_LINES} บรรทัด — แสดงเฉพาะ metadata` };
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i]![j] = a[i - 1] === b[j - 1] ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
    }
  }
  let i = a.length;
  let j = b.length;
  const ops: string[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      ops.push(` ${a[i - 1]}`);
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      ops.push(`+${b[j - 1]}`);
      j--;
    } else {
      ops.push(`-${a[i - 1]}`);
      i--;
    }
  }
  ops.reverse();
  return {
    truncated: false,
    unified: ops.join("\n"),
    added: ops.filter((l) => l.startsWith("+")).length,
    removed: ops.filter((l) => l.startsWith("-")).length,
  };
}

/** เติมผลล่วงหน้าเท่าที่วัดได้จากข้อมูลในระบบ — ที่เหลือเป็น unknown พร้อมเหตุผล */
async function buildChecklistItems() {
  const [severeAlerts, apCount] = await Promise.all([
    prisma.alert.count({
      where: {
        state: { not: "closed" },
        severity: { in: ["critical", "high"] },
        device: { type: { in: ["core_switch", "distribution_switch"] } },
      },
    }),
    prisma.device.count({ where: { type: "access_point" } }),
  ]);

  const items = CHECKLIST_LABELS.map((label, idx) => {
    const no = idx + 1;
    if (no === 2 && severeAlerts > 0) {
      return {
        no,
        label,
        result: "abnormal" as const,
        autoValue: { severeAlerts, reason: `มีแจ้งเตือนระดับวิกฤต/สูงค้าง ${severeAlerts} รายการ` },
      };
    }
    if (no === 4 && apCount === 0) {
      return { no, label, result: "abnormal" as const, autoValue: { apCount, reason: "ไม่พบ AP ในทะเบียน" } };
    }
    const reason =
      no === 2
        ? "ยังไม่เชื่อม SNMP/Collector — ไม่สามารถยืนยันค่าจากอุปกรณ์ได้"
        : no === 4
          ? "ยังไม่เชื่อม Wireless Controller — ไม่ทราบจำนวน AP ที่ออนไลน์"
          : no === 8
            ? "ยังไม่มีระบบสำรองคอนฟิก (Oxidized) ในรุ่นนี้"
            : "ยังไม่มีแหล่งข้อมูลสำหรับตรวจอัตโนมัติ";
    return { no, label, result: "unknown" as const, autoValue: { reason } };
  });
  return items;
}

/* ------------------------------ app ------------------------------ */

type DeviceWithSecrets = Record<string, unknown> & {
  snmpCommunityEnc?: string | null;
  snmpAuthEnc?: string | null;
  snmpPrivEnc?: string | null;
};

/** ห้ามส่ง SNMP secret ออก API — ส่งเฉพาะสถานะว่าตั้งค่าแล้ว */
function sanitizeDevice(device: DeviceWithSecrets) {
  const { snmpCommunityEnc, snmpAuthEnc, snmpPrivEnc, ...rest } = device;
  return {
    ...rest,
    snmpConfigured: Boolean(snmpCommunityEnc || snmpAuthEnc || snmpPrivEnc),
  };
}

async function resolveDiscoveryDevice(id?: string, name?: string, ip?: string) {  if (id) return prisma.device.findUnique({ where: { id } });
  if (name) {
    const byName = await prisma.device.findUnique({ where: { name } });
    if (byName) return byName;
  }
  if (ip) return prisma.device.findUnique({ where: { mgmtIp: ip } });
  return null;
}

async function diagramPayload(diagramId: string, action: string, actor: string) {
  const graph = await getDiagramGraph(diagramId);
  if (graph) publish("diagram.changed", { diagramId, version: graph.version, action, actor });
  return graph;
}

async function createTopologySnapshot(viewId: string, reason: string, createdById: string | null) {
  const view = await prisma.topologyView.findUnique({ where: { id: viewId } });
  if (!view) throw new ApiError(404, "NOT_FOUND", "ไม่พบ Topology view");
  const nodes = await prisma.topologyNode.findMany({ where: { viewId } });
  const deviceIds = nodes.map((n) => n.deviceId).filter((id): id is string => Boolean(id));
  const links = deviceIds.length
    ? await prisma.topologyLink.findMany({ where: { sourceDeviceId: { in: deviceIds }, targetDeviceId: { in: deviceIds } } })
    : [];
  const graphJson = {
    view: { id: view.id, name: view.name, mode: view.mode },
    nodes: nodes.map((n) => ({ id: n.id, deviceId: n.deviceId, kind: n.kind, label: n.label, x: n.x, y: n.y, groupId: n.groupId })),
    links: links.map((l) => ({ id: l.id, sourceDeviceId: l.sourceDeviceId, targetDeviceId: l.targetDeviceId, media: l.media, kind: l.kind, verified: l.verified })),
    takenAt: new Date().toISOString(),
  };
  return prisma.topologySnapshot.create({
    data: {
      viewId,
      reason,
      nodeCount: nodes.length,
      linkCount: links.length,
      graphJson: graphJson as object,
      createdById,
    },
  });
}

export function createApp() {
  const loginAttempts = new Map<string, number[]>();

  const app = new Elysia({ name: "mcru-nms-api" });
  if (process.env.SWAGGER_ENABLED !== "false") {
    app.use(
      swagger({
        path: "/docs",
        documentation: {
          info: {
            title: "MCRU-NMS API",
            version: "0.1.0",
            description: "Network Diagram API (node-to-node) และ API ของระบบ MCRU-NMS",
          },
          tags: [{ name: "Network Diagram", description: "สร้าง/แก้ไข Network Diagram แบบ node-to-node" }],
          components: {
            securitySchemes: {
              cookieAuth: { type: "apiKey", in: "cookie", name: "nms_session" },
            },
          },
          security: [{ cookieAuth: [] }],
        },
      }),
    );
  }

  return app
    .onAfterHandle(({ request, set }) => {
      set.headers["x-content-type-options"] = "nosniff";
      set.headers["x-frame-options"] = "DENY";
      set.headers["referrer-policy"] = "no-referrer";
      set.headers["permissions-policy"] = "geolocation=(), microphone=(), camera=()";
      set.headers["content-security-policy"] = new URL(request.url).pathname.startsWith("/docs")
        ? "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:"
        : "default-src 'none'; frame-ancestors 'none'";
    })
    .onError(({ error, set }) => {
      const anyErr = error as { code?: string; all?: Array<{ path?: string; message?: string }> };
      if (error instanceof ApiError) {
        set.status = error.status;
        set.headers["content-type"] = "application/problem+json; charset=utf-8";
        return problem(error);
      }
      if (anyErr?.code === "NOT_FOUND") {
        set.status = 404;
        set.headers["content-type"] = "application/problem+json; charset=utf-8";
        return {
          type: "https://nms.local/errors/NOT_FOUND",
          title: "ไม่พบเส้นทางที่ร้องขอ",
          status: 404,
          detail: "ไม่พบเส้นทางที่ร้องขอ",
          errors: [],
        };
      }
      if (anyErr?.code === "VALIDATION" && Array.isArray(anyErr.all)) {
        set.status = 400;
        set.headers["content-type"] = "application/problem+json; charset=utf-8";
        return {
          type: "https://nms.local/errors/VALIDATION_FAILED",
          title: "ข้อมูลไม่ถูกต้อง",
          status: 400,
          detail: "กรุณาตรวจสอบข้อมูลที่ส่งมา",
          errors: anyErr.all.map((e) => ({
            field: (e.path ?? "").replace(/^\//, "").replace(/\//g, "."),
            message: e.message ?? "ค่าไม่ถูกต้อง",
          })),
        };
      }
      console.error("[api] unhandled error", error);
      set.status = 500;
      return { type: "https://nms.local/errors/INTERNAL_ERROR", title: "เกิดข้อผิดพลาดภายใน", status: 500, detail: "" };
    })
    .onBeforeHandle(({ request }) => {
      const method = request.method.toUpperCase();
      if (!["POST", "PATCH", "PUT", "DELETE"].includes(method)) return;
      const path = new URL(request.url).pathname;
      if (path.endsWith("/auth/login")) return;
      if (path.startsWith("/internal/")) return;
      assertCsrf(request);
    })
    .onBeforeHandle(({ request }) => {
      const path = new URL(request.url).pathname;
      if (!path.startsWith("/api/v1/diagrams/")) return;
      const parts = path.split("/");
      if (parts[4] && !isUuid(parts[4])) notFound("Network Diagram");
      if ((parts[5] === "nodes" || parts[5] === "links") && parts[6] && !isUuid(parts[6])) {
        notFound("Diagram node/link");
      }
    })
    .onAfterResponse(({ request, set }) => {
      const status = typeof set.status === "number" ? set.status : 200;
      recordHttp(request.method, new URL(request.url).pathname, status);
    })

    /* ---------- health ---------- */
    .get("/internal/health", async () => {
      let db = "down";
      try {
        await prisma.$queryRaw`SELECT 1`;
        db = "up";
      } catch {
        db = "down";
      }
      return {
        status: db === "up" ? "ok" : "degraded",
        db,
        env: config.env,
        dataOrigins: config.dataOrigins,
        version: "0.1.0",
        time: new Date().toISOString(),
        syslog: syslogStatus(),
      };
    })
    .get("/api/v1/health", async () => ({ status: "ok", time: new Date().toISOString() }))
    .get("/internal/metrics", async () => {
      let dbUp = true;
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        dbUp = false;
      }
      const [openAlerts, criticalAlerts] = await Promise.all([
        prisma.alert.count({ where: { state: { in: ["open", "ack", "suppressed"] } } }).catch(() => 0),
        prisma.alert.count({ where: { severity: "critical", state: { in: ["open", "ack"] } } }).catch(() => 0),
      ]).catch(() => [0, 0]);
      const status = schedulerStatus();
      return new Response(renderPrometheus({ dbUp, openAlerts, criticalAlerts, schedulerLastTopologyAt: status.lastTopologyAt }), {
        headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
      });
    })
    .get("/api/v1/events/stream", async ({ request }) => {
      await requireUser(request);
      const encoder = new TextEncoder();
      let unsubscribe = () => {};
      let keepAlive: ReturnType<typeof setInterval> | null = null;
      const stream = new ReadableStream({
        start(controller) {
          const send = (event: unknown) => {
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            } catch {
              // stream ปิดแล้ว
            }
          };
          send({ type: "hello", at: new Date().toISOString(), data: { subscribers: subscriberCount() } });
          unsubscribe = subscribe(send);
          keepAlive = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": ping\n\n"));
            } catch {
              // ignore
            }
          }, 25_000);
        },
        cancel() {
          unsubscribe();
          if (keepAlive) clearInterval(keepAlive);
        },
      });
      return new Response(stream, {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    })
    .get("/api/v1/events/status", async ({ request }) => {
      await requireUser(request);
      return { subscribers: subscriberCount(), provider: providerName() };
    })

    /* ---------- auth ---------- */
    .post(
      "/api/v1/auth/login",
      async ({ body, request }) => {
        const ip = clientIp(request);
        const now = Date.now();
        const attempts = (loginAttempts.get(ip) ?? []).filter((t) => now - t < 60_000);
        if (attempts.length >= 20) {
          throw new ApiError(429, "RATE_LIMITED", "พยายามเข้าสู่ระบบถี่เกินไป กรุณารอ 1 นาที");
        }
        attempts.push(now);
        loginAttempts.set(ip, attempts);

        const user = await loadUserForLogin(body.username);
        const ok = user && user.isActive && (await Bun.password.verify(body.password, user.passwordHash));
        if (!user || !ok) {
          await writeAudit({
            actorName: body.username,
            actorIp: ip,
            action: "auth.login.failed",
            entityType: "user",
            entityId: user?.id ?? null,
            reason: "รหัสผ่านไม่ถูกต้องหรือบัญชีถูกปิด",
          });
          throw new ApiError(401, "UNAUTHENTICATED", "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
        }

        if (user.mfaEnabled) {
          const pending = await createSession(user.id, request, { pendingMfa: true });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: ip,
            action: "auth.mfa.challenge",
            entityType: "user",
            entityId: user.id,
          });
          return jsonWithCookies(
            { mfaRequired: true, user: { username: user.username, fullName: user.fullName } },
            sessionCookieStrings(pending.token, pending.csrf),
          );
        }

        const session = await createSession(user.id, request);
        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: ip,
          action: "auth.login.success",
          entityType: "user",
          entityId: user.id,
        });
        return jsonWithCookies(
          { user: { ...userPayload(user), permissions: permissionsOf(user) }, csrfToken: session.csrf },
          sessionCookieStrings(session.token, session.csrf),
        );
      },
      { body: t.Object({ username: t.String({ minLength: 1 }), password: t.String({ minLength: 1 }) }) },
    )
    .post(
      "/api/v1/auth/mfa/verify",
      async ({ body, request }) => {
        const pending = await getPendingMfaSession(request);
        if (!pending) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบเซสชันที่รอยืนยัน MFA หรือหมดอายุแล้ว");
        const secret = pending.user.mfaSecret ? decryptSecret(pending.user.mfaSecret) : null;
        if (!secret || !verifyTotp(secret, body.code)) {
          await writeAudit({
            actorId: pending.user.id,
            actorName: pending.user.username,
            actorIp: clientIp(request),
            action: "auth.mfa.failed",
            entityType: "user",
            entityId: pending.user.id,
          });
          throw new ApiError(401, "UNAUTHENTICATED", "รหัส MFA ไม่ถูกต้อง");
        }
        await prisma.session.update({ where: { id: pending.sessionId }, data: { pendingMfa: false } });
        await prisma.user.update({ where: { id: pending.user.id }, data: { lastLoginAt: new Date() } });
        await writeAudit({
          actorId: pending.user.id,
          actorName: pending.user.username,
          actorIp: clientIp(request),
          action: "auth.mfa.success",
          entityType: "user",
          entityId: pending.user.id,
        });
        const roles = pending.user.roles.map((ur) => ({ code: ur.role.code, nameTh: ur.role.nameTh }));
        const permissions = [
          ...new Set(pending.user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.code))),
        ].sort();
        return { user: { id: pending.user.id, username: pending.user.username, fullName: pending.user.fullName, mfaEnabled: true, roles, permissions } };
      },
      { body: t.Object({ code: t.String({ minLength: 6, maxLength: 8 }) }) },
    )
    .post("/api/v1/auth/logout", async ({ request }) => {
      await revokeCurrentSession(request);
      return jsonWithCookies({ ok: true }, clearSessionCookies());
    })
    .get("/api/v1/auth/me", async ({ request }) => {
      const user = await requireUser(request);
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        include: { roles: { include: { role: true } } },
      });
      if (!dbUser) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบบัญชีผู้ใช้");
      return { user: { ...userPayload(dbUser), permissions: [...user.permissions].sort() } };
    })
    .post("/api/v1/auth/mfa/enroll", async ({ request }) => {
      const user = await requireUser(request);
      const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
      if (!dbUser) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบบัญชีผู้ใช้");
      if (dbUser.mfaEnabled) conflict("บัญชีนี้เปิด MFA อยู่แล้ว");
      const secret = generateTotpSecret();
      await prisma.user.update({ where: { id: user.id }, data: { mfaSecret: encryptSecret(secret) } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "auth.mfa.enroll",
        entityType: "user",
        entityId: user.id,
      });
      return { secret, otpauthUri: otpauthUri(secret, dbUser.username), issuer: "MCRU-NMS" };
    })
    .post(
      "/api/v1/auth/mfa/confirm",
      async ({ request, body }) => {
        const user = await requireUser(request);
        const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
        if (!dbUser?.mfaSecret) badRequest("ยังไม่ได้เริ่มลงทะเบียน MFA");
        if (dbUser.mfaEnabled) conflict("บัญชีนี้เปิด MFA อยู่แล้ว");
        const secret = decryptSecret(dbUser.mfaSecret);
        if (!verifyTotp(secret, body.code)) throw new ApiError(401, "UNAUTHENTICATED", "รหัส MFA ไม่ถูกต้อง");
        await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "auth.mfa.enabled",
          entityType: "user",
          entityId: user.id,
        });
        return { ok: true };
      },
      { body: t.Object({ code: t.String({ minLength: 6, maxLength: 8 }) }) },
    )

    /* ---------- devices ---------- */
    .get(
      "/api/v1/devices",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.read");
        const { page, pageSize, skip, take } = pageParams(query);
        const where: Prisma.DeviceWhereInput = {};
        if (query.status) where.status = oneOf(query.status, ["discovered", "manual", "verified", "retired"] as const, "status");
        if (query.type) where.type = oneOf(query.type, DEVICE_TYPES, "type");
        if (query.origin) where.origin = oneOf(query.origin, ["real", "simulated", "test"] as const, "origin");
        if (query.q) {
          where.OR = [
            { name: { contains: query.q, mode: "insensitive" } },
            { mgmtIp: { contains: query.q } },
            { vendor: { contains: query.q, mode: "insensitive" } },
          ];
        }
        const [total, data] = await Promise.all([
          prisma.device.count({ where }),
          prisma.device.findMany({
            where,
            orderBy: { name: "asc" },
            skip,
            take,
            include: { _count: { select: { interfaces: true, children: true } } },
          }),
        ]);
        return { data: data.map(sanitizeDevice), meta: meta(total, page, pageSize) };
      },
      { query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()), status: t.Optional(t.String()), type: t.Optional(t.String()), origin: t.Optional(t.String()), q: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/devices",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const type = oneOf(body.type, DEVICE_TYPES, "type") as DeviceType;
        const layer = oneOf(body.layer, ["core", "distribution", "access", "server", "appliance"] as const, "layer");
        const origin = oneOf(body.origin ?? "real", ["real", "simulated", "test"] as const, "origin");
        if (!body.name.trim() || !body.mgmtIp.trim()) badRequest("ต้องระบุชื่อและหมายเลข IP");
        try {
          const device = await prisma.device.create({
            data: {
              name: body.name.trim(),
              type,
              layer,
              mgmtIp: body.mgmtIp.trim(),
              vendor: body.vendor ?? null,
              model: body.model ?? null,
              serial: body.serial ?? null,
              locationText: body.locationText ?? null,
              groupText: body.groupText ?? null,
              origin,
              status: origin === "real" ? "manual" : "discovered",
              parentId: body.parentId ?? null,
            },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "device.create",
            entityType: "device",
            entityId: device.id,
            after: device,
          });
          return { data: sanitizeDevice(device) };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("ชื่ออุปกรณ์หรือหมายเลข IP นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          name: t.String({ minLength: 1 }),
          type: t.String(),
          layer: t.String(),
          mgmtIp: t.String({ minLength: 1 }),
          vendor: t.Optional(t.String()),
          model: t.Optional(t.String()),
          serial: t.Optional(t.String()),
          locationText: t.Optional(t.String()),
          groupText: t.Optional(t.String()),
          origin: t.Optional(t.String()),
          parentId: t.Optional(t.String()),
        }),
      },
    )
    .get("/api/v1/devices/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const device = await prisma.device.findUnique({
        where: { id: params.id },
        include: {
          interfaces: { orderBy: { ifIndex: "asc" } },
          parent: { select: { id: true, name: true } },
          children: { select: { id: true, name: true, status: true, type: true } },
        },
      });
      if (!device) notFound("อุปกรณ์");
      return {
        data: sanitizeDevice({
          ...device,
          interfaces: device.interfaces.map((i) => ({
            ...i,
            ifSpeedBps: i.ifSpeedBps === null ? null : i.ifSpeedBps.toString(),
          })),
        }),
      };
    })
    .patch(
      "/api/v1/devices/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const current = await prisma.device.findUnique({ where: { id: params.id } });
        if (!current) notFound("อุปกรณ์");
        if (current.version !== body.version) conflict("ข้อมูลถูกแก้ไขโดยผู้ใช้อื่น กรุณาโหลดใหม่");
        const device = await prisma.device.update({
          where: { id: current.id },
          data: {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.locationText !== undefined ? { locationText: body.locationText } : {}),
            ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
            ...(body.firmwareVersion !== undefined ? { firmwareVersion: body.firmwareVersion } : {}),
            version: { increment: 1 },
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "device.update",
          entityType: "device",
          entityId: device.id,
          before: current,
          after: device,
        });
        return { data: sanitizeDevice(device) };
      },
      {
        body: t.Object({
          version: t.Number(),
          name: t.Optional(t.String()),
          locationText: t.Optional(t.String()),
          parentId: t.Optional(t.String()),
          firmwareVersion: t.Optional(t.String()),
        }),
      },
    )
    .post("/api/v1/devices/:id/verify", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const current = await prisma.device.findUnique({ where: { id: params.id } });
      if (!current) notFound("อุปกรณ์");
      const device = await prisma.device.update({
        where: { id: current.id },
        data: { status: "verified", verifiedAt: new Date(), version: { increment: 1 } },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "device.verify",
        entityType: "device",
        entityId: device.id,
        before: { status: current.status, verifiedAt: current.verifiedAt },
        after: { status: device.status, verifiedAt: device.verifiedAt },
      });
      return { data: sanitizeDevice(device) };
    })

    /* ---------- incidents ---------- */
    .get(
      "/api/v1/incidents",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.read");
        const { page, pageSize, skip, take } = pageParams(query);
        const where: Prisma.IncidentWhereInput = {};
        if (query.status) where.status = oneOf(query.status, INCIDENT_STATUSES, "status") as IncidentStatus;
        if (query.severity) where.severity = oneOf(query.severity, SEVERITIES, "severity") as Severity;
        if (query.deviceId) where.deviceId = query.deviceId;
        const [total, data] = await Promise.all([
          prisma.incident.count({ where }),
          prisma.incident.findMany({
            where,
            orderBy: { startedAt: "desc" },
            skip,
            take,
            include: { device: { select: { id: true, name: true, mgmtIp: true } } },
          }),
        ]);
        return { data, meta: meta(total, page, pageSize) };
      },
      { query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()), status: t.Optional(t.String()), severity: t.Optional(t.String()), deviceId: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.write");
        const severity = oneOf(body.severity, SEVERITIES, "severity") as Severity;
        const channel = oneOf(body.channel ?? "nms", INCIDENT_CHANNELS, "channel") as IncidentChannel;
        if (!body.symptom?.trim()) badRequest("ต้องระบุอาการที่พบ", [{ field: "symptom", message: "ห้ามว่าง" }]);
        const prefix = `INC-${buddhistYear()}-`;
        const last = await prisma.incident.findFirst({ where: { no: { startsWith: prefix } }, orderBy: { no: "desc" }, select: { no: true } });
        const seq = last ? Number(last.no.slice(prefix.length)) + 1 : 1;
        const no = `${prefix}${String(seq).padStart(4, "0")}`;
        const incident = await prisma.incident.create({
          data: {
            no,
            severity,
            channel,
            detectedByNms: body.detectedByNms ?? channel === "nms",
            deviceId: body.deviceId ?? null,
            reporter: body.reporter ?? null,
            department: body.department ?? null,
            locationText: body.locationText ?? null,
            symptom: body.symptom.trim(),
            impactScope: body.impactScope ?? null,
            operatorId: user.id,
            steps: {
              create: Array.from({ length: 7 }, (_, i) => ({ stepNo: i + 1 })),
            },
          },
          include: { steps: { orderBy: { stepNo: "asc" } } },
        });
        await prisma.incidentStep.update({
          where: { incidentId_stepNo: { incidentId: incident.id, stepNo: 1 } },
          data: { startedAt: new Date(), actorId: user.id },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.create",
          entityType: "incident",
          entityId: incident.id,
          after: { no, severity, status: incident.status },
        });
        publish("incident.created", { id: incident.id, no, severity, status: incident.status });
        return { data: incident };
      },
      {
        body: t.Object({
          severity: t.String(),
          symptom: t.String({ minLength: 1 }),
          channel: t.Optional(t.String()),
          detectedByNms: t.Optional(t.Boolean()),
          deviceId: t.Optional(t.String()),
          reporter: t.Optional(t.String()),
          department: t.Optional(t.String()),
          locationText: t.Optional(t.String()),
          impactScope: t.Optional(t.String()),
        }),
      },
    )
    .get("/api/v1/incidents/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "incident.read");
      const incident = await prisma.incident.findUnique({
        where: { id: params.id },
        include: {
          steps: { orderBy: { stepNo: "asc" } },
          device: { select: { id: true, name: true, mgmtIp: true } },
          alerts: { include: { alert: true } },
          rca: true,
        },
      });
      if (!incident) notFound("เหตุขัดข้อง");
      const targets: Record<number, number | null> = { 1: 5, 2: 10, 3: 30, 4: null, 5: 15, 6: 10, 7: null };
      const sla = incident.steps.map((s) => {
        const target = targets[s.stepNo] ?? null;
        const actual =
          s.startedAt && s.endedAt ? Math.round((s.endedAt.getTime() - s.startedAt.getTime()) / 60_000) : null;
        return {
          stepNo: s.stepNo,
          targetMinutes: target,
          actualMinutes: actual,
          overdue: target !== null && actual !== null && actual > target,
          running: s.startedAt !== null && s.endedAt === null,
        };
      });
      const assessStep = incident.steps.find((s) => s.stepNo === 2);
      const responseMinutes = assessStep?.endedAt
        ? Math.round((assessStep.endedAt.getTime() - incident.startedAt.getTime()) / 60_000)
        : null;
      return { data: { ...incident, sla, responseMinutes } };
    })
    .post(
      "/api/v1/incidents/:id/assess",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.write");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (current.status !== "new") conflict("ประเมินผลกระทบได้เฉพาะเหตุที่อยู่ในสถานะใหม่");
        const severity = oneOf(body.severity, SEVERITIES, "severity") as Severity;
        const now = new Date();
        const [incident] = await prisma.$transaction([
          prisma.incident.update({
            where: { id: current.id },
            data: {
              severity,
              impactScope: body.impactScope ?? current.impactScope,
              status: "assessed",
              version: { increment: 1 },
            },
          }),
          prisma.incidentStep.updateMany({
            where: { incidentId: current.id, stepNo: 1, endedAt: null },
            data: { endedAt: now, actorId: user.id },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 2 } },
            data: { startedAt: now, endedAt: now, actorId: user.id, note: "ประเมินผลกระทบและจัดระดับ" },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 3 } },
            data: { startedAt: now, actorId: user.id },
          }),
        ]);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.assess",
          entityType: "incident",
          entityId: incident.id,
          before: { status: current.status, severity: current.severity },
          after: { status: incident.status, severity: incident.severity, impactScope: incident.impactScope },
        });
        return { data: incident };
      },
      { body: t.Object({ severity: t.String(), impactScope: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents/:id/investigation/complete",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.write");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (!["assessed", "investigating"].includes(current.status)) {
          conflict("จบขั้นตรวจหาได้เฉพาะเหตุที่ประเมินแล้วหรือกำลังตรวจหา");
        }
        const now = new Date();
        const [incident] = await prisma.$transaction([
          prisma.incident.update({
            where: { id: current.id },
            data: { status: "resolving", version: { increment: 1 } },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 3 } },
            data: { endedAt: now, actorId: user.id, note: body.note ?? "ตรวจพบจุดขัดข้อง" },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 4 } },
            data: { startedAt: now, actorId: user.id },
          }),
        ]);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.investigation.complete",
          entityType: "incident",
          entityId: incident.id,
          after: { status: incident.status, note: body.note ?? null },
        });
        return { data: incident };
      },
      { body: t.Object({ note: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents/:id/resolution/complete",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.write");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (current.status !== "resolving") conflict("จบขั้นแก้ไขได้เฉพาะเหตุที่กำลังแก้ไข");
        if (!body.cause?.trim() || !body.resolution?.trim()) {
          unprocessable("ต้องระบุสาเหตุและวิธีการแก้ไขก่อนจบขั้นแก้ไข");
        }
        const now = new Date();
        const [incident] = await prisma.$transaction([
          prisma.incident.update({
            where: { id: current.id },
            data: {
              cause: body.cause.trim(),
              resolution: body.resolution.trim(),
              status: "verifying",
              version: { increment: 1 },
            },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 4 } },
            data: { endedAt: now, actorId: user.id, note: body.note ?? "แก้ไขปัญหาแล้ว" },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 5 } },
            data: { startedAt: now, actorId: user.id },
          }),
        ]);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.resolution.complete",
          entityType: "incident",
          entityId: incident.id,
          after: { status: incident.status, cause: incident.cause },
        });
        return { data: incident };
      },
      { body: t.Object({ cause: t.String({ minLength: 1 }), resolution: t.String({ minLength: 1 }), note: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents/:id/verification/complete",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.write");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (current.status !== "verifying") conflict("จบขั้นทดสอบได้เฉพาะเหตุที่กำลังทดสอบ");
        const now = new Date();
        const [incident] = await prisma.$transaction([
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 5 } },
            data: { endedAt: now, actorId: user.id, note: body.note ?? "ทดสอบและยืนยันผลแล้ว" },
          }),
          prisma.incidentStep.update({
            where: { incidentId_stepNo: { incidentId: current.id, stepNo: 6 } },
            data: { startedAt: now, actorId: user.id },
          }),
          prisma.incident.update({
            where: { id: current.id },
            data: { version: { increment: 1 } },
          }),
        ]);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.verification.complete",
          entityType: "incident",
          entityId: incident.id,
          after: { note: body.note ?? null },
        });
        return { data: incident };
      },
      { body: t.Object({ note: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents/:id/rca",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "rca.write");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (current.status !== "closed") conflict("บันทึก RCA ได้หลังปิดเหตุแล้วเท่านั้น");
        const method = oneOf(body.method ?? "5whys", ["5whys", "osi"] as const, "method");
        const dueAt = new Date((current.closedAt ?? new Date()).getTime() + 7 * 24 * 3600_000);
        const rca = await prisma.rcaReport.upsert({
          where: { incidentId: current.id },
          update: { rootCause: body.rootCause, method, actions: body.actions ?? undefined },
          create: {
            incidentId: current.id,
            rootCause: body.rootCause,
            method,
            actions: body.actions ?? undefined,
            dueAt,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.rca",
          entityType: "incident",
          entityId: current.id,
          after: { method, dueAt: dueAt.toISOString() },
        });
        return { data: rca };
      },
      { body: t.Object({ rootCause: t.String({ minLength: 1 }), method: t.Optional(t.String()), actions: t.Optional(t.Array(t.String())) }) },
    )
    .get(
      "/api/v1/kpi/mttr",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "kpi.read");
        const month = query.month ?? new Date().toISOString().slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) badRequest("รูปแบบเดือนต้องเป็น YYYY-MM");
        const start = new Date(`${month}-01T00:00:00.000Z`);
        const end = new Date(start);
        end.setUTCMonth(end.getUTCMonth() + 1);
        const closed = await prisma.incident.findMany({
          where: { status: "closed", closedAt: { gte: start, lt: end } },
          select: { severity: true, downtimeMinutes: true, startedAt: true, resolvedAt: true, closedAt: true },
        });
        const withDowntime = closed.filter((i) => i.downtimeMinutes !== null);
        const total = withDowntime.reduce((sum, i) => sum + (i.downtimeMinutes ?? 0), 0);
        const bySeverity: Record<string, { count: number; totalMinutes: number }> = {};
        for (const i of withDowntime) {
          const entry = (bySeverity[i.severity] ??= { count: 0, totalMinutes: 0 });
          entry.count += 1;
          entry.totalMinutes += i.downtimeMinutes ?? 0;
        }
        return {
          month,
          count: withDowntime.length,
          totalDowntimeMinutes: total,
          mttrMinutes: withDowntime.length > 0 ? total / withDowntime.length : null,
          bySeverity,
        };
      },
      { query: t.Object({ month: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/incidents/:id/close",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "incident.close");
        const current = await prisma.incident.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุขัดข้อง");
        if (current.status === "closed" || current.status === "cancelled") {
          throw new ApiError(409, "CONFLICT", "เหตุขัดข้องนี้ปิดหรือยกเลิกแล้ว");
        }
        if (!body.cause?.trim() || !body.resolution?.trim()) {
          unprocessable("ปิดงานไม่ได้: ต้องระบุสาเหตุและวิธีการแก้ไข (ภาคผนวก ก)");
        }
        if (!Number.isInteger(body.downtimeMinutes) || body.downtimeMinutes < 0) {
          unprocessable("ปิดงานไม่ได้: ระยะเวลาหยุดให้บริการต้องเป็นจำนวนนาที ≥ 0");
        }
        const resolvedAt = body.resolvedAt ? new Date(body.resolvedAt) : new Date();
        const closedAt = new Date();
        const [incident] = await prisma.$transaction([
          prisma.incident.update({
            where: { id: current.id },
            data: {
              status: "closed",
              cause: body.cause.trim(),
              resolution: body.resolution.trim(),
              resolvedAt,
              closedAt,
              downtimeMinutes: body.downtimeMinutes,
              version: { increment: 1 },
            },
          }),
          prisma.incidentStep.updateMany({
            where: { incidentId: current.id, stepNo: 6, endedAt: null },
            data: { endedAt: closedAt, actorId: user.id, note: "บันทึกและปิดงาน" },
          }),
          prisma.incidentStep.updateMany({
            where: { incidentId: current.id, stepNo: 7, startedAt: null },
            data: { startedAt: closedAt, actorId: user.id },
          }),
        ]);
        const incidentWithSteps = await prisma.incident.findUnique({
          where: { id: incident.id },
          include: { steps: { orderBy: { stepNo: "asc" } } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "incident.close",
          entityType: "incident",
          entityId: incident.id,
          before: { status: current.status },
          after: { status: incident.status, cause: incident.cause, downtimeMinutes: incident.downtimeMinutes },
        });
        publish("incident.updated", { id: incident.id, no: incident.no, status: incident.status });
        return { data: incidentWithSteps ?? incident };
      },
      {
        body: t.Object({
          cause: t.String({ minLength: 1 }),
          resolution: t.String({ minLength: 1 }),
          downtimeMinutes: t.Number(),
          resolvedAt: t.Optional(t.String()),
        }),
      },
    )

    /* ---------- alerts ---------- */
    .get(
      "/api/v1/alerts",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "alert.read");
        const { page, pageSize, skip, take } = pageParams(query);
        const where: Prisma.AlertWhereInput = {};
        if (query.state) where.state = oneOf(query.state, ALERT_STATES, "state") as AlertState;
        if (query.severity) where.severity = oneOf(query.severity, SEVERITIES, "severity") as Severity;
        const [total, data] = await Promise.all([
          prisma.alert.count({ where }),
          prisma.alert.findMany({
            where,
            orderBy: { startedAt: "desc" },
            skip,
            take,
            include: {
              device: { select: { id: true, name: true, mgmtIp: true } },
              rule: { select: { id: true, name: true } },
            },
          }),
        ]);
        return { data, meta: meta(total, page, pageSize) };
      },
      { query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()), state: t.Optional(t.String()), severity: t.Optional(t.String()) }) },
    )
    .post("/api/v1/alerts/:id/ack", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "alert.ack");
      const current = await prisma.alert.findUnique({ where: { id: params.id } });
      if (!current) notFound("การแจ้งเตือน");
      if (current.state === "closed") throw new ApiError(409, "CONFLICT", "การแจ้งเตือนนี้ปิดแล้ว");
      const alert = await prisma.alert.update({
        where: { id: current.id },
        data: { state: "ack", ackedAt: new Date(), ackedById: user.id },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "alert.ack",
        entityType: "alert",
        entityId: alert.id,
        before: { state: current.state },
        after: { state: alert.state },
      });
      publish("alert.ack", { id: alert.id, severity: alert.severity });
      return { data: alert };
    })

    /* ---------- alert rules ---------- */
    .get(
      "/api/v1/rules",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "alert_rule.read");
        const { page, pageSize, skip, take } = pageParams(query);
        const [total, data] = await Promise.all([
          prisma.alertRule.count(),
          prisma.alertRule.findMany({ orderBy: { createdAt: "desc" }, skip, take }),
        ]);
        return { data, meta: meta(total, page, pageSize) };
      },
      { query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/rules",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "alert_rule.propose");
        const severity = oneOf(body.severity, SEVERITIES, "severity") as Severity;
        if (!body.name.trim() || !body.metric.trim()) badRequest("ต้องระบุชื่อเกณฑ์และตัวชี้วัด");
        if (body.threshold < 0 || (body.durationSec ?? 0) < 0) badRequest("ค่าเกณฑ์/ระยะเวลาต้องไม่ติดลบ");
        try {
          const rule = await prisma.alertRule.create({
            data: {
              name: body.name.trim(),
              metric: body.metric.trim(),
              operator: body.operator ?? ">",
              threshold: body.threshold,
              durationSec: body.durationSec ?? 0,
              severity,
              status: "pending_approval",
              proposedById: user.id,
            },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "alert_rule.propose",
            entityType: "alert_rule",
            entityId: rule.id,
            after: { name: rule.name, severity, threshold: rule.threshold, durationSec: rule.durationSec },
          });
          return { data: rule };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("ชื่อเกณฑ์นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          name: t.String({ minLength: 1 }),
          metric: t.String({ minLength: 1 }),
          threshold: t.Number(),
          operator: t.Optional(t.String()),
          durationSec: t.Optional(t.Number()),
          severity: t.String(),
        }),
      },
    )
    .post("/api/v1/rules/:id/approve", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "alert_rule.approve");
      const current = await prisma.alertRule.findUnique({ where: { id: params.id } });
      if (!current) notFound("เกณฑ์แจ้งเตือน");
      if (current.status !== "pending_approval") conflict("เกณฑ์นี้ไม่ได้อยู่ในสถานะรออนุมัติ");
      if (current.proposedById === user.id) forbidden("ผู้เสนอเกณฑ์อนุมัติเองไม่ได้ (Separation of Duties)");
      const rule = await prisma.alertRule.update({
        where: { id: current.id },
        data: { status: "approved", approvedById: user.id, approvedAt: new Date() },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "alert_rule.approve",
        entityType: "alert_rule",
        entityId: rule.id,
        before: { status: current.status },
        after: { status: rule.status, approvedById: user.id },
      });
      return { data: rule };
    })
    .post(
      "/api/v1/rules/:id/reject",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "alert_rule.approve");
        const current = await prisma.alertRule.findUnique({ where: { id: params.id } });
        if (!current) notFound("เกณฑ์แจ้งเตือน");
        if (current.status !== "pending_approval") conflict("เกณฑ์นี้ไม่ได้อยู่ในสถานะรออนุมัติ");
        const rule = await prisma.alertRule.update({
          where: { id: current.id },
          data: { status: "rejected", approvedById: user.id, approvedAt: new Date() },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "alert_rule.reject",
          entityType: "alert_rule",
          entityId: rule.id,
          before: { status: current.status },
          after: { status: rule.status },
          reason: body.reason ?? null,
        });
        return { data: rule };
      },
      { body: t.Object({ reason: t.Optional(t.String()) }) },
    )

    /* ---------- discovery (allow-list) ---------- */
    .get("/api/v1/discovery/scopes", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const scopes = await prisma.discoveryScope.findMany({
        orderBy: { createdAt: "desc" },
        include: { candidates: { orderBy: { lastSeen: "desc" }, take: 200 } },
      });
      return { data: scopes };
    })
    .post(
      "/api/v1/discovery/scopes",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const parsed = parseCidr(body.cidr);
        if (!parsed.ok) badRequest(parsed.error, [{ field: "cidr", message: parsed.error }]);
        if (!body.purpose.trim()) badRequest("ต้องระบุวัตถุประสงค์ของการสแกน");
        try {
          const scope = await prisma.discoveryScope.create({
            data: {
              cidr: body.cidr.trim(),
              purpose: body.purpose.trim(),
              createdById: user.id,
              status: "pending",
            },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "discovery.scope.create",
            entityType: "discovery_scope",
            entityId: scope.id,
            after: { cidr: scope.cidr, purpose: scope.purpose, status: scope.status },
          });
          return { data: scope };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("ช่วง IP นี้มีอยู่ในทะเบียนแล้ว");
          throw e;
        }
      },
      { body: t.Object({ cidr: t.String({ minLength: 1 }), purpose: t.String({ minLength: 1 }) }) },
    )
    .post("/api/v1/discovery/scopes/:id/approve", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const scope = await prisma.discoveryScope.findUnique({ where: { id: params.id } });
      if (!scope) notFound("ช่วง IP");
      if (scope.status !== "pending") conflict("ช่วง IP นี้ไม่ได้อยู่ในสถานะรออนุมัติ");
      if (scope.createdById === user.id) forbidden("ผู้ขอสแกนอนุมัติเองไม่ได้ (Separation of Duties)");
      const approved = await prisma.discoveryScope.update({
        where: { id: scope.id },
        data: { status: "approved", approvedById: user.id, approvedAt: new Date() },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "discovery.scope.approve",
        entityType: "discovery_scope",
        entityId: scope.id,
        before: { status: scope.status },
        after: { status: approved.status },
      });
      return { data: approved };
    })
    .post(
      "/api/v1/discovery/scopes/:id/scan",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const scope = await prisma.discoveryScope.findUnique({ where: { id: params.id } });
        if (!scope) notFound("ช่วง IP");
        if (scope.status !== "approved") forbidden("ต้องได้รับอนุมัติช่วง IP ก่อนสแกน");
        const parsed = parseCidr(scope.cidr);
        if (!parsed.ok) unprocessable(`ช่วง IP ในทะเบียนไม่ถูกต้อง: ${parsed.error}`);
        const hosts = hostList(parsed.cidr);
        if (hosts.length > 256) unprocessable("สแกนได้ไม่เกิน 256 hosts ต่อครั้ง");
        const ports = body?.ports && body.ports.length > 0 ? body.ports : [22, 80, 443];
        if (ports.length > 10 || ports.some((p) => !Number.isInteger(p) || p < 1 || p > 65535)) {
          badRequest("ports ต้องเป็นจำนวนเต็ม 1–65535 และไม่เกิน 10 ค่า");
        }
        const hits = await scanHosts(hosts, ports, { concurrency: 24, timeoutMs: 250 });
        const now = new Date();
        let created = 0;
        for (const hit of hits) {
          const existing = await prisma.discoveryCandidate.findUnique({
            where: { scopeId_ip: { scopeId: scope.id, ip: hit.ip } },
          });
          if (existing) {
            await prisma.discoveryCandidate.update({
              where: { id: existing.id },
              data: { openPorts: hit.openPorts, lastSeen: now },
            });
          } else {
            await prisma.discoveryCandidate.create({
              data: {
                scopeId: scope.id,
                ip: hit.ip,
                openPorts: hit.openPorts,
                deviceGuess: hit.openPorts.includes(443) || hit.openPorts.includes(80) ? "server/appliance" : "appliance",
              },
            });
            created++;
          }
        }
        await prisma.discoveryScope.update({ where: { id: scope.id }, data: { lastScanAt: now } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "discovery.scan",
          entityType: "discovery_scope",
          entityId: scope.id,
          after: { hosts: hosts.length, ports, hits: hits.length, created },
        });
        const candidates = await prisma.discoveryCandidate.findMany({
          where: { scopeId: scope.id },
          orderBy: { lastSeen: "desc" },
        });
        publish("discovery.scanned", { scopeId: scope.id, hits: hits.length, created });
        return { scanned: hosts.length, hits: hits.length, created, candidates };
      },
      { body: t.Optional(t.Object({ ports: t.Optional(t.Array(t.Number())) })) },
    )
    .post("/api/v1/discovery/candidates/:id/import", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const candidate = await prisma.discoveryCandidate.findUnique({ where: { id: params.id }, include: { scope: true } });
      if (!candidate) notFound("ผู้สมัครอุปกรณ์");
      if (candidate.importedDeviceId) conflict("ผู้สมัครรายการนี้นำเข้าแล้ว");
      const name = `disc-${candidate.ip.replaceAll(".", "-")}`;
      try {
        const device = await prisma.device.create({
          data: {
            name,
            type: "appliance",
            layer: "access",
            mgmtIp: candidate.ip,
            origin: config.dataOrigins === "production" ? "real" : "test",
            status: "discovered",
            locationText: `ค้นพบจาก ${candidate.scope.cidr}`,
          },
        });
        await prisma.discoveryCandidate.update({ where: { id: candidate.id }, data: { importedDeviceId: device.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "discovery.candidate.import",
          entityType: "device",
          entityId: device.id,
          after: { name, mgmtIp: device.mgmtIp, scope: candidate.scope.cidr },
        });
        return { data: sanitizeDevice(device) };
      } catch (e) {
        if (isUniqueViolation(e)) conflict("มีอุปกรณ์ที่ใช้ IP หรือชื่อนี้อยู่แล้ว");
        throw e;
      }
    })

    /* ---------- Network Diagram API (node-to-node) ---------- */
    .get(
      "/api/v1/diagrams",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.read");
        const { page, pageSize, skip, take } = pageParams(query);
        if (query.status && !DIAGRAM_STATUSES.includes(query.status as never)) badRequest("status ไม่ถูกต้อง");
        const where: Prisma.NetworkDiagramWhereInput = {};
        if (query.status) where.status = query.status as never;
        if (query.q) where.name = { contains: query.q, mode: "insensitive" };
        const [total, data] = await Promise.all([
          prisma.networkDiagram.count({ where }),
          prisma.networkDiagram.findMany({
            where,
            skip,
            take,
            orderBy: { updatedAt: "desc" },
            include: { _count: { select: { nodes: true, links: true } } },
          }),
        ]);
        return {
          data: data.map((d) => ({
            id: d.id,
            name: d.name,
            description: d.description,
            status: d.status,
            version: d.version,
            nodeCount: d._count.nodes,
            linkCount: d._count.links,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          })),
          meta: meta(total, page, pageSize),
        };
      },
      {
        query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()), q: t.Optional(t.String()), status: t.Optional(t.String()) }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .post(
      "/api/v1/diagrams",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        if (body.status && !DIAGRAM_STATUSES.includes(body.status as never)) badRequest("status ไม่ถูกต้อง");
        const diagram = await prisma.networkDiagram.create({
          data: {
            name: body.name.trim(),
            description: body.description?.trim() || null,
            status: (body.status ?? "draft") as never,
            createdById: user.id,
            updatedById: user.id,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.create",
          entityType: "network_diagram",
          entityId: diagram.id,
          after: { name: diagram.name },
        });
        return { data: await diagramPayload(diagram.id, "create", user.username) };
      },
      {
        body: t.Object({ name: t.String({ minLength: 1, maxLength: 200 }), description: t.Optional(t.String()), status: t.Optional(t.String()) }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .get(
      "/api/v1/diagrams/:id",
      async ({ request, params }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.read");
        const graph = await getDiagramGraph(params.id);
        if (!graph) notFound("Network Diagram");
        return { data: graph };
      },
      { detail: { tags: ["Network Diagram"] } },
    )
    .patch(
      "/api/v1/diagrams/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const current = await prisma.networkDiagram.findUnique({ where: { id: params.id } });
        if (!current) notFound("Network Diagram");
        if (current.version !== body.version) conflict("ข้อมูลถูกแก้ไขโดยผู้ใช้อื่น กรุณาโหลดใหม่");
        if (body.status && !DIAGRAM_STATUSES.includes(body.status as never)) badRequest("status ไม่ถูกต้อง");
        await prisma.networkDiagram.update({
          where: { id: current.id },
          data: {
            ...(body.name !== undefined ? { name: body.name.trim() } : {}),
            ...(body.description !== undefined ? { description: body.description?.trim() || null } : {}),
            ...(body.status ? { status: body.status as never } : {}),
            version: { increment: 1 },
            updatedById: user.id,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.update",
          entityType: "network_diagram",
          entityId: current.id,
          before: { name: current.name, status: current.status, version: current.version },
          after: { name: body.name ?? current.name, status: body.status ?? current.status },
        });
        return { data: await diagramPayload(current.id, "update", user.username) };
      },
      {
        body: t.Object({
          version: t.Number(),
          name: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
          description: t.Optional(t.String()),
          status: t.Optional(t.String()),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .delete(
      "/api/v1/diagrams/:id",
      async ({ request, params }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const current = await prisma.networkDiagram.findUnique({ where: { id: params.id } });
        if (!current) notFound("Network Diagram");
        await prisma.networkDiagram.delete({ where: { id: current.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.delete",
          entityType: "network_diagram",
          entityId: current.id,
          before: { name: current.name },
        });
        publish("diagram.changed", { diagramId: current.id, version: 0, action: "delete", actor: user.username });
        return { ok: true };
      },
      { detail: { tags: ["Network Diagram"] } },
    )
    .post(
      "/api/v1/diagrams/:id/nodes",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const diagram = await prisma.networkDiagram.findUnique({ where: { id: params.id } });
        if (!diagram) notFound("Network Diagram");
        try {
          validateNodes([body as never]);
        } catch (e) {
          if (e instanceof DiagramValidationError) badRequest(e.message);
          throw e;
        }
        const duplicateLabel = await prisma.diagramNode.count({ where: { diagramId: diagram.id, label: body.label.trim() } });
        if (duplicateLabel > 0) badRequest("label ซ้ำใน diagram");
        await prisma.diagramNode.create({
          data: {
            diagramId: diagram.id,
            label: body.label.trim(),
            kind: body.kind ?? "other",
            x: body.x,
            y: body.y,
            width: body.width ?? 160,
            height: body.height ?? 64,
            metadata: body.metadata as object | undefined,
          },
        });
        await prisma.networkDiagram.update({ where: { id: diagram.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.node.create",
          entityType: "network_diagram",
          entityId: diagram.id,
          after: { label: body.label },
        });
        return { data: await diagramPayload(diagram.id, "node.create", user.username) };
      },
      {
        body: t.Object({
          label: t.String({ minLength: 1, maxLength: 200 }),
          kind: t.Optional(t.String()),
          x: t.Number(),
          y: t.Number(),
          width: t.Optional(t.Number()),
          height: t.Optional(t.Number()),
          metadata: t.Optional(t.Any()),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .patch(
      "/api/v1/diagrams/:id/nodes/:nodeId",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const node = await prisma.diagramNode.findFirst({ where: { id: params.nodeId, diagramId: params.id } });
        if (!node) notFound("Diagram node");
        const merged = {
          label: body.label ?? node.label,
          kind: body.kind ?? node.kind,
          x: body.x ?? node.x,
          y: body.y ?? node.y,
          width: body.width ?? node.width,
          height: body.height ?? node.height,
        };
        try {
          validateNodes([merged as never]);
        } catch (e) {
          if (e instanceof DiagramValidationError) badRequest(e.message);
          throw e;
        }
        if (body.label !== undefined) {
          const duplicate = await prisma.diagramNode.count({
            where: { diagramId: params.id, label: body.label.trim(), id: { not: node.id } },
          });
          if (duplicate > 0) badRequest("label ซ้ำใน diagram");
        }
        await prisma.diagramNode.update({
          where: { id: node.id },
          data: {
            ...(body.label !== undefined ? { label: body.label.trim() } : {}),
            ...(body.kind !== undefined ? { kind: body.kind } : {}),
            ...(body.x !== undefined ? { x: body.x } : {}),
            ...(body.y !== undefined ? { y: body.y } : {}),
            ...(body.width !== undefined ? { width: body.width } : {}),
            ...(body.height !== undefined ? { height: body.height } : {}),
            ...(body.metadata !== undefined ? { metadata: body.metadata as object } : {}),
          },
        });
        await prisma.networkDiagram.update({ where: { id: params.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.node.update",
          entityType: "network_diagram",
          entityId: params.id,
          after: { nodeId: node.id },
        });
        return { data: await diagramPayload(params.id, "node.update", user.username) };
      },
      {
        body: t.Object({
          label: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
          kind: t.Optional(t.String()),
          x: t.Optional(t.Number()),
          y: t.Optional(t.Number()),
          width: t.Optional(t.Number()),
          height: t.Optional(t.Number()),
          metadata: t.Optional(t.Any()),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .delete(
      "/api/v1/diagrams/:id/nodes/:nodeId",
      async ({ request, params }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const node = await prisma.diagramNode.findFirst({ where: { id: params.nodeId, diagramId: params.id } });
        if (!node) notFound("Diagram node");
        await prisma.diagramNode.delete({ where: { id: node.id } });
        await prisma.networkDiagram.update({ where: { id: params.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.node.delete",
          entityType: "network_diagram",
          entityId: params.id,
          before: { nodeId: node.id, label: node.label },
        });
        return { data: await diagramPayload(params.id, "node.delete", user.username) };
      },
      { detail: { tags: ["Network Diagram"] } },
    )
    .post(
      "/api/v1/diagrams/:id/links",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const diagram = await prisma.networkDiagram.findUnique({ where: { id: params.id }, include: { nodes: { select: { id: true } } } });
        if (!diagram) notFound("Network Diagram");
        try {
          validateLinks([body as never], diagram.nodes);
        } catch (e) {
          if (e instanceof DiagramValidationError) badRequest(e.message);
          throw e;
        }
        const reverse = await prisma.diagramLink.findFirst({
          where: {
            diagramId: diagram.id,
            OR: [
              { sourceNodeId: body.sourceNodeId, targetNodeId: body.targetNodeId },
              { sourceNodeId: body.targetNodeId, targetNodeId: body.sourceNodeId },
            ],
          },
        });
        if (reverse) conflict("มี link ระหว่างคู่นี้อยู่แล้ว");
        await prisma.diagramLink.create({
          data: {
            diagramId: diagram.id,
            sourceNodeId: body.sourceNodeId,
            targetNodeId: body.targetNodeId,
            label: body.label ?? null,
            kind: (body.kind ?? "ethernet") as never,
            direction: (body.direction ?? "one_way") as never,
            style: body.style as object | undefined,
            metadata: body.metadata as object | undefined,
          },
        });
        await prisma.networkDiagram.update({ where: { id: diagram.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.link.create",
          entityType: "network_diagram",
          entityId: diagram.id,
          after: { sourceNodeId: body.sourceNodeId, targetNodeId: body.targetNodeId },
        });
        return { data: await diagramPayload(diagram.id, "link.create", user.username) };
      },
      {
        body: t.Object({
          sourceNodeId: t.String(),
          targetNodeId: t.String(),
          label: t.Optional(t.String()),
          kind: t.Optional(t.String()),
          direction: t.Optional(t.String()),
          style: t.Optional(t.Any()),
          metadata: t.Optional(t.Any()),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .patch(
      "/api/v1/diagrams/:id/links/:linkId",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const link = await prisma.diagramLink.findFirst({ where: { id: params.linkId, diagramId: params.id } });
        if (!link) notFound("Diagram link");
        const diagram = await prisma.networkDiagram.findUnique({ where: { id: params.id }, include: { nodes: { select: { id: true } } } });
        if (!diagram) notFound("Network Diagram");
        const merged = {
          sourceNodeId: body.sourceNodeId ?? link.sourceNodeId,
          targetNodeId: body.targetNodeId ?? link.targetNodeId,
          kind: body.kind ?? link.kind,
          direction: body.direction ?? link.direction,
        };
        try {
          validateLinks([merged as never], diagram.nodes);
        } catch (e) {
          if (e instanceof DiagramValidationError) badRequest(e.message);
          throw e;
        }
        const duplicate = await prisma.diagramLink.findFirst({
          where: {
            diagramId: params.id,
            id: { not: link.id },
            OR: [
              { sourceNodeId: merged.sourceNodeId, targetNodeId: merged.targetNodeId },
              { sourceNodeId: merged.targetNodeId, targetNodeId: merged.sourceNodeId },
            ],
          },
        });
        if (duplicate) conflict("มี link ระหว่างคู่นี้อยู่แล้ว");
        await prisma.diagramLink.update({
          where: { id: link.id },
          data: {
            ...(body.sourceNodeId !== undefined ? { sourceNodeId: body.sourceNodeId } : {}),
            ...(body.targetNodeId !== undefined ? { targetNodeId: body.targetNodeId } : {}),
            ...(body.label !== undefined ? { label: body.label || null } : {}),
            ...(body.kind !== undefined ? { kind: body.kind as never } : {}),
            ...(body.direction !== undefined ? { direction: body.direction as never } : {}),
            ...(body.style !== undefined ? { style: body.style as object } : {}),
            ...(body.metadata !== undefined ? { metadata: body.metadata as object } : {}),
          },
        });
        await prisma.networkDiagram.update({ where: { id: params.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.link.update",
          entityType: "network_diagram",
          entityId: params.id,
          after: { linkId: link.id },
        });
        return { data: await diagramPayload(params.id, "link.update", user.username) };
      },
      {
        body: t.Object({
          sourceNodeId: t.Optional(t.String()),
          targetNodeId: t.Optional(t.String()),
          label: t.Optional(t.String()),
          kind: t.Optional(t.String()),
          direction: t.Optional(t.String()),
          style: t.Optional(t.Any()),
          metadata: t.Optional(t.Any()),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .delete(
      "/api/v1/diagrams/:id/links/:linkId",
      async ({ request, params }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const link = await prisma.diagramLink.findFirst({ where: { id: params.linkId, diagramId: params.id } });
        if (!link) notFound("Diagram link");
        await prisma.diagramLink.delete({ where: { id: link.id } });
        await prisma.networkDiagram.update({ where: { id: params.id }, data: { version: { increment: 1 }, updatedById: user.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "diagram.link.delete",
          entityType: "network_diagram",
          entityId: params.id,
          before: { linkId: link.id },
        });
        return { data: await diagramPayload(params.id, "link.delete", user.username) };
      },
      { detail: { tags: ["Network Diagram"] } },
    )
    .put(
      "/api/v1/diagrams/:id/graph",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        try {
          const graph = await replaceDiagramGraph(params.id, body as never, user.id);
          if (!graph) notFound("Network Diagram");
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "diagram.graph.replace",
            entityType: "network_diagram",
            entityId: params.id,
            after: { nodes: body.nodes.length, links: body.links.length },
          });
          publish("diagram.changed", { diagramId: params.id, version: graph.version, action: "graph.replace", actor: user.username });
          return { data: graph };
        } catch (e) {
          if (e instanceof DiagramValidationError) {
            if (e.field === "version") conflict(e.message);
            badRequest(e.message);
          }
          throw e;
        }
      },
      {
        body: t.Object({
          version: t.Number(),
          nodes: t.Array(
            t.Object({
              id: t.Optional(t.String()),
              label: t.String(),
              kind: t.Optional(t.String()),
              x: t.Number(),
              y: t.Number(),
              width: t.Optional(t.Number()),
              height: t.Optional(t.Number()),
              parentId: t.Optional(t.String()),
              metadata: t.Optional(t.Any()),
            }),
          ),
          links: t.Array(
            t.Object({
              id: t.Optional(t.String()),
              sourceNodeId: t.String(),
              targetNodeId: t.String(),
              label: t.Optional(t.String()),
              kind: t.Optional(t.String()),
              direction: t.Optional(t.String()),
              style: t.Optional(t.Any()),
              metadata: t.Optional(t.Any()),
            }),
          ),
        }),
        detail: { tags: ["Network Diagram"] },
      },
    )
    .get(
      "/api/v1/diagrams/:id/validate",
      async ({ request, params }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.read");
        const graph = await getDiagramGraph(params.id);
        if (!graph) notFound("Network Diagram");
        const errors: string[] = [];
        try {
          validateNodes(graph.nodes as never);
          validateLinks(graph.links as never, graph.nodes);
        } catch (e) {
          if (e instanceof DiagramValidationError) errors.push(`${e.field}: ${e.message}`);
          else errors.push("validation error");
        }
        return {
          data: {
            valid: errors.length === 0,
            errors,
            summary: graph.summary,
          },
        };
      },
      { detail: { tags: ["Network Diagram"] } },
    )

    /* ---------- discovery evidence (Phase 2B) ---------- */
    .post(
      "/internal/discovery/evidence",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        const sources = ["icmp", "snmp", "lldp", "cdp", "arp", "mac", "routing"];
        if (!sources.includes(body.source)) badRequest("source ไม่ถูกต้อง");
        let deviceId: string | null = body.deviceId ?? null;
        if (deviceId) {
          const device = await prisma.device.findUnique({ where: { id: deviceId } });
          if (!device) notFound("อุปกรณ์");
        } else if (body.ip) {
          const device = await prisma.device.findFirst({ where: { mgmtIp: body.ip } });
          deviceId = device?.id ?? null;
        }
        const payload = (body.payload ?? {}) as Record<string, unknown>;
        const evidence = await prisma.discoveryEvidence.create({
          data: {
            source: body.source as "icmp" | "snmp" | "lldp" | "cdp" | "arp" | "mac" | "routing",
            deviceId,
            ip: body.ip ?? null,
            payload: payload as object,
            confidence: body.confidence ?? null,
          },
        });

        let proposed = 0;
        if (body.source === "lldp" || body.source === "cdp") {
          const local = await resolveDiscoveryDevice(payload.localDeviceId as string | undefined, payload.localDeviceName as string | undefined, payload.localIp as string | undefined);
          const neighbors = Array.isArray(payload.neighbors) ? (payload.neighbors as Array<Record<string, unknown>>) : [];
          if (local) {
            for (const n of neighbors) {
              const remote = await resolveDiscoveryDevice(n.deviceId as string | undefined, n.name as string | undefined, n.ip as string | undefined);
              if (!remote || remote.id === local.id) continue;
              const exists = await prisma.topologyLink.findFirst({
                where: {
                  OR: [
                    { sourceDeviceId: local.id, targetDeviceId: remote.id },
                    { sourceDeviceId: remote.id, targetDeviceId: local.id },
                  ],
                },
              });
              if (exists) continue;
              const localIfName = n.localInterface as string | undefined;
              const remoteIfName = n.remoteInterface as string | undefined;
              const localIf = localIfName
                ? await prisma.interface.findFirst({ where: { deviceId: local.id, ifName: localIfName } })
                : null;
              const remoteIf = remoteIfName
                ? await prisma.interface.findFirst({ where: { deviceId: remote.id, ifName: remoteIfName } })
                : null;
              await prisma.topologyLink.create({
                data: {
                  sourceDeviceId: local.id,
                  sourceInterfaceId: localIf?.id ?? null,
                  targetDeviceId: remote.id,
                  targetInterfaceId: remoteIf?.id ?? null,
                  media: body.source === "lldp" ? "ethernet" : "ethernet",
                  layer: "l2",
                  kind: "trunk",
                  status: "unknown",
                  origin: "discovered",
                  confidence: body.confidence ?? 0.85,
                  verified: false,
                  metadata: { source: body.source, evidenceId: evidence.id, neighbor: remote.name },
                },
              });
              proposed++;
            }
          }
        }
        await writeAudit({
          actorId: null,
          actorName: "Discovery Collector",
          actorIp: clientIp(request),
          action: "discovery.evidence.ingest",
          entityType: "discovery_evidence",
          entityId: evidence.id,
          after: { source: body.source, proposed },
        });
        if (proposed > 0) publish("topology.link.discovered", { evidenceId: evidence.id, proposed });
        return { data: { evidence, proposed } };
      },
      {
        body: t.Object({
          source: t.String(),
          deviceId: t.Optional(t.String()),
          ip: t.Optional(t.String()),
          payload: t.Optional(t.Any()),
          confidence: t.Optional(t.Number()),
        }),
      },
    )
    .get(
      "/api/v1/discovery/evidence",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.read");
        const data = await prisma.discoveryEvidence.findMany({
          where: query.source ? { source: query.source as never } : {},
          orderBy: { collectedAt: "desc" },
          take: Math.min(200, Math.max(1, Number(query.limit ?? 50))),
          include: { device: { select: { name: true } } },
        });
        return { data };
      },
      { query: t.Object({ source: t.Optional(t.String()), limit: t.Optional(t.String()) }) },
    )
    .get("/api/v1/discovery/proposed", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const data = await prisma.topologyLink.findMany({
        where: { origin: "discovered", verified: false },
        orderBy: { createdAt: "desc" },
        include: {
          sourceDevice: { select: { name: true } },
          targetDevice: { select: { name: true } },
          sourceInterface: { select: { ifName: true } },
          targetInterface: { select: { ifName: true } },
        },
      });
      return { data };
    })
    .post("/api/v1/discovery/proposed/:id/verify", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.write");
      const link = await prisma.topologyLink.findUnique({ where: { id: params.id } });
      if (!link) notFound("Proposed link");
      if (link.origin !== "discovered") badRequest("ลิงก์นี้ไม่ใช่ discovered link");
      const updated = await prisma.topologyLink.update({
        where: { id: link.id },
        data: { verified: true, verifiedById: user.id, verifiedAt: new Date(), lastSeen: new Date() },
      });
      const views = await prisma.topologyView.findMany({ include: { nodes: { select: { deviceId: true } } } });
      const relatedViews = views.filter(
        (v) =>
          v.nodes.some((n) => n.deviceId === link.sourceDeviceId) &&
          v.nodes.some((n) => n.deviceId === link.targetDeviceId),
      );
      for (const view of relatedViews) {
        await createTopologySnapshot(view.id, "link.verify", user.id);
      }
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "topology.link.verify",
        entityType: "topology_link",
        entityId: link.id,
        before: { verified: false },
        after: { verified: true },
      });
      publish("topology.link.verified", { linkId: link.id });
      return { data: updated };
    })
    .post("/api/v1/discovery/proposed/:id/reject", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.write");
      const link = await prisma.topologyLink.findUnique({ where: { id: params.id } });
      if (!link) notFound("Proposed link");
      if (link.origin !== "discovered") badRequest("ลิงก์นี้ไม่ใช่ discovered link");
      await prisma.topologyLink.delete({ where: { id: link.id } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "topology.link.reject",
        entityType: "topology_link",
        entityId: link.id,
      });
      publish("topology.link.rejected", { linkId: link.id });
      return { ok: true };
    })

    /* ---------- topology (Phase 2A) ---------- */
    .get("/api/v1/topology/views", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const data = await prisma.topologyView.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
      return { data };
    })
    .get("/api/v1/topology/views/:id/graph", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const view = await prisma.topologyView.findUnique({ where: { id: params.id }, include: { groups: true } });
      if (!view) notFound("Topology view");
      const nodes = await prisma.topologyNode.findMany({
        where: { viewId: view.id },
      });
      const deviceIds = nodes.map((n) => n.deviceId).filter((id): id is string => Boolean(id));
      const devices = await prisma.device.findMany({ where: { id: { in: deviceIds } }, include: { interfaces: true } });
      const deviceById = new Map(devices.map((d) => [d.id, d]));
      const health = await getDeviceHealth(devices.map((d) => ({ id: d.id, name: d.name, mgmtIp: d.mgmtIp })));
      const [links, alerts] = await Promise.all([
        prisma.topologyLink.findMany({
          where: { sourceDeviceId: { in: deviceIds }, targetDeviceId: { in: deviceIds } },
        }),
        prisma.alert.groupBy({
          by: ["deviceId", "severity"],
          where: { deviceId: { in: deviceIds }, state: { in: ["open", "ack"] } },
          _count: { _all: true },
        }),
      ]);
      const interfaceIds = links.flatMap((l) => [l.sourceInterfaceId, l.targetInterfaceId]).filter((id): id is string => Boolean(id));
      const interfaces = await prisma.interface.findMany({ where: { id: { in: interfaceIds } }, select: { id: true, ifName: true } });
      const interfaceName = new Map(interfaces.map((i) => [i.id, i.ifName]));
      const alertMap = new Map<string, { critical: number; high: number; total: number }>();
      for (const a of alerts) {
        if (!a.deviceId) continue;
        const entry = alertMap.get(a.deviceId) ?? { critical: 0, high: 0, total: 0 };
        entry.total += a._count._all;
        if (a.severity === "critical") entry.critical += a._count._all;
        if (a.severity === "high") entry.high += a._count._all;
        alertMap.set(a.deviceId, entry);
      }
      const deviceToNode = new Map<string, string>();
      const graphNodes = nodes.map((n) => {
        if (n.deviceId) deviceToNode.set(n.deviceId, n.id);
        const device = n.deviceId ? deviceById.get(n.deviceId) : undefined;
        const alert = n.deviceId ? alertMap.get(n.deviceId) : undefined;
        const deviceInterfaces = device?.interfaces ?? [];
        const downIfs = deviceInterfaces.filter((i) => i.operStatus === "down").length;
        const nodeHealth = n.deviceId ? health?.get(n.deviceId) : undefined;
        const status = resolveTopologyStatus({
          criticalAlerts: alert?.critical ?? 0,
          highAlerts: alert?.high ?? 0,
          downInterfaces: downIfs,
          interfaceCount: deviceInterfaces.length,
          healthOnline: nodeHealth?.online ?? null,
          healthWarning: nodeHealth?.warning ?? null,
        });
        const lastSeen = device?.updatedAt?.toISOString() ?? null;
        return {
          id: n.id,
          deviceId: n.deviceId,
          kind: n.kind,
          label: n.label ?? device?.name ?? "Unknown",
          type: device?.type ?? "unknown",
          layer: device?.layer ?? null,
          mgmtIp: device?.mgmtIp ?? null,
          location: device?.locationText ?? null,
          vendor: device?.vendor ?? null,
          model: device?.model ?? null,
          x: n.x,
          y: n.y,
          groupId: n.groupId,
          status,
          dataOrigin: device?.origin ?? "demo",
          alertCount: alert?.total ?? 0,
          interfaceCount: deviceInterfaces.length,
          interfacesUp: deviceInterfaces.filter((i) => i.operStatus === "up").length,
          interfacesDown: downIfs,
          cpuPct: null,
          memPct: null,
          lastSeen,
          impacted: false,
          impactRoot: null as string | null,
        };
      });
      const graphLinks = links
        .filter((l) => deviceToNode.has(l.sourceDeviceId) && deviceToNode.has(l.targetDeviceId))
        .map((l) => ({
          id: l.id,
          sourceNodeId: deviceToNode.get(l.sourceDeviceId)!,
          targetNodeId: deviceToNode.get(l.targetDeviceId)!,
          sourceDeviceId: l.sourceDeviceId,
          targetDeviceId: l.targetDeviceId,
          sourceInterface: l.sourceInterfaceId ? interfaceName.get(l.sourceInterfaceId) ?? null : null,
          targetInterface: l.targetInterfaceId ? interfaceName.get(l.targetInterfaceId) ?? null : null,
          media: l.media,
          layer: l.layer,
          kind: l.kind,
          status: l.status,
          origin: l.origin,
          confidence: l.confidence,
          verified: l.verified,
          utilizationPct: null,
          lossPct: null,
          latencyMs: null,
          lastUpdated: l.lastSeen.toISOString(),
          impacted: false,
          impactRoot: null as string | null,
        }));
      const deviceNodes = graphNodes.filter((n) => n.kind === "device");
      const outgoing = new Map<string, Array<{ nodeId: string; linkId: string }>>();
      for (const l of graphLinks) {
        const list = outgoing.get(l.sourceNodeId) ?? [];
        list.push({ nodeId: l.targetNodeId, linkId: l.id });
        outgoing.set(l.sourceNodeId, list);
      }
      for (const root of graphNodes.filter((n) => n.status === "critical")) {
        const visited = new Set<string>([root.id]);
        const queue = [root.id];
        while (queue.length > 0) {
          const current = queue.shift()!;
          for (const next of outgoing.get(current) ?? []) {
            const link = graphLinks.find((l) => l.id === next.linkId);
            if (link) {
              link.impacted = true;
              link.impactRoot = root.label;
            }
            if (visited.has(next.nodeId)) continue;
            visited.add(next.nodeId);
            const target = graphNodes.find((n) => n.id === next.nodeId);
            if (target && target.status !== "critical") {
              target.impacted = true;
              target.impactRoot = root.label;
            }
            queue.push(next.nodeId);
          }
        }
      }
      const summary = {
        devices: deviceNodes.length,
        online: deviceNodes.filter((n) => n.status === "online").length,
        warning: deviceNodes.filter((n) => n.status === "warning").length,
        offline: deviceNodes.filter((n) => n.status === "critical").length,
        degraded: deviceNodes.filter((n) => n.status === "degraded").length,
        unknown: deviceNodes.filter((n) => n.status === "unknown").length,
        impacted: deviceNodes.filter((n) => n.impacted).length,
        impactedLinks: graphLinks.filter((l) => l.impacted).length,
        links: graphLinks.length,
        activeLinks: graphLinks.filter((l) => l.status === "up").length,
        failedLinks: graphLinks.filter((l) => l.status === "down").length,
        criticalAlerts: alerts.filter((a) => a.severity === "critical").reduce((sum, a) => sum + a._count._all, 0),
      };
      return { data: { view, nodes: graphNodes, links: graphLinks, groups: view.groups, summary, monitoring: providerName() } };
    })
    .get(
      "/api/v1/topology/views/:id/impact",
      async ({ request, params, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.read");
        if (!query.deviceId) badRequest("ต้องระบุ deviceId");
        const view = await prisma.topologyView.findUnique({ where: { id: params.id } });
        if (!view) notFound("Topology view");
        const nodes = await prisma.topologyNode.findMany({ where: { viewId: view.id } });
        const deviceIds = nodes.map((n) => n.deviceId).filter((id): id is string => Boolean(id));
        const links = await prisma.topologyLink.findMany({
          where: { sourceDeviceId: { in: deviceIds }, targetDeviceId: { in: deviceIds } },
          select: { sourceDeviceId: true, targetDeviceId: true },
        });
        const downstream = new Map<string, string[]>();
        for (const l of links) {
          const list = downstream.get(l.sourceDeviceId) ?? [];
          list.push(l.targetDeviceId);
          downstream.set(l.sourceDeviceId, list);
        }
        const visited = new Set<string>([query.deviceId]);
        const queue: Array<{ deviceId: string; depth: number; path: string[] }> = [{ deviceId: query.deviceId, depth: 0, path: [query.deviceId] }];
        const affected: Array<{ deviceId: string; depth: number; path: string[] }> = [];
        while (queue.length > 0 && affected.length < 500) {
          const current = queue.shift()!;
          for (const next of downstream.get(current.deviceId) ?? []) {
            if (visited.has(next)) continue;
            visited.add(next);
            const path = [...current.path, next];
            affected.push({ deviceId: next, depth: current.depth + 1, path });
            queue.push({ deviceId: next, depth: current.depth + 1, path });
          }
        }
        const nodeByDevice = new Map(nodes.filter((n) => n.deviceId).map((n) => [n.deviceId!, n]));
        return {
          data: {
            rootDeviceId: query.deviceId,
            affected: affected.map((a) => ({
              ...a,
              nodeId: nodeByDevice.get(a.deviceId)?.id ?? null,
              label: nodeByDevice.get(a.deviceId)?.label ?? null,
              path: a.path.map((id) => nodeByDevice.get(id)?.label ?? id),
            })),
            count: affected.length,
          },
        };
      },
      { query: t.Object({ deviceId: t.Optional(t.String()) }) },
    )
    .patch(
      "/api/v1/topology/views/:id/layout",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const view = await prisma.topologyView.findUnique({ where: { id: params.id } });
        if (!view) notFound("Topology view");
        const ids = body.nodes.map((n) => n.id);
        const existing = await prisma.topologyNode.findMany({ where: { viewId: view.id, id: { in: ids } } });
        if (existing.length !== ids.length) badRequest("มี node ที่ไม่ใช่ของ view นี้");
        for (const node of body.nodes) {
          await prisma.topologyNode.update({ where: { id: node.id }, data: { x: node.x, y: node.y } });
        }
        const updated = await prisma.topologyView.update({ where: { id: view.id }, data: { version: { increment: 1 } } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "topology.layout.update",
          entityType: "topology_view",
          entityId: view.id,
          after: { nodes: body.nodes.length, version: updated.version },
        });
        return { data: { version: updated.version, updated: body.nodes.length } };
      },
      { body: t.Object({ nodes: t.Array(t.Object({ id: t.String(), x: t.Number(), y: t.Number() }), { maxItems: 500 }) }) },
    )

    /* ---------- topology (legacy cards) ---------- */
    .get("/api/v1/topology", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const devices = await prisma.device.findMany({
        where: { status: { not: "retired" } },
        orderBy: [{ layer: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          type: true,
          layer: true,
          status: true,
          origin: true,
          parentId: true,
          mgmtIp: true,
          locationText: true,
          _count: { select: { interfaces: true, children: true } },
        },
      });
      const openAlerts = await prisma.alert.groupBy({
        by: ["deviceId"],
        where: { state: { not: "closed" } },
        _count: { _all: true },
      });
      const alertMap = new Map(openAlerts.map((a) => [a.deviceId, a._count._all]));
      const nodes = devices.map((d) => ({
        ...d,
        alertCount: alertMap.get(d.id) ?? 0,
        interfaceCount: d._count.interfaces,
        childCount: d._count.children,
      }));
      const byId = new Map(nodes.map((n) => [n.id, { ...n, children: [] as any[] }]));
      const roots: any[] = [];
      for (const node of byId.values()) {
        if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children.push(node);
        else roots.push(node);
      }
      return { data: { tree: roots, count: nodes.length } };
    })

    /* ---------- daily checklist ---------- */
    .get("/api/v1/checklist/today", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "checklist.read");
      const date = bangkokDateString();
      const runDate = new Date(`${date}T00:00:00.000Z`);
      let run = await prisma.checklistRun.findUnique({ where: { runDate }, include: { items: { orderBy: { no: "asc" } } } });
      if (!run) {
        const items = await buildChecklistItems();
        run = await prisma.checklistRun.create({
          data: { runDate, items: { create: items } },
          include: { items: { orderBy: { no: "asc" } } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "checklist.open",
          entityType: "checklist_run",
          entityId: run.id,
          after: { date },
        });
      }
      return { data: run, date };
    })
    .post(
      "/api/v1/checklist/:runId/items/:no/confirm",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "checklist.write");
        const run = await prisma.checklistRun.findUnique({ where: { id: params.runId } });
        if (!run) notFound("รอบตรวจประจำวัน");
        if (run.signedAt) conflict("รอบนี้ลงนามแล้ว ไม่สามารถแก้ไขได้");
        const no = Number(params.no);
        if (!Number.isInteger(no) || no < 1 || no > 9) badRequest("ลำดับข้อต้องอยู่ระหว่าง 1–9");
        const result = oneOf(body.result, ["normal", "abnormal", "unknown"] as const, "result");
        const item = await prisma.checklistItem.update({
          where: { runId_no: { runId: run.id, no } },
          data: { result, note: body.note ?? null, confirmedById: user.id, confirmedAt: new Date() },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "checklist.item.confirm",
          entityType: "checklist_run",
          entityId: run.id,
          after: { no, result, note: body.note ?? null },
        });
        return { data: item };
      },
      { body: t.Object({ result: t.String(), note: t.Optional(t.String()) }) },
    )
    .post("/api/v1/checklist/:runId/sign", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "checklist.write");
      const run = await prisma.checklistRun.findUnique({
        where: { id: params.runId },
        include: { items: { orderBy: { no: "asc" } } },
      });
      if (!run) notFound("รอบตรวจประจำวัน");
      if (run.signedAt) conflict("รอบนี้ลงนามแล้ว");
      const missing = run.items.filter((i) => !i.confirmedAt || i.result === "unknown");
      if (missing.length > 0) {
        unprocessable(`ยังยืนยันไม่ครบ: ข้อ ${missing.map((i) => i.no).join(", ")} (ต้องระบุปกติ/ผิดปกติ ไม่ใช่ไม่ทราบ)`);
      }
      const signed = await prisma.checklistRun.update({
        where: { id: run.id },
        data: { signedAt: new Date(), inspectorId: user.id, status: "signed" },
        include: { items: { orderBy: { no: "asc" } } },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "checklist.sign",
        entityType: "checklist_run",
        entityId: run.id,
        after: { date: run.runDate.toISOString().slice(0, 10), abnormal: run.items.filter((i) => i.result === "abnormal").length },
      });
      publish("checklist.signed", { runId: run.id, date: run.runDate.toISOString().slice(0, 10) });
      return { data: signed };
    })
    .get(
      "/api/v1/checklist/history",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "checklist.read");
        const take = Math.min(50, Math.max(1, Number(query.limit ?? 10) || 10));
        const data = await prisma.checklistRun.findMany({
          orderBy: { runDate: "desc" },
          take,
          include: { items: { orderBy: { no: "asc" } } },
        });
        return { data };
      },
      { query: t.Object({ limit: t.Optional(t.String()) }) },
    )

    /* ---------- collector / performance ---------- */
    .get("/api/v1/dashboard/live", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "dashboard.read");
      const devices = await prisma.device.findMany({ select: { id: true, name: true, mgmtIp: true, type: true, origin: true } });
      const health = await getDeviceHealth(devices);
      const status = await getProviderStatus();
      const provider = providerName();
      const online = health ? [...health.values()].filter((h) => h.online).length : null;
      const warning = health ? [...health.values()].filter((h) => h.warning).length : null;
      const offline = health ? health.size - (online ?? 0) : null;

      let traffic: unknown = null;
      if (provider === "simulated" || provider === "prometheus") {
        const iface = await prisma.interface.findFirst({
          where: { device: { layer: "core" } },
          include: { device: { select: { name: true, mgmtIp: true } } },
          orderBy: { ifIndex: "asc" },
        });
        if (iface) {
          const speedMbps = iface.ifHighSpeedMbps ?? 1000;
          if (provider === "simulated") {
            const series = simulatedLinkSeries(`${iface.device.name}:${iface.ifName}`);
            const last = series[series.length - 1]?.v ?? 0;
            traffic = {
              label: `${iface.device.name} · ${iface.ifName}`,
              speedMbps,
              currentUtilPct: Number(last.toFixed(1)),
              currentBps: Math.round((last / 100) * speedMbps * 1_000_000),
              series: series.map((p) => ({ t: p.t, v: Number(p.v.toFixed(1)) })),
            };
          } else if (config.prometheusUrl) {
            const series = await prometheusUtilization(config.prometheusUrl, iface.device.mgmtIp, iface.ifName, speedMbps);
            const last = series && series.length > 0 ? series[series.length - 1]!.v : null;
            traffic = series
              ? {
                  label: `${iface.device.name} · ${iface.ifName}`,
                  speedMbps,
                  currentUtilPct: last === null ? null : Number(last.toFixed(1)),
                  currentBps: last === null ? null : Math.round((last / 100) * speedMbps * 1_000_000),
                  series: series.map((p) => ({ t: p.t, v: Number(p.v.toFixed(1)) })),
                }
              : null;
          }
        }
      }
      const month = new Date().toISOString().slice(0, 7);
      return {
        provider: status.provider,
        healthy: status.healthy,
        note: status.note,
        devices: { total: devices.length, online, offline, warning },
        traffic,
        ap: provider === "simulated" ? simulatedApMetrics() : null,
        availability: provider === "simulated" ? simulatedAvailability(`${month}:wan`) : null,
        month,
      };
    })
    .get("/api/v1/performance/links", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "performance.read");
      const provider = providerName();
      const interfaces = await prisma.interface.findMany({
        include: { device: { select: { name: true, layer: true, mgmtIp: true } } },
        orderBy: [{ deviceId: "asc" }, { ifIndex: "asc" }],
      });
      const links = await Promise.all(
        interfaces.map(async (i) => {
          const speedMbps = i.ifHighSpeedMbps ?? 1000;
          const base = {
            interfaceId: i.id,
            device: i.device.name,
            layer: i.device.layer,
            ifName: i.ifName,
            alias: i.ifAlias,
            speedMbps,
            operStatus: i.operStatus,
          };
          if (i.operStatus === "down") {
            return { ...base, currentUtilPct: null, currentBps: null, p95_24h: null, p95_30d: null, series: [], note: "Interface down — ไม่มีข้อมูลจราจร" };
          }
          if (provider === "prometheus") {
            if (!config.prometheusUrl) {
              return { ...base, currentUtilPct: null, currentBps: null, p95_24h: null, p95_30d: null, series: [], note: "ยังไม่ได้ตั้งค่า PROMETHEUS_URL" };
            }
            const [series, p95Month] = await Promise.all([
              prometheusUtilization(config.prometheusUrl, i.device.mgmtIp, i.ifName, speedMbps),
              prometheusP95(config.prometheusUrl, i.device.mgmtIp, i.ifName, speedMbps),
            ]);
            const values = (series ?? []).map((p) => p.v);
            const last = values.length > 0 ? values[values.length - 1]! : null;
            return {
              ...base,
              currentUtilPct: last === null ? null : Number(last.toFixed(1)),
              currentBps: last === null ? null : Math.round((last / 100) * speedMbps * 1_000_000),
              p95_24h: values.length > 0 ? Number(percentile95(values).toFixed(1)) : null,
              p95_30d: p95Month === null ? null : Number(p95Month.toFixed(1)),
              series: (series ?? []).map((p) => ({ t: p.t, v: Number(p.v.toFixed(1)) })),
              note: series ? undefined : "ไม่พบข้อมูลใน Prometheus",
            };
          }
          if (provider === "none") {
            return { ...base, currentUtilPct: null, currentBps: null, p95_24h: null, p95_30d: null, series: [], note: "ยังไม่มีแหล่งข้อมูล (METRICS_PROVIDER=none)" };
          }
          const series = simulatedLinkSeries(`${i.device.name}:${i.ifName}`);
          const values = series.map((p) => p.v);
          const last = values[values.length - 1] ?? 0;
          return {
            ...base,
            currentUtilPct: Number(last.toFixed(1)),
            currentBps: Math.round((last / 100) * speedMbps * 1_000_000),
            p95_24h: Number(percentile95(values).toFixed(1)),
            p95_30d: Number(percentile95(simulatedMonthlySamples(`${i.device.name}:${i.ifName}`)).toFixed(1)),
            series: series.map((p) => ({ t: p.t, v: Number(p.v.toFixed(1)) })),
          };
        }),
      );
      return {
        provider,
        note:
          provider === "simulated"
            ? "ข้อมูลจำลอง (simulated) — ยังไม่ได้เชื่อม Prometheus"
            : provider === "prometheus"
              ? "อ่านค่าจาก Prometheus"
              : "ยังไม่ได้ตั้งค่าแหล่งข้อมูล",
        links,
      };
    })
    .get("/api/v1/performance/aps", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "performance.read");
      if (providerName() !== "simulated") {
        return { data: null, note: "รอเชื่อม Wireless Controller (TBD-DEV-03)" };
      }
      return { data: simulatedApMetrics(), simulated: true };
    })
    .get(
      "/api/v1/kpi/availability",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "kpi.read");
        const month = query.month ?? new Date().toISOString().slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) badRequest("รูปแบบเดือนต้องเป็น YYYY-MM");
        if (providerName() === "prometheus") {
          if (!config.prometheusUrl) return { data: null, note: "ยังไม่ได้ตั้งค่า PROMETHEUS_URL" };
          const value = await prometheusAvailability(config.prometheusUrl);
          if (value === null) return { data: null, note: "อ่านค่า Availability จาก Prometheus ไม่ได้" };
          return {
            data: {
              availabilityPct: Number(value.toFixed(3)),
              downMinutes: Math.round(((100 - value) / 100) * 43200),
              totalMinutes: 43200,
              targetPct: 99.5,
              metric: "availability",
              source: "prometheus",
            },
            note: "คำนวณจาก up เฉลี่ยทุก target ย้อนหลัง 30 วัน",
          };
        }
        if (providerName() !== "simulated") {
          return { data: null, note: "ต้องเชื่อม Prometheus/Collector เพื่อคำนวณ Availability" };
        }
        return { data: { ...simulatedAvailability(`${month}:wan`), metric: "availability", simulated: true } };
      },
      { query: t.Object({ month: t.Optional(t.String()) }) },
    )

    /* ---------- IPAM ---------- */
    .get("/api/v1/ipam/subnets", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const subnets = await prisma.ipSubnet.findMany({
        include: { addresses: { select: { ip: true, status: true } } },
        orderBy: { cidr: "asc" },
      });
      return {
        data: subnets.map((s) => ({
          ...s,
          totalAddresses: s.addresses.length,
          usedAddresses: s.addresses.filter((a) => a.status !== "free").length,
        })),
      };
    })
    .post(
      "/api/v1/ipam/subnets",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const parsed = parseCidr(body.cidr);
        if (!parsed.ok) badRequest(parsed.error, [{ field: "cidr", message: parsed.error }]);
        if (body.gateway) {
          try {
            const gw = ipToInt(body.gateway);
            if (gw < parsed.cidr.first || gw > parsed.cidr.last) badRequest("Gateway ไม่ได้อยู่ในช่วง Subnet");
          } catch {
            badRequest("Gateway ไม่ใช่ IPv4 ที่ถูกต้อง");
          }
        }
        try {
          const subnet = await prisma.ipSubnet.create({
            data: {
              cidr: body.cidr.trim(),
              name: body.name.trim(),
              vlanId: body.vlanId ?? null,
              gateway: body.gateway ?? null,
              purpose: body.purpose?.trim() || null,
            },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "ipam.subnet.create",
            entityType: "ip_subnet",
            entityId: subnet.id,
            after: { cidr: subnet.cidr, vlanId: subnet.vlanId },
          });
          return { data: subnet };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("Subnet นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          cidr: t.String({ minLength: 1 }),
          name: t.String({ minLength: 1 }),
          vlanId: t.Optional(t.Number()),
          gateway: t.Optional(t.String()),
          purpose: t.Optional(t.String()),
        }),
      },
    )
    .get("/api/v1/ipam/subnets/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const subnet = await prisma.ipSubnet.findUnique({
        where: { id: params.id },
        include: { addresses: { orderBy: { ip: "asc" }, include: { device: { select: { id: true, name: true } } } } },
      });
      if (!subnet) notFound("Subnet");
      return { data: subnet };
    })
    .post(
      "/api/v1/ipam/subnets/:id/addresses",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const subnet = await prisma.ipSubnet.findUnique({ where: { id: params.id } });
        if (!subnet) notFound("Subnet");
        const parsed = parseCidr(subnet.cidr);
        if (!parsed.ok) unprocessable("Subnet ในทะเบียนไม่ถูกต้อง");
        let ip: number;
        try {
          ip = ipToInt(body.ip);
        } catch {
          badRequest("IP ไม่ถูกต้อง");
        }
        if (ip < parsed.cidr.first || ip > parsed.cidr.last) badRequest(`IP ไม่อยู่ใน ${subnet.cidr}`);
        if (body.status && !["free", "used", "reserved"].includes(body.status)) badRequest("status ต้องเป็น free/used/reserved");
        if (body.deviceId) {
          const device = await prisma.device.findUnique({ where: { id: body.deviceId } });
          if (!device) notFound("อุปกรณ์");
        }
        try {
          const address = await prisma.ipAddress.create({
            data: {
              subnetId: subnet.id,
              ip: body.ip.trim(),
              status: body.status ?? "used",
              deviceId: body.deviceId ?? null,
              note: body.note?.trim() || null,
            },
            include: { device: { select: { id: true, name: true } } },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "ipam.address.create",
            entityType: "ip_address",
            entityId: address.id,
            after: { ip: address.ip, subnet: subnet.cidr, status: address.status },
          });
          return { data: address };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("IP นี้มีอยู่ใน Subnet แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          ip: t.String({ minLength: 1 }),
          status: t.Optional(t.String()),
          deviceId: t.Optional(t.String()),
          note: t.Optional(t.String()),
        }),
      },
    )
    .patch(
      "/api/v1/ipam/addresses/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const current = await prisma.ipAddress.findUnique({ where: { id: params.id } });
        if (!current) notFound("IP");
        if (body.status && !["free", "used", "reserved"].includes(body.status)) badRequest("status ต้องเป็น free/used/reserved");
        const updated = await prisma.ipAddress.update({
          where: { id: current.id },
          data: {
            ...(body.status ? { status: body.status } : {}),
            ...(body.note !== undefined ? { note: body.note?.trim() || null } : {}),
            ...(body.deviceId !== undefined ? { deviceId: body.deviceId || null } : {}),
          },
          include: { device: { select: { id: true, name: true } } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "ipam.address.update",
          entityType: "ip_address",
          entityId: current.id,
          before: { status: current.status, deviceId: current.deviceId },
          after: { status: updated.status, deviceId: updated.deviceId },
        });
        return { data: updated };
      },
      {
        body: t.Object({
          status: t.Optional(t.String()),
          deviceId: t.Optional(t.String()),
          note: t.Optional(t.String()),
        }),
      },
    )
    .delete("/api/v1/ipam/addresses/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const address = await prisma.ipAddress.findUnique({ where: { id: params.id } });
      if (!address) notFound("IP");
      await prisma.ipAddress.delete({ where: { id: address.id } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "ipam.address.delete",
        entityType: "ip_address",
        entityId: address.id,
        before: { ip: address.ip, subnetId: address.subnetId },
      });
      return { ok: true };
    })

    .get("/api/v1/ipam/export", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const subnets = await prisma.ipSubnet.findMany({
        include: {
          addresses: { orderBy: { ip: "asc" }, include: { device: { select: { name: true } } } },
        },
        orderBy: { cidr: "asc" },
      });
      const rows = ["type,cidr,name,vlanId,gateway,ip,status,deviceName,note"];
      for (const s of subnets) {
        rows.push(
          ["subnet", s.cidr, s.name, s.vlanId ?? "", s.gateway ?? "", "", "", "", s.purpose ?? ""].map(csvEscape).join(","),
        );
        for (const a of s.addresses) {
          rows.push(
            ["address", s.cidr, "", "", "", a.ip, a.status, a.device?.name ?? "", a.note ?? ""].map(csvEscape).join(","),
          );
        }
      }
      return new Response(`\uFEFF${rows.join("\r\n")}`, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="ipam.csv"',
        },
      });
    })
    .post(
      "/api/v1/ipam/import",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const lines = body.csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length === 0) badRequest("CSV ว่าง");
        if (/^type\s*,/i.test(lines[0]!)) lines.shift();
        let subnetsCreated = 0;
        let addressesUpserted = 0;
        const errors: Array<{ line: number; message: string }> = [];

        for (let index = 0; index < lines.length; index++) {
          const cols = parseCsvLine(lines[index]!);
          const [type, cidr, name, vlanId, gateway, ip, status, deviceName, note] = cols;
          const lineNo = index + 2;
          if (!type || !cidr) {
            errors.push({ line: lineNo, message: "ขาด type หรือ cidr" });
            continue;
          }
          if (type === "subnet") {
            const parsed = parseCidr(cidr);
            if (!parsed.ok) {
              errors.push({ line: lineNo, message: parsed.error });
              continue;
            }
            if (gateway) {
              try {
                const gw = ipToInt(gateway);
                if (gw < parsed.cidr.first || gw > parsed.cidr.last) {
                  errors.push({ line: lineNo, message: "Gateway อยู่นอก Subnet" });
                  continue;
                }
              } catch {
                errors.push({ line: lineNo, message: "Gateway ไม่ถูกต้อง" });
                continue;
              }
            }
            const existing = await prisma.ipSubnet.findUnique({ where: { cidr } });
            const vlan = vlanId ? Number(vlanId) : null;
            if (vlan !== null && (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094)) {
              errors.push({ line: lineNo, message: "VLAN ID ไม่ถูกต้อง" });
              continue;
            }
            if (existing) {
              await prisma.ipSubnet.update({
                where: { id: existing.id },
                data: { name: name || existing.name, vlanId: vlan, gateway: gateway || null, purpose: note || existing.purpose },
              });
            } else {
              await prisma.ipSubnet.create({
                data: { cidr, name: name || cidr, vlanId: vlan, gateway: gateway || null, purpose: note || null },
              });
              subnetsCreated++;
            }
          } else if (type === "address") {
            const subnet = await prisma.ipSubnet.findUnique({ where: { cidr } });
            if (!subnet) {
              errors.push({ line: lineNo, message: `ไม่พบ Subnet ${cidr}` });
              continue;
            }
            const parsed = parseCidr(subnet.cidr);
            if (!parsed.ok) {
              errors.push({ line: lineNo, message: "Subnet ในทะเบียนไม่ถูกต้อง" });
              continue;
            }
            let ipInt: number;
            try {
              ipInt = ipToInt(ip ?? "");
            } catch {
              errors.push({ line: lineNo, message: "IP ไม่ถูกต้อง" });
              continue;
            }
            if (ipInt < parsed.cidr.first || ipInt > parsed.cidr.last) {
              errors.push({ line: lineNo, message: `IP ${ip} อยู่นอก ${cidr}` });
              continue;
            }
            let deviceId: string | null = null;
            if (deviceName) {
              const device = await prisma.device.findFirst({ where: { name: deviceName } });
              if (!device) {
                errors.push({ line: lineNo, message: `ไม่พบอุปกรณ์ ${deviceName}` });
                continue;
              }
              deviceId = device.id;
            }
            await prisma.ipAddress.upsert({
              where: { subnetId_ip: { subnetId: subnet.id, ip: ip! } },
              update: { status: status || "used", deviceId, note: note || null },
              create: { subnetId: subnet.id, ip: ip!, status: status || "used", deviceId, note: note || null },
            });
            addressesUpserted++;
          } else {
            errors.push({ line: lineNo, message: `type ไม่รู้จัก: ${type}` });
          }
        }

        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "ipam.import",
          entityType: "ip_subnet",
          entityId: null,
          after: { subnetsCreated, addressesUpserted, errors: errors.length },
        });
        return { data: { subnetsCreated, addressesUpserted, errors } };
      },
      { body: t.Object({ csv: t.String({ minLength: 1 }) }) },
    )

    .post("/api/v1/ipam/scan", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const [subnets, devices] = await Promise.all([
        prisma.ipSubnet.findMany({ include: { addresses: true } }),
        prisma.device.findMany({ select: { id: true, name: true, mgmtIp: true } }),
      ]);
      const parsed: Array<{ subnet: (typeof subnets)[number]; cidr: ParsedCidr }> = [];
      for (const subnet of subnets) {
        const cidr = parseCidr(subnet.cidr);
        if (cidr.ok) parsed.push({ subnet, cidr: cidr.cidr });
      }

      const outside: Array<{ device: string; ip: string }> = [];
      const created: Array<{ device: string; ip: string; subnet: string }> = [];
      const linked: Array<{ device: string; ip: string; subnet: string }> = [];
      const mismatch: Array<{ device: string; ip: string; subnet: string }> = [];

      for (const device of devices) {
        let ipInt: number;
        try {
          ipInt = ipToInt(device.mgmtIp);
        } catch {
          continue;
        }
        const containers = parsed.filter((p) => ipInt >= p.cidr.first && ipInt <= p.cidr.last);
        if (containers.length === 0) {
          outside.push({ device: device.name, ip: device.mgmtIp });
          continue;
        }
        const owner = containers.flatMap((c) => c.subnet.addresses).find((a) => a.ip === device.mgmtIp);
        if (owner) {
          if (owner.deviceId && owner.deviceId !== device.id) {
            mismatch.push({ device: device.name, ip: device.mgmtIp, subnet: containers[0]!.subnet.cidr });
          }
          continue;
        }
        const target = containers[0]!.subnet;
        await prisma.ipAddress.create({
          data: {
            subnetId: target.id,
            ip: device.mgmtIp,
            status: "used",
            deviceId: device.id,
            note: "สร้างจากการตรวจความขัดแย้ง",
          },
        });
        created.push({ device: device.name, ip: device.mgmtIp, subnet: target.cidr });
      }

      const groups = await prisma.ipAddress.groupBy({ by: ["ip"], _count: { _all: true }, having: { ip: { _count: { gt: 1 } } } });
      const duplicates = groups.map((g) => ({ ip: g.ip, count: g._count._all }));

      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "ipam.scan",
        entityType: "ip_subnet",
        entityId: null,
        after: { devices: devices.length, outside: outside.length, created: created.length, mismatch: mismatch.length, duplicates: duplicates.length },
      });
      return {
        data: {
          devicesChecked: devices.length,
          subnetsChecked: subnets.length,
          outside,
          created,
          linked,
          mismatch,
          duplicates,
        },
      };
    })

    /* ---------- maintenance windows ---------- */
    .get("/api/v1/maintenance-windows", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "alert.read");
      const data = await prisma.maintenanceWindow.findMany({
        orderBy: { startsAt: "desc" },
        take: 50,
        include: { device: { select: { id: true, name: true } } },
      });
      return { data, now: new Date().toISOString() };
    })
    .post(
      "/api/v1/maintenance-windows",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "settings.manage");
        const startsAt = new Date(body.startsAt);
        const endsAt = new Date(body.endsAt);
        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) badRequest("เวลาเริ่ม/สิ้นสุดไม่ถูกต้อง");
        if (endsAt <= startsAt) badRequest("เวลาสิ้นสุดต้องหลังเวลาเริ่ม");
        if (body.scopeType === "device") {
          if (!body.deviceId) badRequest("ต้องเลือกอุปกรณ์เมื่อขอบเขตเป็นอุปกรณ์");
          const device = await prisma.device.findUnique({ where: { id: body.deviceId } });
          if (!device) notFound("อุปกรณ์");
        } else if (body.scopeType !== "global") {
          badRequest("scopeType ต้องเป็น global หรือ device");
        }
        const window = await prisma.maintenanceWindow.create({
          data: {
            title: body.title.trim(),
            startsAt,
            endsAt,
            scopeType: body.scopeType,
            deviceId: body.scopeType === "device" ? body.deviceId ?? null : null,
            reason: body.reason?.trim() || null,
            approvedById: user.id,
          },
          include: { device: { select: { id: true, name: true } } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "maintenance.create",
          entityType: "maintenance_window",
          entityId: window.id,
          after: { title: window.title, startsAt: window.startsAt, endsAt: window.endsAt, scopeType: window.scopeType },
        });
        publish("maintenance.created", { id: window.id, title: window.title });
        return { data: window };
      },
      {
        body: t.Object({
          title: t.String({ minLength: 1 }),
          startsAt: t.String({ minLength: 1 }),
          endsAt: t.String({ minLength: 1 }),
          scopeType: t.String(),
          deviceId: t.Optional(t.String()),
          reason: t.Optional(t.String()),
        }),
      },
    )
    .delete("/api/v1/maintenance-windows/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "settings.manage");
      const window = await prisma.maintenanceWindow.findUnique({ where: { id: params.id } });
      if (!window) notFound("Maintenance Window");
      await prisma.maintenanceWindow.delete({ where: { id: window.id } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "maintenance.delete",
        entityType: "maintenance_window",
        entityId: window.id,
        before: { title: window.title, startsAt: window.startsAt, endsAt: window.endsAt },
      });
      return { ok: true };
    })

    /* ---------- config backups ---------- */
    .post(
      "/api/v1/configs",
      async ({ request, body, set }) => {
        const user = await requireUser(request);
        requirePermission(user, "config.write");
        const device = await prisma.device.findUnique({ where: { id: body.deviceId } });
        if (!device) notFound("อุปกรณ์");
        if (body.filename.length > 200) badRequest("ชื่อไฟล์ยาวเกิน 200 ตัวอักษร");
        if (body.content.length === 0) badRequest("เนื้อหาคอนฟิกว่าง");
        if (body.content.length > 200_000) badRequest("คอนฟิกใหญ่เกิน 200,000 ตัวอักษร");
        const sha256 = createHash("sha256").update(body.content, "utf8").digest("hex");
        let git: { commit: string; path: string; pushed: boolean | null; remote: string | null; pushError: string | null };
        try {
          git = captureConfigToGit(device.name, body.filename.trim(), body.content, config.gitRemote, config.gitBranch, {
            retry: config.gitRetry,
            delayMs: config.gitRetryDelayMs,
          });
        } catch (e) {
          set.status = 503;
          return { title: "บันทึกคอนฟิกอัตโนมัติ (Git) ล้มเหลว", detail: e instanceof Error ? e.message : String(e) };
        }
        const backup = await prisma.configBackup.create({
          data: {
            deviceId: device.id,
            filename: body.filename.trim(),
            content: sealConfig(body.content),
            sha256,
            gitCommit: git.commit,
            gitRemote: git.remote,
            gitPushed: git.pushed,
            source: body.source === "oxidized" ? "oxidized" : "manual",
            createdById: user.id,
          },
          select: { id: true, deviceId: true, filename: true, sha256: true, gitCommit: true, gitRemote: true, gitPushed: true, source: true, capturedAt: true },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "config.upload",
          entityType: "config_backup",
          entityId: backup.id,
          after: { device: device.name, sha256, filename: backup.filename, source: backup.source },
        });
        return { data: backup };
      },
      {
        body: t.Object({
          deviceId: t.String({ minLength: 1 }),
          filename: t.String({ minLength: 1 }),
          content: t.String({ minLength: 1 }),
          source: t.Optional(t.String()),
        }),
      },
    )
    .get(
      "/api/v1/configs",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "config.read");
        const data = await prisma.configBackup.findMany({
          where: query.deviceId ? { deviceId: query.deviceId } : {},
          orderBy: { capturedAt: "desc" },
          take: Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20)),
          select: {
            id: true,
            deviceId: true,
            filename: true,
            sha256: true,
            gitCommit: true,
            source: true,
            capturedAt: true,
            device: { select: { name: true } },
          },
        });
        return { data };
      },
      { query: t.Object({ deviceId: t.Optional(t.String()), limit: t.Optional(t.String()) }) },
    )
    .get(
      "/api/v1/configs/diff",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "config.read");
        const [from, to] = await Promise.all([
          prisma.configBackup.findUnique({ where: { id: query.from } }),
          prisma.configBackup.findUnique({ where: { id: query.to } }),
        ]);
        if (!from || !to) notFound("คอนฟิก");
        const diff = buildLineDiff(openConfig(from.content), openConfig(to.content));
        return {
          data: {
            from: { id: from.id, filename: from.filename, sha256: from.sha256, capturedAt: from.capturedAt },
            to: { id: to.id, filename: to.filename, sha256: to.sha256, capturedAt: to.capturedAt },
            sameDevice: from.deviceId === to.deviceId,
            ...diff,
          },
        };
      },
      { query: t.Object({ from: t.String({ minLength: 1 }), to: t.String({ minLength: 1 }) }) },
    )
    .get("/api/v1/configs/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "config.read");
      const backup = await prisma.configBackup.findUnique({
        where: { id: params.id },
        include: { device: { select: { id: true, name: true, mgmtIp: true } } },
      });
      if (!backup) notFound("คอนฟิก");
      return { data: { ...backup, content: openConfig(backup.content) } };
    })

    /* ---------- change management ---------- */
    .get(
      "/api/v1/changes",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "change.read");
        const data = await prisma.change.findMany({
          where: query.status ? { status: query.status } : {},
          orderBy: { createdAt: "desc" },
          take: Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20)),
          include: {
            device: { select: { id: true, name: true } },
            backup: { select: { id: true, filename: true, sha256: true, capturedAt: true } },
          },
        });
        return { data };
      },
      { query: t.Object({ status: t.Optional(t.String()), limit: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/changes",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "change.write");
        const device = await prisma.device.findUnique({ where: { id: body.deviceId } });
        if (!device) notFound("อุปกรณ์");
        if (!["low", "medium", "high"].includes(body.risk)) badRequest("risk ต้องเป็น low/medium/high");
        for (const [field, value] of [
          ["windowStart", body.windowStart],
          ["windowEnd", body.windowEnd],
        ] as const) {
          if (value && Number.isNaN(new Date(value).getTime())) badRequest(`${field} ไม่ถูกต้อง`);
        }
        const prefix = `CHG-${buddhistYear()}-`;
        const last = await prisma.change.findFirst({ where: { no: { startsWith: prefix } }, orderBy: { no: "desc" }, select: { no: true } });
        const seq = last ? Number(last.no.slice(prefix.length)) + 1 : 1;
        const no = `${prefix}${String(seq).padStart(4, "0")}`;
        const change = await prisma.change.create({
          data: {
            no,
            title: body.title.trim(),
            deviceId: device.id,
            requestorId: user.id,
            description: body.description?.trim() || null,
            reason: body.reason?.trim() || null,
            impact: body.impact?.trim() || null,
            risk: body.risk,
            requiredApprovals: body.risk === "high" ? 2 : 1,
            windowStart: body.windowStart ? new Date(body.windowStart) : null,
            windowEnd: body.windowEnd ? new Date(body.windowEnd) : null,
            rollbackPlan: body.rollbackPlan?.trim() || null,
            status: "draft",
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "change.create",
          entityType: "change",
          entityId: change.id,
          after: { no, device: device.name, risk: change.risk },
        });
        publish("change.created", { id: change.id, no });
        return { data: change };
      },
      {
        body: t.Object({
          deviceId: t.String({ minLength: 1 }),
          title: t.String({ minLength: 1 }),
          description: t.Optional(t.String()),
          reason: t.Optional(t.String()),
          impact: t.Optional(t.String()),
          risk: t.String(),
          windowStart: t.Optional(t.String()),
          windowEnd: t.Optional(t.String()),
          rollbackPlan: t.Optional(t.String()),
        }),
      },
    )
    .get("/api/v1/changes/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "change.read");
      const change = await prisma.change.findUnique({
        where: { id: params.id },
        include: {
          device: { select: { id: true, name: true, mgmtIp: true, type: true } },
          backup: { select: { id: true, filename: true, sha256: true, gitCommit: true, gitRemote: true, gitPushed: true, source: true, capturedAt: true } },
          approvals: { orderBy: { level: "asc" } },
        },
      });
      if (!change) notFound("Change");
      return { data: change };
    })
    .post("/api/v1/changes/:id/submit", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "change.write");
      const change = await prisma.change.findUnique({ where: { id: params.id } });
      if (!change) notFound("Change");
      if (change.status !== "draft") conflict("ส่งอนุมัติได้เฉพาะสถานะ draft");
      const missing = [
        !change.reason ? "reason" : null,
        !change.impact ? "impact" : null,
        !change.rollbackPlan ? "rollbackPlan" : null,
        !change.windowStart ? "windowStart" : null,
        !change.windowEnd ? "windowEnd" : null,
      ].filter(Boolean);
      if (missing.length > 0) unprocessable(`ยังขาดข้อมูลบังคับ: ${missing.join(", ")}`);
      const updated = await prisma.change.update({ where: { id: change.id }, data: { status: "pending_approval", version: { increment: 1 } } });
      const approvers = await prisma.user.findMany({
        where: {
          isActive: true,
          roles: { some: { role: { permissions: { some: { permission: { code: "change.approve" } } } } } },
        },
        select: { id: true, email: true },
      });
      const recipients = approvers.filter((a) => a.id !== change.requestorId);
      if (recipients.length > 0) {
        await prisma.notification.createMany({
          data: recipients.map((a) => ({
            userId: a.id,
            type: "change.pending_approval",
            title: `Change ${change.no} รออนุมัติ`,
            body: change.title,
            link: `/changes/${change.id}`,
          })),
        });
        await Promise.all(
          recipients
            .filter((a) => a.email)
            .map((a) =>
              queueEmail(
                a.email,
                `[MCRU-NMS] Change ${change.no} รออนุมัติ`,
                `${change.title}\n\nผู้ขอ: ${user.fullName}\nเปิดรายละเอียด: ${config.publicUrl}/changes/${change.id}`,
              ),
            ),
        );
      }
      publish("notification.change", { no: change.no, count: recipients.length });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "change.submit",
        entityType: "change",
        entityId: change.id,
        before: { status: change.status },
        after: { status: updated.status },
      });
      return { data: updated };
    })
    .post("/api/v1/changes/:id/approve", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "change.approve");
      const change = await prisma.change.findUnique({ where: { id: params.id }, include: { approvals: true } });
      if (!change) notFound("Change");
      if (change.status !== "pending_approval") conflict("อนุมัติได้เฉพาะสถานะ pending_approval");
      if (change.requestorId === user.id) forbidden("ผู้ขอเปลี่ยนอนุมัติเองไม่ได้ (Separation of Duties)");
      if (change.approvals.some((a) => a.approverId === user.id)) conflict("คุณอนุมัติรายการนี้แล้ว");
      const level = change.approvals.length + 1;
      const reached = level >= change.requiredApprovals;
      const [approval, updated] = await prisma.$transaction([
        prisma.changeApproval.create({
          data: {
            changeId: change.id,
            level,
            approverId: user.id,
            approverName: user.fullName,
            decision: "approved",
          },
        }),
        prisma.change.update({
          where: { id: change.id },
          data: reached
            ? { status: "approved", approvedById: user.id, approvedAt: new Date(), version: { increment: 1 } }
            : { version: { increment: 1 } },
          include: { approvals: { orderBy: { level: "asc" } } },
        }),
      ]);
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "change.approve",
        entityType: "change",
        entityId: change.id,
        before: { status: change.status, approvals: change.approvals.length },
        after: { status: updated.status, approvals: updated.approvals.length, approvalLevel: approval.level },
      });
      if (reached) {
        if (change.requestorId) {
          await prisma.notification.create({
            data: {
              userId: change.requestorId,
              type: "change.approved",
              title: `Change ${change.no} อนุมัติแล้ว`,
              body: change.title,
              link: `/changes/${change.id}`,
            },
          });
          const requestor = await prisma.user.findUnique({ where: { id: change.requestorId }, select: { email: true } });
          if (requestor?.email) {
            await queueEmail(
              requestor.email,
              `[MCRU-NMS] Change ${change.no} อนุมัติแล้ว`,
              `${change.title}\n\nอนุมัติครบ ${updated.approvals.length}/${change.requiredApprovals} คน\nเปิดรายละเอียด: ${config.publicUrl}/changes/${change.id}`,
            );
          }
        }
        publish("change.approved", { id: change.id, no: change.no });
      }
      return { data: updated };
    })
    .post("/api/v1/changes/:id/reject", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "change.approve");
      const change = await prisma.change.findUnique({ where: { id: params.id }, include: { approvals: true } });
      if (!change) notFound("Change");
      if (change.status !== "pending_approval") conflict("ไม่อนุมัติได้เฉพาะสถานะ pending_approval");
      if (change.requestorId === user.id) forbidden("ผู้ขอเปลี่ยนอนุมัติเองไม่ได้ (Separation of Duties)");
      if (change.approvals.some((a) => a.approverId === user.id)) conflict("คุณพิจารณารายการนี้แล้ว");
      const [approval, updated] = await prisma.$transaction([
        prisma.changeApproval.create({
          data: {
            changeId: change.id,
            level: change.approvals.length + 1,
            approverId: user.id,
            approverName: user.fullName,
            decision: "rejected",
          },
        }),
        prisma.change.update({
          where: { id: change.id },
          data: { status: "rejected", version: { increment: 1 } },
          include: { approvals: { orderBy: { level: "asc" } } },
        }),
      ]);
      if (change.requestorId) {
        await prisma.notification.create({
          data: {
            userId: change.requestorId,
            type: "change.rejected",
            title: `Change ${change.no} ถูกไม่อนุมัติ`,
            body: change.title,
            link: `/changes/${change.id}`,
          },
        });
        const requestor = await prisma.user.findUnique({ where: { id: change.requestorId }, select: { email: true } });
        if (requestor?.email) {
          await queueEmail(
            requestor.email,
            `[MCRU-NMS] Change ${change.no} ถูกไม่อนุมัติ`,
            `${change.title}\n\nเปิดรายละเอียด: ${config.publicUrl}/changes/${change.id}`,
          );
        }
      }
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "change.reject",
        entityType: "change",
        entityId: change.id,
        after: { status: updated.status, approvals: updated.approvals.length, approvalLevel: approval.level },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/changes/:id/backup",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "change.write");
        const change = await prisma.change.findUnique({ where: { id: params.id } });
        if (!change) notFound("Change");
        if (!["draft", "pending_approval", "approved"].includes(change.status)) conflict("แนบ backup ได้ก่อนเริ่มดำเนินการเท่านั้น");
        const backup = await prisma.configBackup.findUnique({ where: { id: body.backupId } });
        if (!backup) notFound("คอนฟิก");
        if (backup.deviceId !== change.deviceId) badRequest("คอนฟิกไม่ได้เป็นของอุปกรณ์ใน Change นี้");
        const updated = await prisma.change.update({ where: { id: change.id }, data: { backupId: backup.id, version: { increment: 1 } } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "change.attach_backup",
          entityType: "change",
          entityId: change.id,
          after: { backupId: backup.id, sha256: backup.sha256 },
        });
        return { data: { ...updated, backup: { id: backup.id, filename: backup.filename, sha256: backup.sha256 } } };
      },
      { body: t.Object({ backupId: t.String({ minLength: 1 }) }) },
    )
    .post("/api/v1/changes/:id/start", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "change.write");
      const change = await prisma.change.findUnique({ where: { id: params.id } });
      if (!change) notFound("Change");
      if (change.status !== "approved") conflict("เริ่มได้เฉพาะ Change ที่อนุมัติแล้ว");
      if (!change.backupId) unprocessable("ต้องแนบ Config Backup ก่อนเริ่มดำเนินการ");
      const updated = await prisma.change.update({
        where: { id: change.id },
        data: { status: "in_progress", executedStart: new Date(), version: { increment: 1 } },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "change.start",
        entityType: "change",
        entityId: change.id,
        after: { status: updated.status },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/changes/:id/test",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "change.write");
        const change = await prisma.change.findUnique({ where: { id: params.id } });
        if (!change) notFound("Change");
        if (change.status !== "in_progress") conflict("บันทึกผลทดสอบได้เฉพาะสถานะ in_progress");
        if (!["pass", "fail"].includes(body.result)) badRequest("result ต้องเป็น pass หรือ fail");
        const updated = await prisma.change.update({
          where: { id: change.id },
          data: {
            status: body.result === "pass" ? "completed" : "rolled_back",
            testResult: body.result,
            registryUpdated: Boolean(body.registryUpdated),
            note: body.note?.trim() || null,
            executedEnd: new Date(),
            version: { increment: 1 },
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "change.test",
          entityType: "change",
          entityId: change.id,
          after: { status: updated.status, result: body.result, registryUpdated: updated.registryUpdated },
        });
        publish("change.completed", { id: change.id, no: change.no, status: updated.status });
        return { data: updated };
      },
      { body: t.Object({ result: t.String(), registryUpdated: t.Optional(t.Boolean()), note: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/changes/:id/rollback",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "change.write");
        const change = await prisma.change.findUnique({ where: { id: params.id } });
        if (!change) notFound("Change");
        if (!["approved", "in_progress", "completed"].includes(change.status)) conflict("Rollback ไม่ได้ในสถานะนี้");
        const updated = await prisma.change.update({
          where: { id: change.id },
          data: { status: "rolled_back", note: body.note?.trim() || change.note, executedEnd: new Date(), version: { increment: 1 } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "change.rollback",
          entityType: "change",
          entityId: change.id,
          before: { status: change.status },
          after: { status: updated.status, note: updated.note },
        });
        return { data: updated };
      },
      { body: t.Object({ note: t.Optional(t.String()) }) },
    )

    /* ---------- notifications ---------- */
    .get("/api/v1/admin/email-outbox", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "audit.read");
      const [data, queued, sent, failed] = await Promise.all([
        prisma.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.emailOutbox.count({ where: { status: "queued" } }),
        prisma.emailOutbox.count({ where: { status: "sent" } }),
        prisma.emailOutbox.count({ where: { status: "failed" } }),
      ]);
      return { data, counts: { queued, sent, failed } };
    })
    .post("/api/v1/admin/email/process", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "audit.read");
      const result = await processEmailOutbox(50);
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "email.process.manual",
        entityType: "email_outbox",
        entityId: null,
        after: { ...result },
      });
      return { data: result };
    })
    .get("/api/v1/admin/scheduler", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "audit.read");
      return { data: schedulerStatus() };
    })    .get("/api/v1/notifications", async ({ request }) => {
      const user = await requireUser(request);
      const [data, unreadCount] = await Promise.all([
        prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
        prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      ]);
      return { data, unreadCount };
    })
    .post("/api/v1/notifications/:id/read", async ({ request, params }) => {
      const user = await requireUser(request);
      const updated = await prisma.notification.updateMany({
        where: { id: params.id, userId: user.id },
        data: { readAt: new Date() },
      });
      if (updated.count === 0) notFound("การแจ้งเตือน");
      return { ok: true };
    })
    .post("/api/v1/notifications/read-all", async ({ request }) => {
      const user = await requireUser(request);
      const result = await prisma.notification.updateMany({
        where: { userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
      return { updated: result.count };
    })

    /* ---------- accounting (Phase 5) ---------- */
    .post(
      "/internal/traffic/daily",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) {
          throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        }
        if (body.rows.length === 0) badRequest("rows ว่าง");
        if (body.rows.length > 500) badRequest("สูงสุด 500 แถวต่อครั้ง");
        let upserted = 0;
        for (const row of body.rows) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) badRequest(`date ไม่ถูกต้อง: ${row.date}`);
          const iface = await prisma.interface.findUnique({ where: { id: row.interfaceId } });
          if (!iface) badRequest(`ไม่พบ Interface ${row.interfaceId}`);
          if (row.inBytes < 0 || row.outBytes < 0) badRequest("byte ต้องไม่ติดลบ");
          await prisma.trafficDaily.upsert({
            where: { interfaceId_date: { interfaceId: row.interfaceId, date: new Date(`${row.date}T00:00:00.000Z`) } },
            update: { inBytes: BigInt(Math.round(row.inBytes)), outBytes: BigInt(Math.round(row.outBytes)), source: row.source ?? "collector" },
            create: {
              interfaceId: row.interfaceId,
              date: new Date(`${row.date}T00:00:00.000Z`),
              inBytes: BigInt(Math.round(row.inBytes)),
              outBytes: BigInt(Math.round(row.outBytes)),
              source: row.source ?? "collector",
            },
          });
          upserted++;
        }
        await writeAudit({
          actorId: null,
          actorName: "Traffic Collector",
          actorIp: clientIp(request),
          action: "accounting.ingest",
          entityType: "traffic_daily",
          entityId: null,
          after: { upserted },
        });
        return { upserted };
      },
      {
        body: t.Object({
          rows: t.Array(
            t.Object({
              interfaceId: t.String({ minLength: 1 }),
              date: t.String({ minLength: 1 }),
              inBytes: t.Number(),
              outBytes: t.Number(),
              source: t.Optional(t.String()),
            }),
          ),
        }),
      },
    )
    .get(
      "/api/v1/accounting/traffic",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "accounting.read");
        const days = Math.min(365, Math.max(1, Number(query.days ?? 30) || 30));
        const from = new Date(Date.now() - (days - 1) * 86_400_000);
        from.setUTCHours(0, 0, 0, 0);
        const rows = await prisma.trafficDaily.findMany({
          where: { date: { gte: from } },
          orderBy: [{ date: "desc" }, { interfaceId: "asc" }],
          take: Math.min(2000, Math.max(1, Number(query.limit ?? 500) || 500)),
          include: { interface: { include: { device: { select: { name: true } } } } },
        });
        return {
          data: rows.map((r) => ({
            ...serializeTraffic(r),
            device: r.interface.device.name,
            ifName: r.interface.ifName,
            alias: r.interface.ifAlias,
          })),
          days,
        };
      },
      { query: t.Object({ days: t.Optional(t.String()), limit: t.Optional(t.String()) }) },
    )
    .get(
      "/api/v1/accounting/completeness",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "accounting.read");
        const days = Math.min(365, Math.max(1, Number(query.days ?? 90) || 90));
        return { data: await trafficCompleteness(days) };
      },
      { query: t.Object({ days: t.Optional(t.String()) }) },
    )
    .get("/api/v1/accounting/storage", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "accounting.read");
      return { data: await storageStats() };
    })
    .get("/api/v1/accounting/export", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "accounting.read");
      const rows = await prisma.trafficDaily.findMany({
        orderBy: [{ date: "desc" }, { interfaceId: "asc" }],
        take: 5000,
        include: { interface: { include: { device: { select: { name: true } } } } },
      });
      const lines = ["date,device,ifName,inBytes,outBytes,source"];
      for (const r of rows) {
        lines.push(
          [
            r.date.toISOString().slice(0, 10),
            r.interface.device.name,
            r.interface.ifName,
            r.inBytes.toString(),
            r.outBytes.toString(),
            r.source,
          ]
            .map(csvEscape)
            .join(","),
        );
      }
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "accounting.export",
        entityType: "traffic_daily",
        entityId: null,
        after: { rows: rows.length, days: 90 },
      });
      return new Response(`\uFEFF${lines.join("\r\n")}`, {
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="accounting.csv"' },
      });
    })

    /* ---------- security (Phase 5) ---------- */
    .get(
      "/api/v1/security/events",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.read");
        const data = await prisma.securityEvent.findMany({
          where: {
            ...(query.status ? { status: query.status } : {}),
            ...(query.severity ? { severity: query.severity } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { device: { select: { name: true } } },
        });
        return { data };
      },
      { query: t.Object({ status: t.Optional(t.String()), severity: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/security/events",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        if (!["critical", "high", "medium", "low"].includes(body.severity)) badRequest("severity ไม่ถูกต้อง");
        const now = new Date();
        const event = await prisma.securityEvent.create({
          data: {
            title: body.title.trim(),
            severity: body.severity,
            source: body.source ?? "manual",
            externalId: body.externalId ?? null,
            description: body.description ?? null,
            deviceId: body.deviceId ?? null,
            stage: 1,
            stageUpdatedAt: now,
            flagsLegal: Boolean(body.flagsLegal),
            flagsPdpa: Boolean(body.flagsPdpa),
            reportDueAt: body.flagsLegal || body.flagsPdpa ? new Date(now.getTime() + 24 * 3600_000) : null,
            lessonDueAt: new Date(now.getTime() + 7 * 86_400_000),
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "security.event.create",
          entityType: "security_event",
          entityId: event.id,
          after: { title: event.title, severity: event.severity, flagsLegal: event.flagsLegal, flagsPdpa: event.flagsPdpa },
        });
        publish("security.created", { id: event.id, severity: event.severity });
        return { data: event };
      },
      {
        body: t.Object({
          title: t.String({ minLength: 1 }),
          severity: t.String(),
          source: t.Optional(t.String()),
          externalId: t.Optional(t.String()),
          description: t.Optional(t.String()),
          deviceId: t.Optional(t.String()),
          flagsLegal: t.Optional(t.Boolean()),
          flagsPdpa: t.Optional(t.Boolean()),
        }),
      },
    )
    .patch(
      "/api/v1/security/events/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        const current = await prisma.securityEvent.findUnique({ where: { id: params.id } });
        if (!current) notFound("เหตุการณ์ความปลอดภัย");
        const updated = await prisma.securityEvent.update({
          where: { id: current.id },
          data: {
            ...(body.description !== undefined ? { description: body.description } : {}),
            ...(body.flagsLegal !== undefined ? { flagsLegal: body.flagsLegal } : {}),
            ...(body.flagsPdpa !== undefined ? { flagsPdpa: body.flagsPdpa } : {}),
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "security.event.update",
          entityType: "security_event",
          entityId: current.id,
          before: { flagsLegal: current.flagsLegal, flagsPdpa: current.flagsPdpa },
          after: { flagsLegal: updated.flagsLegal, flagsPdpa: updated.flagsPdpa },
        });
        return { data: updated };
      },
      { body: t.Object({ description: t.Optional(t.String()), flagsLegal: t.Optional(t.Boolean()), flagsPdpa: t.Optional(t.Boolean()) }) },
    )
    .post("/api/v1/security/events/:id/advance", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.write");
      const event = await prisma.securityEvent.findUnique({ where: { id: params.id } });
      if (!event) notFound("เหตุการณ์ความปลอดภัย");
      if (event.status === "closed" || event.stage >= 7) conflict("เหตุการณ์นี้ปิดแล้ว");
      const now = new Date();
      const nextStage = event.stage + 1;
      const updated = await prisma.securityEvent.update({
        where: { id: event.id },
        data: {
          stage: nextStage,
          stageUpdatedAt: now,
          status: nextStage >= 7 ? "closed" : event.status,
          reportedAt: nextStage === 5 ? now : event.reportedAt,
          reportDueAt: event.reportDueAt ?? new Date(now.getTime() + 24 * 3600_000),
          lessonDueAt: event.lessonDueAt ?? new Date(now.getTime() + 7 * 86_400_000),
        },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "security.event.advance",
        entityType: "security_event",
        entityId: event.id,
        before: { stage: event.stage, status: event.status },
        after: { stage: updated.stage, status: updated.status },
      });
      return { data: updated };
    })
    .get("/api/v1/security/posture", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.read");
      const devices = await prisma.device.findMany({
        where: { status: { not: "retired" } },
        select: { id: true, name: true, snmpVersion: true, snmpDefaultCommunity: true, mgmtExposed: true },
        orderBy: { name: "asc" },
      });
      const findings: Array<{ device: string; severity: string; issue: string }> = [];
      for (const d of devices) {
        if (d.snmpVersion === "2c") findings.push({ device: d.name, severity: "high", issue: "ยังใช้ SNMPv2c (ควรเป็น v3)" });
        if (d.snmpDefaultCommunity) findings.push({ device: d.name, severity: "critical", issue: "SNMP community เป็นค่าเริ่มต้น" });
        if (d.mgmtExposed) findings.push({ device: d.name, severity: "high", issue: "หน้าจัดการเข้าถึงได้จากนอก Management VLAN" });
      }
      return { data: { devicesChecked: devices.length, devices, findings } };
    })
    .get("/api/v1/security/summary", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.read");
      const [total, open, high, legal, pdpa, openVulns] = await Promise.all([
        prisma.securityEvent.count(),
        prisma.securityEvent.count({ where: { status: { not: "closed" } } }),
        prisma.securityEvent.count({ where: { severity: { in: ["critical", "high"] }, status: { not: "closed" } } }),
        prisma.securityEvent.count({ where: { flagsLegal: true } }),
        prisma.securityEvent.count({ where: { flagsPdpa: true } }),
        prisma.vulnerability.count({ where: { status: { not: "closed" } } }),
      ]);
      const authFailures = await prisma.authFailureBucket.aggregate({
        where: { bucketStart: { gte: new Date(Date.now() - 86_400_000) } },
        _sum: { count: true },
      });
      return { data: { total, open, high, legal, pdpa, openVulns, authFailures24h: authFailures._sum.count ?? 0 } };
    })

    /* ---------- reports (Phase 5) ---------- */
    .get(
      "/api/v1/reports/annual",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "report.read");
        const year = Number(query.year ?? new Date().getUTCFullYear());
        try {
          const data = await buildAnnualReport(year);
          const stored = await prisma.periodReport.findUnique({ where: { kind_period: { kind: "annual", period: String(year) } } });
          return { data: { ...data, status: stored?.status ?? "draft", hash: stored?.hash ?? null, submittedAt: stored?.submittedAt?.toISOString() ?? null } };
        } catch {
          badRequest("year ไม่ถูกต้อง");
        }
      },
      { query: t.Object({ year: t.Optional(t.String()) }) },
    )
    .post("/api/v1/reports/annual/:year/submit", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.write");
      const year = Number(params.year);
      let data: Awaited<ReturnType<typeof buildAnnualReport>>;
      try {
        data = await buildAnnualReport(year);
      } catch {
        badRequest("year ไม่ถูกต้อง");
      }
      const existing = await prisma.periodReport.findUnique({ where: { kind_period: { kind: "annual", period: String(year) } } });
      if (existing?.status === "submitted") conflict("รายงานปีนี้ส่งแล้ว");
      const hash = createHash("sha256").update(JSON.stringify(data)).digest("hex");
      const submittedAt = new Date();
      const saved = await prisma.periodReport.upsert({
        where: { kind_period: { kind: "annual", period: String(year) } },
        update: { content: data, status: "submitted", hash, submittedById: user.id, submittedAt },
        create: { kind: "annual", period: String(year), content: data, status: "submitted", hash, submittedById: user.id, submittedAt },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.annual.submit",
        entityType: "period_report",
        entityId: saved.id,
        after: { year, hash },
      });
      return { data: { ...data, status: saved.status, hash: saved.hash, submittedAt: saved.submittedAt?.toISOString() ?? null } };
    })
    .get(
      "/api/v1/reports/weekly",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "report.read");
        const week = query.week ?? currentIsoWeek();
        try {
          const data = await buildWeeklyReport(week);
          const stored = await prisma.periodReport.findUnique({ where: { kind_period: { kind: "weekly", period: week } } });
          return { data: { ...data, status: stored?.status ?? "draft", hash: stored?.hash ?? null, submittedAt: stored?.submittedAt?.toISOString() ?? null } };
        } catch {
          badRequest("week ต้องเป็น YYYY-Www");
        }
      },
      { query: t.Object({ week: t.Optional(t.String()) }) },
    )
    .post("/api/v1/reports/weekly/:week/submit", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.write");
      let data: Awaited<ReturnType<typeof buildWeeklyReport>>;
      try {
        data = await buildWeeklyReport(params.week);
      } catch {
        badRequest("week ต้องเป็น YYYY-Www");
      }
      const existing = await prisma.periodReport.findUnique({ where: { kind_period: { kind: "weekly", period: params.week } } });
      if (existing?.status === "submitted") conflict("รายงานสัปดาห์นี้ส่งแล้ว");
      const hash = createHash("sha256").update(JSON.stringify(data)).digest("hex");
      const submittedAt = new Date();
      const saved = await prisma.periodReport.upsert({
        where: { kind_period: { kind: "weekly", period: params.week } },
        update: { content: data, status: "submitted", hash, submittedById: user.id, submittedAt },
        create: { kind: "weekly", period: params.week, content: data, status: "submitted", hash, submittedById: user.id, submittedAt },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.weekly.submit",
        entityType: "period_report",
        entityId: saved.id,
        after: { week: params.week, hash },
      });
      return { data: { ...data, status: saved.status, hash: saved.hash, submittedAt: saved.submittedAt?.toISOString() ?? null } };
    })
    .get(
      "/api/v1/reports/monthly",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "report.read");
        const month = query.month ?? new Date().toISOString().slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) badRequest("month ต้องเป็น YYYY-MM");
        let report = await prisma.monthlyReport.findUnique({ where: { month } });
        if (!report) {
          const content = await buildMonthlyReport(month);
          report = await prisma.monthlyReport.create({
            data: { month, content: content as object, createdById: user.id },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "report.generate",
            entityType: "monthly_report",
            entityId: report.id,
            after: { month },
          });
        }
        return { data: report };
      },
      { query: t.Object({ month: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/reports/monthly/generate",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "report.write");
        if (!/^\d{4}-\d{2}$/.test(body.month)) badRequest("month ต้องเป็น YYYY-MM");
        const existing = await prisma.monthlyReport.findUnique({ where: { month: body.month } });
        if (existing?.status === "submitted") conflict("รายงานเดือนนี้ส่งแล้ว ไม่สามารถสร้างใหม่ได้");
        const content = await buildMonthlyReport(body.month, {
          recommendations: body.recommendations ?? undefined,
          satisfactionScore: body.satisfactionScore ?? undefined,
        });
        const report = await prisma.monthlyReport.upsert({
          where: { month: body.month },
          update: { content: content as object, status: "draft" },
          create: { month: body.month, content: content as object, createdById: user.id },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "report.generate",
          entityType: "monthly_report",
          entityId: report.id,
          after: { month: body.month, regenerated: Boolean(existing) },
        });
        return { data: report };
      },
      {
        body: t.Object({
          month: t.String({ minLength: 7, maxLength: 7 }),
          recommendations: t.Optional(t.String()),
          satisfactionScore: t.Optional(t.Number()),
        }),
      },
    )
    .patch(
      "/api/v1/reports/monthly/:month",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "report.write");
        const report = await prisma.monthlyReport.findUnique({ where: { month: params.month } });
        if (!report) notFound("รายงาน");
        if (report.status === "submitted") conflict("รายงานเดือนนี้ส่งแล้ว ไม่สามารถแก้ไขได้");
        const content = report.content as Record<string, unknown>;
        const next = {
          ...content,
          recommendations: body.recommendations ?? (content.recommendations as string | undefined) ?? "",
          satisfactionScore:
            body.satisfactionScore !== undefined ? body.satisfactionScore : ((content.satisfactionScore as number | null | undefined) ?? null),
          official: body.official
            ? { ...((content.official as Record<string, string> | undefined) ?? {}), ...body.official }
            : content.official,
          generatedAt: new Date().toISOString(),
        };
        const updated = await prisma.monthlyReport.update({ where: { id: report.id }, data: { content: next as object } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "report.update",
          entityType: "monthly_report",
          entityId: report.id,
          after: { recommendations: body.recommendations ?? null, satisfactionScore: body.satisfactionScore ?? null },
        });
        return { data: updated };
      },
      { body: t.Object({ recommendations: t.Optional(t.String()), satisfactionScore: t.Optional(t.Number()), official: t.Optional(t.Object({ letterNo: t.Optional(t.String()), signerName: t.Optional(t.String()), position: t.Optional(t.String()) })) }) },
    )
    .post("/api/v1/reports/monthly/:month/submit", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.write");
      const report = await prisma.monthlyReport.findUnique({ where: { month: params.month } });
      if (!report) notFound("รายงาน");
      if (report.status === "submitted") conflict("รายงานเดือนนี้ส่งแล้ว");
      const content = report.content as Record<string, unknown>;
      const recommendations = String(content.recommendations ?? "").trim();
      if (!recommendations) unprocessable("ต้องกรอกข้อเสนอแนะ/แผนก่อนส่งรายงาน");
      const hash = createHash("sha256").update(JSON.stringify(report.content)).digest("hex");
      const submitted = await prisma.monthlyReport.update({
        where: { id: report.id },
        data: { status: "submitted", submittedById: user.id, submittedAt: new Date(), hash },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.submit",
        entityType: "monthly_report",
        entityId: report.id,
        after: { month: report.month, hash },
      });
      return { data: submitted };
    })
    .get("/api/v1/reports/monthly/:month/export.csv", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.read");
      const report = await prisma.monthlyReport.findUnique({ where: { month: params.month } });
      if (!report) notFound("รายงาน");
      const content = report.content as { sections?: Record<string, unknown>; kpis?: Array<{ code: string; label: string; target: string; value: number | null; unit: string; pass: boolean | null }> };
      const lines = ["section,item,value,target,status"];
      for (const kpi of content.kpis ?? []) {
        lines.push(
          ["kpi", `${kpi.label} (${kpi.code})`, kpi.value ?? "", kpi.target, kpi.pass === null ? "n/a" : kpi.pass ? "pass" : "fail"]
            .map(csvEscape)
            .join(","),
        );
      }
      for (const [section, value] of Object.entries(content.sections ?? {})) {
        if (section === "kpis" || section === "recommendations") continue;
        lines.push(["summary", section, JSON.stringify(value), "", ""].map(csvEscape).join(","));
      }
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.export",
        entityType: "monthly_report",
        entityId: report.id,
        after: { month: params.month },
      });
      return new Response(`\uFEFF${lines.join("\r\n")}`, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="report-${params.month}.csv"`,
        },
      });
    })
    .get("/api/v1/reports", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.read");
      const data = await prisma.monthlyReport.findMany({ orderBy: { month: "desc" }, take: 24, select: { id: true, month: true, status: true, submittedAt: true, updatedAt: true } });
      return { data };
    })

    /* ---------- legal hold / disclosure (Phase 5b) ---------- */
    .get("/api/v1/legal/holds", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const data = await prisma.legalHold.findMany({ orderBy: { createdAt: "desc" }, include: { disclosures: true } });
      return { data };
    })
    .post(
      "/api/v1/legal/holds",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "legal.manage");
        const start = new Date(body.scopeStart);
        const end = new Date(body.scopeEnd);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) badRequest("ช่วงเวลาไม่ถูกต้อง");
        if (end <= start) badRequest("สิ้นสุดต้องหลังเริ่ม");
        const days = Math.ceil((end.getTime() - start.getTime()) / 86_400_000);
        if (days > 183) badRequest("Legal Hold ครั้งละไม่เกิน 6 เดือน (183 วัน)");
        if (!body.dataTypes.every((d) => ["traffic", "audit", "security", "incidents"].includes(d))) {
          badRequest("dataTypes ต้องเป็น traffic/audit/security/incidents");
        }
        const existing = await prisma.legalHold.findMany({ where: { caseNo: body.caseNo } });
        const existingDays = existing.reduce((sum, h) => sum + Math.ceil((h.scopeEnd.getTime() - h.scopeStart.getTime()) / 86_400_000), 0);
        if (existingDays + days > 730) unprocessable("รวมระยะเวลาตามหมายเลขคดีเกิน 2 ปี");
        const hold = await prisma.legalHold.create({
          data: {
            caseNo: body.caseNo.trim(),
            title: body.title.trim(),
            agency: body.agency ?? null,
            letterRef: body.letterRef ?? null,
            scopeStart: start,
            scopeEnd: end,
            deviceId: body.deviceId ?? null,
            dataTypes: body.dataTypes,
            expiresAt: end,
            status: "pending",
            createdById: user.id,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "legal.hold.create",
          entityType: "legal_hold",
          entityId: hold.id,
          after: { caseNo: hold.caseNo, days, dataTypes: hold.dataTypes },
        });
        return { data: hold };
      },
      {
        body: t.Object({
          caseNo: t.String({ minLength: 1 }),
          title: t.String({ minLength: 1 }),
          agency: t.Optional(t.String()),
          letterRef: t.Optional(t.String()),
          scopeStart: t.String({ minLength: 1 }),
          scopeEnd: t.String({ minLength: 1 }),
          deviceId: t.Optional(t.String()),
          dataTypes: t.Array(t.String()),
        }),
      },
    )
    .post("/api/v1/legal/holds/:id/approve", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const hold = await prisma.legalHold.findUnique({ where: { id: params.id } });
      if (!hold) notFound("Legal Hold");
      if (hold.status !== "pending") conflict("Hold นี้ไม่ได้อยู่ในสถานะรออนุมัติ");
      if (hold.createdById === user.id) forbidden("ผู้ขอ Hold อนุมัติเองไม่ได้");
      const updated = await prisma.legalHold.update({
        where: { id: hold.id },
        data: { status: "active", approvedById: user.id, approvedAt: new Date() },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "legal.hold.approve",
        entityType: "legal_hold",
        entityId: hold.id,
        after: { status: updated.status },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/legal/holds/:id/release",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "legal.manage");
        const hold = await prisma.legalHold.findUnique({ where: { id: params.id } });
        if (!hold) notFound("Legal Hold");
        if (hold.status !== "active") conflict("Hold นี้ไม่ได้ใช้งานอยู่");
        const updated = await prisma.legalHold.update({
          where: { id: hold.id },
          data: { status: "released", releaseReason: body.reason ?? null },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "legal.hold.release",
          entityType: "legal_hold",
          entityId: hold.id,
          after: { reason: body.reason ?? null },
        });
        return { data: updated };
      },
      { body: t.Object({ reason: t.Optional(t.String()) }) },
    )
    .get("/api/v1/legal/disclosures", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const data = await prisma.disclosureRequest.findMany({ orderBy: { createdAt: "desc" } });
      return { data };
    })
    .post(
      "/api/v1/legal/disclosures",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "legal.manage");
        const start = new Date(body.scopeStart);
        const end = new Date(body.scopeEnd);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) badRequest("ช่วงเวลาไม่ถูกต้อง");
        if (body.holdId) {
          const hold = await prisma.legalHold.findUnique({ where: { id: body.holdId } });
          if (!hold) notFound("Legal Hold");
          if (hold.status !== "active") conflict("Legal Hold ยังไม่ได้รับอนุมัติ/ถูกปล่อยแล้ว");
        }
        const disclosure = await prisma.disclosureRequest.create({
          data: {
            caseNo: body.caseNo.trim(),
            agency: body.agency.trim(),
            requesterName: body.requesterName.trim(),
            letterRef: body.letterRef.trim(),
            holdId: body.holdId ?? null,
            scopeStart: start,
            scopeEnd: end,
            deviceId: body.deviceId ?? null,
            dataTypes: body.dataTypes,
            createdById: user.id,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "legal.disclosure.create",
          entityType: "disclosure_request",
          entityId: disclosure.id,
          after: { caseNo: disclosure.caseNo, agency: disclosure.agency },
        });
        return { data: disclosure };
      },
      {
        body: t.Object({
          caseNo: t.String({ minLength: 1 }),
          agency: t.String({ minLength: 1 }),
          requesterName: t.String({ minLength: 1 }),
          letterRef: t.String({ minLength: 1 }),
          holdId: t.Optional(t.String()),
          scopeStart: t.String({ minLength: 1 }),
          scopeEnd: t.String({ minLength: 1 }),
          deviceId: t.Optional(t.String()),
          dataTypes: t.Array(t.String()),
        }),
      },
    )
    .post("/api/v1/legal/disclosures/:id/approve", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const disclosure = await prisma.disclosureRequest.findUnique({ where: { id: params.id } });
      if (!disclosure) notFound("คำขอเปิดเผยข้อมูล");
      if (disclosure.status !== "pending") conflict("คำขอนี้ไม่ได้รออนุมัติ");
      if (disclosure.createdById === user.id) forbidden("ผู้ขอเปิดเผยข้อมูลอนุมัติเองไม่ได้");
      const updated = await prisma.disclosureRequest.update({
        where: { id: disclosure.id },
        data: { status: "approved", approvedById: user.id, approvedAt: new Date() },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "legal.disclosure.approve",
        entityType: "disclosure_request",
        entityId: disclosure.id,
        after: { status: updated.status },
      });
      return { data: updated };
    })
    .post("/api/v1/legal/disclosures/:id/reject", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const disclosure = await prisma.disclosureRequest.findUnique({ where: { id: params.id } });
      if (!disclosure) notFound("คำขอเปิดเผยข้อมูล");
      if (disclosure.status !== "pending") conflict("คำขอนี้ไม่ได้รออนุมัติ");
      const updated = await prisma.disclosureRequest.update({ where: { id: disclosure.id }, data: { status: "rejected" } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "legal.disclosure.reject",
        entityType: "disclosure_request",
        entityId: disclosure.id,
        after: { status: updated.status },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/legal/disclosures/:id/deliver",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "legal.manage");
        const disclosure = await prisma.disclosureRequest.findUnique({ where: { id: params.id } });
        if (!disclosure) notFound("คำขอเปิดเผยข้อมูล");
        if (disclosure.status !== "approved") conflict("ต้องอนุมัติก่อนส่งมอบ");
        const deliveredAt = new Date();
        const artifact = await buildDisclosureArtifact(disclosure, deliveredAt);
        const updated = await prisma.disclosureRequest.update({
          where: { id: disclosure.id },
          data: {
            status: "delivered",
            deliveredById: user.id,
            deliveredAt,
            recipientName: body.recipientName ?? disclosure.recipientName,
            fileHash: artifact.hash,
            rowCount: artifact.rowCount,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "legal.disclosure.deliver",
          entityType: "disclosure_request",
          entityId: disclosure.id,
          after: { rows: artifact.rowCount, fileHash: artifact.hash, recipient: updated.recipientName },
        });
        return { data: updated, content: artifact.content, contentType: artifact.contentType, ext: artifact.ext };
      },
      { body: t.Object({ recipientName: t.Optional(t.String()) }) },
    )
    .get("/api/v1/legal/disclosures/:id/export", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "legal.manage");
      const disclosure = await prisma.disclosureRequest.findUnique({ where: { id: params.id } });
      if (!disclosure) notFound("คำขอเปิดเผยข้อมูล");
      if (disclosure.status !== "delivered") conflict("ต้องส่งมอบก่อนดาวน์โหลด");
      const artifact = await buildDisclosureArtifact(disclosure, disclosure.deliveredAt ?? disclosure.createdAt);
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "legal.disclosure.export",
        entityType: "disclosure_request",
        entityId: disclosure.id,
        after: { rows: artifact.rowCount, fileHash: disclosure.fileHash },
      });
      return new Response(artifact.content, {
        headers: {
          "content-type": artifact.contentType,
          "content-disposition": `attachment; filename="disclosure-${disclosure.id.slice(0, 8)}.${artifact.ext}"`,
          "x-file-sha256": disclosure.fileHash ?? "",
        },
      });
    })

    /* ---------- traffic retention (เคารพ Legal Hold) ---------- */
    .post(
      "/internal/traffic/retention",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        const days = body?.days ?? 90;
        if (!Number.isInteger(days) || days < 1) badRequest("days ต้องมากกว่า 0");
        const cutoff = new Date();
        cutoff.setUTCHours(0, 0, 0, 0);
        cutoff.setUTCDate(cutoff.getUTCDate() - days);
        const oldRows = await prisma.trafficDaily.findMany({
          where: { date: { lt: cutoff } },
          include: { interface: { select: { deviceId: true } } },
        });
        const holds = await prisma.legalHold.findMany({ where: { status: "active", dataTypes: { has: "traffic" } } });
        const isProtected = (date: Date, deviceId: string) =>
          holds.some(
            (h) =>
              date >= h.scopeStart &&
              date <= h.scopeEnd &&
              (!h.deviceId || h.deviceId === deviceId),
          );
        const deletable = oldRows.filter((r) => !isProtected(r.date, r.interface.deviceId)).map((r) => r.id);
        const result = deletable.length > 0 ? await prisma.trafficDaily.deleteMany({ where: { id: { in: deletable } } }) : { count: 0 };
        await writeAudit({
          actorId: null,
          actorName: "Traffic Retention",
          actorIp: clientIp(request),
          action: "accounting.retention",
          entityType: "traffic_daily",
          entityId: null,
          after: { deleted: result.count, protected: oldRows.length - deletable.length, days },
        });
        return { data: { deleted: result.count, protected: oldRows.length - deletable.length, cutoff: cutoff.toISOString() } };
      },
      { body: t.Optional(t.Object({ days: t.Optional(t.Number()) })) },
    )

    /* ---------- integrations (SIEM/Wazuh read-only) ---------- */
    .get("/api/v1/integrations", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "audit.read");
      const data = await prisma.integration.findMany({ orderBy: { name: "asc" } });
      return { data: data.map((i) => ({ ...i, apiKey: i.apiKey ? "***" : null, password: i.password ? "***" : null })) };
    })
    .post(
      "/api/v1/integrations",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "settings.manage");
        if (!["siem", "wazuh"].includes(body.type)) badRequest("type ต้องเป็น siem/wazuh");
        const authMode = body.authMode ?? "bearer";
        if (!["bearer", "basic", "wazuh"].includes(authMode)) badRequest("authMode ต้องเป็น bearer/basic/wazuh");
        if (authMode !== "bearer" && !body.username) badRequest("ต้องระบุ username สำหรับ basic/wazuh");
        const apiKey = body.apiKey ? encryptSecret(body.apiKey) : null;
        const password = body.password ? encryptSecret(body.password) : null;
        const integration = await prisma.integration.upsert({
          where: { type_name: { type: body.type, name: body.name.trim() } },
          update: {
            baseUrl: body.baseUrl,
            authMode,
            username: body.username ?? null,
            ...(apiKey ? { apiKey } : {}),
            ...(password ? { password } : {}),
            enabled: body.enabled ?? true,
          },
          create: {
            type: body.type,
            name: body.name.trim(),
            baseUrl: body.baseUrl,
            authMode,
            username: body.username ?? null,
            apiKey,
            password,
            enabled: body.enabled ?? true,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "integration.upsert",
          entityType: "integration",
          entityId: integration.id,
          after: { type: integration.type, baseUrl: integration.baseUrl, enabled: integration.enabled, authMode },
        });
        return { data: { ...integration, apiKey: integration.apiKey ? "***" : null, password: integration.password ? "***" : null } };
      },
      {
        body: t.Object({
          name: t.String({ minLength: 1 }),
          type: t.String(),
          baseUrl: t.String({ minLength: 1 }),
          apiKey: t.Optional(t.String()),
          authMode: t.Optional(t.String()),
          username: t.Optional(t.String()),
          password: t.Optional(t.String()),
          enabled: t.Optional(t.Boolean()),
        }),
      },
    )
    .post("/api/v1/integrations/:id/sync", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.write");
      const integration = await prisma.integration.findUnique({ where: { id: params.id } });
      if (!integration) notFound("Integration");
      if (!integration.enabled) conflict("Integration ถูกปิดอยู่");
      const result = await syncIntegration(integration);
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "integration.sync",
        entityType: "integration",
        entityId: integration.id,
        after: { ...result },
      });
      return { data: result };
    })

    /* ---------- reports PDF / Excel ---------- */
    .get("/api/v1/reports/monthly/:month/export.xlsx", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.read");
      const report = await prisma.monthlyReport.findUnique({ where: { month: params.month } });
      if (!report) notFound("รายงาน");
      const content = report.content as { kpis?: Array<{ label: string; value: number | null; unit: string; target: string; pass: boolean | null; source: string }>; sections?: Record<string, unknown> };
      const wb = XLSX.utils.book_new();
      const kpiRows = [
        ["ตัวชี้วัด", "ค่า", "หน่วย", "เป้าหมาย", "สถานะ", "แหล่ง"],
        ...(content.kpis ?? []).map((k) => [k.label, k.value ?? "", k.unit, k.target, k.pass === null ? "n/a" : k.pass ? "ผ่าน" : "ไม่ผ่าน", k.source]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(kpiRows), "KPI");
      const summaryRows: Array<Array<string | number>> = [["หมวด", "รายละเอียด"]];
      for (const [section, value] of Object.entries(content.sections ?? {})) {
        if (section === "kpis") continue;
        summaryRows.push([section, JSON.stringify(value)]);
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), "Sections");
      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Uint8Array;
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.export.xlsx",
        entityType: "monthly_report",
        entityId: report.id,
        after: { month: params.month },
      });
      return new Response(toArrayBuffer(buf), {
        headers: {
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="report-${params.month}.xlsx"`,
        },
      });
    })
    .get("/api/v1/reports/monthly/:month/export.pdf", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "report.read");
      const report = await prisma.monthlyReport.findUnique({ where: { month: params.month } });
      if (!report) notFound("รายงาน");
      const content = report.content as {
        kpis?: Array<{ label: string; value: number | null; unit: string; target: string; pass: boolean | null }>;
        sections?: Record<string, Record<string, unknown>>;
        recommendations?: string;
        official?: { letterNo?: string; signerName?: string; position?: string };
      };
      const kpiRows = (content.kpis ?? [])
        .map(
          (k) =>
            `<tr><td>${escapeHtml(k.label)}</td><td>${k.value ?? "—"}</td><td>${escapeHtml(k.target)}</td><td>${k.pass === null ? "—" : k.pass ? "ผ่าน" : "ไม่ผ่าน"}</td></tr>`,
        )
        .join("");
      const body = `
        <h1>รายงานประจำเดือน ${escapeHtml(params.month)}</h1>
        <div class="muted">ระบบ MCRU-NMS · เลขที่หนังสือ ${escapeHtml(content.official?.letterNo ?? "—")} · ${new Date().toLocaleString("th-TH")}</div>
        <h2>ตัวชี้วัด 7 ตัว (ตาราง 4.7)</h2>
        <table><thead><tr><th>ตัวชี้วัด</th><th>ค่า</th><th>เป้าหมาย</th><th>สถานะ</th></tr></thead><tbody>${kpiRows}</tbody></table>
        <h2>สรุปภาพรวม</h2>
        <p>${escapeHtml(String(content.sections?.overview?.summary ?? ""))}</p>
        <h2>ข้อเสนอแนะ/แผน</h2>
        <p>${escapeHtml(content.recommendations ?? "—")}</p>
        <div style="margin-top:48px;text-align:center;">
          <p>ลงชื่อ ............................................................</p>
          <p>(${escapeHtml(content.official?.signerName ?? "............................................")})</p>
          <p>${escapeHtml(content.official?.position ?? "ตำแหน่ง ............................................")}</p>
        </div>
        <div class="muted">เอกสารนี้สร้างโดยอัตโนมัติ — ตรวจสอบและลงนามโดยผู้มีอำนาจ</div>`;
      const pdf = await htmlToPdf(reportHtml(`รายงานประจำเดือน ${params.month}`, body));
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "report.export.pdf",
        entityType: "monthly_report",
        entityId: report.id,
        after: { month: params.month },
      });
      return new Response(toArrayBuffer(pdf), {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="report-${params.month}.pdf"`,
        },
      });
    })

    /* ---------- user administration (Phase 5c) ---------- */
    .get("/api/v1/users", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      const data = await prisma.user.findMany({
        orderBy: { username: "asc" },
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          isActive: true,
          mfaEnabled: true,
          lastLoginAt: true,
          roles: { select: { role: { select: { code: true, nameTh: true } } } },
        },
      });
      return { data };
    })
    .get("/api/v1/roles", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      return { data: await prisma.role.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }) };
    })
    .post(
      "/api/v1/users",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        if (body.password.length < 10) badRequest("รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร");
        const roles = await prisma.role.findMany({ where: { code: { in: body.roles } } });
        if (roles.length !== body.roles.length) badRequest("มีบทบาทที่ไม่ถูกต้อง");
        try {
          const created = await prisma.user.create({
            data: {
              username: body.username.trim(),
              fullName: body.fullName.trim(),
              email: body.email?.trim() || null,
              passwordHash: await Bun.password.hash(body.password, { algorithm: "argon2id" }),
              roles: { create: roles.map((r) => ({ roleId: r.id })) },
            },
            select: { id: true, username: true, fullName: true, email: true, isActive: true, mfaEnabled: true },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "user.create",
            entityType: "user",
            entityId: created.id,
            after: { username: created.username, roles: roles.map((r) => r.code) },
          });
          return { data: created };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("username นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          username: t.String({ minLength: 3 }),
          fullName: t.String({ minLength: 1 }),
          email: t.Optional(t.String()),
          password: t.String({ minLength: 10 }),
          roles: t.Array(t.String()),
        }),
      },
    )
    .patch(
      "/api/v1/users/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        const target = await prisma.user.findUnique({
          where: { id: params.id },
          include: { roles: { include: { role: true } } },
        });
        if (!target) notFound("ผู้ใช้");
        if (target.id === user.id && body.isActive === false) badRequest("ปิดใช้งานบัญชีตนเองไม่ได้");
        const isSuper = target.roles.some((r) => r.role.code === "super_admin");
        if (isSuper && (body.isActive === false || (body.roles && !body.roles.includes("super_admin")))) {
          const others = await prisma.user.count({
            where: { isActive: true, id: { not: target.id }, roles: { some: { role: { code: "super_admin" } } } },
          });
          if (others === 0) conflict("ต้องมี super_admin ที่ใช้งานอย่างน้อย 1 คน");
        }
        const roles = body.roles ? await prisma.role.findMany({ where: { code: { in: body.roles } } }) : null;
        if (body.roles && roles && roles.length !== body.roles.length) badRequest("มีบทบาทที่ไม่ถูกต้อง");
        const updated = await prisma.user.update({
          where: { id: target.id },
          data: {
            ...(body.fullName !== undefined ? { fullName: body.fullName.trim() } : {}),
            ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
            ...(roles
              ? { roles: { deleteMany: {}, create: roles.map((r) => ({ roleId: r.id })) } }
              : {}),
          },
          select: { id: true, username: true, fullName: true, email: true, isActive: true, mfaEnabled: true },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "user.update",
          entityType: "user",
          entityId: target.id,
          before: { isActive: target.isActive, roles: target.roles.map((r) => r.role.code) },
          after: { isActive: updated.isActive, roles: roles?.map((r) => r.code) ?? target.roles.map((r) => r.role.code) },
        });
        return { data: updated };
      },
      {
        body: t.Object({
          fullName: t.Optional(t.String()),
          email: t.Optional(t.String()),
          isActive: t.Optional(t.Boolean()),
          roles: t.Optional(t.Array(t.String())),
        }),
      },
    )
    .post("/api/v1/users/:id/reset-mfa", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      const target = await prisma.user.findUnique({ where: { id: params.id } });
      if (!target) notFound("ผู้ใช้");
      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { mfaEnabled: false, mfaSecret: null },
        select: { id: true, username: true, mfaEnabled: true },
      });
      await prisma.session.deleteMany({ where: { userId: target.id } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "user.reset_mfa",
        entityType: "user",
        entityId: target.id,
        after: { mfaEnabled: false },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/users/:id/reset-password",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        const target = await prisma.user.findUnique({ where: { id: params.id } });
        if (!target) notFound("ผู้ใช้");
        if (body.password.length < 10) badRequest("รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร");
        await prisma.user.update({
          where: { id: target.id },
          data: { passwordHash: await Bun.password.hash(body.password, { algorithm: "argon2id" }) },
        });
        await prisma.session.deleteMany({ where: { userId: target.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "user.reset_password",
          entityType: "user",
          entityId: target.id,
        });
        return { ok: true };
      },
      { body: t.Object({ password: t.String({ minLength: 10 }) }) },
    )

    /* ---------- vulnerability / firewall review (Phase 5d) ---------- */
    .get(
      "/api/v1/security/vulnerabilities",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.read");
        const data = await prisma.vulnerability.findMany({
          where: {
            ...(query.status ? { status: query.status } : {}),
            ...(query.severity ? { severity: query.severity } : {}),
          },
          orderBy: [{ status: "asc" }, { severity: "asc" }, { createdAt: "desc" }],
          include: { device: { select: { name: true } } },
        });
        return { data };
      },
      { query: t.Object({ status: t.Optional(t.String()), severity: t.Optional(t.String()) }) },
    )
    .post(
      "/api/v1/security/vulnerabilities",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        if (!["critical", "high", "medium", "low"].includes(body.severity)) badRequest("severity ไม่ถูกต้อง");
        if (body.deviceId) {
          const device = await prisma.device.findUnique({ where: { id: body.deviceId } });
          if (!device) notFound("อุปกรณ์");
        }
        const vuln = await prisma.vulnerability.create({
          data: {
            title: body.title.trim(),
            severity: body.severity,
            deviceId: body.deviceId ?? null,
            cveId: body.cveId ?? null,
            cvss: body.cvss ?? null,
            affectedVersion: body.affectedVersion ?? null,
            fixedVersion: body.fixedVersion ?? null,
            source: body.source ?? "manual",
            dueAt: body.dueAt ? new Date(body.dueAt) : null,
            note: body.note ?? null,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "vulnerability.create",
          entityType: "vulnerability",
          entityId: vuln.id,
          after: { title: vuln.title, severity: vuln.severity, cveId: vuln.cveId },
        });
        return { data: vuln };
      },
      {
        body: t.Object({
          title: t.String({ minLength: 1 }),
          severity: t.String(),
          deviceId: t.Optional(t.String()),
          cveId: t.Optional(t.String()),
          cvss: t.Optional(t.Number()),
          affectedVersion: t.Optional(t.String()),
          fixedVersion: t.Optional(t.String()),
          dueAt: t.Optional(t.String()),
          note: t.Optional(t.String()),
          source: t.Optional(t.String()),
        }),
      },
    )
    .patch(
      "/api/v1/security/vulnerabilities/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        const current = await prisma.vulnerability.findUnique({ where: { id: params.id } });
        if (!current) notFound("ช่องโหว่");
        if (body.status && !["open", "mitigated", "accepted", "closed"].includes(body.status)) badRequest("status ไม่ถูกต้อง");
        const updated = await prisma.vulnerability.update({
          where: { id: current.id },
          data: {
            ...(body.status ? { status: body.status, resolvedAt: body.status === "closed" ? new Date() : null } : {}),
            ...(body.fixedVersion !== undefined ? { fixedVersion: body.fixedVersion } : {}),
            ...(body.note !== undefined ? { note: body.note } : {}),
            ...(body.dueAt !== undefined ? { dueAt: body.dueAt ? new Date(body.dueAt) : null } : {}),
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "vulnerability.update",
          entityType: "vulnerability",
          entityId: current.id,
          before: { status: current.status },
          after: { status: updated.status, fixedVersion: updated.fixedVersion },
        });
        return { data: updated };
      },
      { body: t.Object({ status: t.Optional(t.String()), fixedVersion: t.Optional(t.String()), note: t.Optional(t.String()), dueAt: t.Optional(t.String()) }) },
    )
    .get("/api/v1/security/firewall-reviews", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.read");
      const data = await prisma.firewallReview.findMany({ orderBy: [{ period: "desc" }, { createdAt: "desc" }], include: { device: { select: { name: true } } } });
      return { data };
    })
    .post(
      "/api/v1/security/firewall-reviews",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        if (!/^\d{4}-\d{2}$/.test(body.period)) badRequest("period ต้องเป็น YYYY-MM");
        if (body.unusedRules > body.totalRules) badRequest("unusedRules ต้องไม่เกิน totalRules");
        const review = await prisma.firewallReview.create({
          data: {
            period: body.period,
            deviceId: body.deviceId ?? null,
            reviewer: body.reviewer ?? user.fullName,
            totalRules: body.totalRules,
            unusedRules: body.unusedRules,
            findings: body.findings ?? undefined,
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "firewall.review.create",
          entityType: "firewall_review",
          entityId: review.id,
          after: { period: review.period, totalRules: review.totalRules, unusedRules: review.unusedRules },
        });
        return { data: review };
      },
      {
        body: t.Object({
          period: t.String({ minLength: 7, maxLength: 7 }),
          deviceId: t.Optional(t.String()),
          reviewer: t.Optional(t.String()),
          totalRules: t.Number(),
          unusedRules: t.Number(),
          findings: t.Optional(t.String()),
        }),
      },
    )
    .patch(
      "/api/v1/security/firewall-reviews/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "security.write");
        const review = await prisma.firewallReview.findUnique({ where: { id: params.id } });
        if (!review) notFound("Firewall review");
        if (review.status === "submitted") conflict("รีวิวนี้ส่งแล้ว แก้ไขไม่ได้");
        const updated = await prisma.firewallReview.update({
          where: { id: review.id },
          data: {
            ...(body.totalRules !== undefined ? { totalRules: body.totalRules } : {}),
            ...(body.unusedRules !== undefined ? { unusedRules: body.unusedRules } : {}),
            ...(body.findings !== undefined ? { findings: body.findings } : {}),
          },
        });
        return { data: updated };
      },
      { body: t.Object({ totalRules: t.Optional(t.Number()), unusedRules: t.Optional(t.Number()), findings: t.Optional(t.String()) }) },
    )
    .post("/api/v1/security/firewall-reviews/:id/submit", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.write");
      const review = await prisma.firewallReview.findUnique({ where: { id: params.id } });
      if (!review) notFound("Firewall review");
      if (review.status === "submitted") conflict("รีวิวนี้ส่งแล้ว");
      const updated = await prisma.firewallReview.update({
        where: { id: review.id },
        data: { status: "submitted", submittedAt: new Date() },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "firewall.review.submit",
        entityType: "firewall_review",
        entityId: review.id,
        after: { period: review.period, totalRules: updated.totalRules, unusedRules: updated.unusedRules },
      });
      return { data: updated };
    })

    .post("/api/v1/security/firewall-reviews/:id/rules", async ({ request, params, body }) => {
      const user = await requireUser(request);
      requirePermission(user, "security.write");
      const review = await prisma.firewallReview.findUnique({ where: { id: params.id } });
      if (!review) notFound("Firewall review");
      if (review.status === "submitted") conflict("รีวิวนี้ส่งแล้ว แก้ไขไม่ได้");
      const unused = body.rules.filter((r) => r.hits <= 0).length;
      const updated = await prisma.firewallReview.update({
        where: { id: review.id },
        data: {
          ruleStats: body.rules,
          totalRules: body.rules.length,
          unusedRules: unused,
          hitCountUpdatedAt: new Date(),
        },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "firewall.hitcount.import",
        entityType: "firewall_review",
        entityId: review.id,
        after: { rules: body.rules.length, unused },
      });
      return { data: updated };
    }, {
      body: t.Object({
        rules: t.Array(
          t.Object({ id: t.String({ minLength: 1 }), action: t.Optional(t.String()), hits: t.Number(), note: t.Optional(t.String()) }),
          { minItems: 1, maxItems: 1000 },
        ),
      }),
    })

    /* ---------- syslog auth failures (Phase 5e, SM-10) ---------- */
    .post(
      "/internal/security/auth-failures",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        const events = body?.events ?? [];
        if (!Array.isArray(events) || events.length === 0 || events.length > 500) badRequest("events ต้องมี 1–500 รายการ");
        try {
          const result = await ingestAuthFailures(events, {
            threshold: body?.threshold,
            windowSec: body?.windowSec,
            actorIp: clientIp(request),
          });
          return { data: result };
        } catch (e) {
          if (e instanceof Error && e.message.includes("sourceIp")) badRequest("sourceIp จำเป็น");
          throw e;
        }
      },
      {
        body: t.Object({
          events: t.Array(
            t.Object({
              sourceIp: t.String({ minLength: 3 }),
              username: t.Optional(t.String()),
              type: t.Optional(t.String()),
              device: t.Optional(t.String()),
              at: t.Optional(t.String()),
            }),
          ),
          windowSec: t.Optional(t.Number()),
          threshold: t.Optional(t.Number()),
        }),
      },
    )

    /* ---------- SNMP credential / snapshot / link metrics (Phase 2C) ---------- */
    .put(
      "/api/v1/devices/:id/snmp-credential",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const device = await prisma.device.findUnique({ where: { id: params.id } });
        if (!device) notFound("อุปกรณ์");
        const version = body.version ?? "v2c";
        if (!["v2c", "v3"].includes(version)) badRequest("version ต้องเป็น v2c/v3");
        const port = body.port ?? 161;
        if (!Number.isInteger(port) || port < 1 || port > 65535) badRequest("port ไม่ถูกต้อง");
        if (version === "v2c" && !body.community?.trim()) badRequest("community ต้องไม่ว่าง");
        if (version === "v3" && !body.username?.trim()) badRequest("v3 ต้องระบุ username");
        await prisma.device.update({
          where: { id: device.id },
          data: {
            snmpVersion: version,
            snmpPort: port,
            ...(version === "v2c"
              ? { snmpCommunityEnc: encryptSecret(body.community!.trim()), snmpUser: null, snmpAuthEnc: null, snmpPrivEnc: null, snmpSecurityLevel: null }
              : {
                  snmpCommunityEnc: null,
                  snmpUser: body.username!.trim(),
                  snmpAuthEnc: body.authKey ? encryptSecret(body.authKey) : null,
                  snmpPrivEnc: body.privKey ? encryptSecret(body.privKey) : null,
                  snmpSecurityLevel: body.securityLevel ?? (body.privKey ? "authPriv" : body.authKey ? "authNoPriv" : "noAuthNoPriv"),
                }),
          },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "device.snmp_credential.set",
          entityType: "device",
          entityId: device.id,
          after: { port, version, securityLevel: body.securityLevel ?? null },
        });
        return { data: { configured: true, port, version } };
      },
      {
        body: t.Object({
          version: t.Optional(t.String()),
          community: t.Optional(t.String()),
          username: t.Optional(t.String()),
          authKey: t.Optional(t.String()),
          privKey: t.Optional(t.String()),
          securityLevel: t.Optional(t.String()),
          port: t.Optional(t.Number()),
        }),
      },
    )
    .get("/api/v1/devices/:id/credential-history", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const device = await prisma.device.findUnique({ where: { id: params.id } });
      if (!device) notFound("อุปกรณ์");
      const rows = await prisma.auditLog.findMany({
        where: { entityType: "device", entityId: device.id, action: { startsWith: "device.snmp_credential." } },
        orderBy: { seq: "desc" },
        take: 20,
        select: { seq: true, action: true, actorName: true, createdAt: true, after: true },
      });
      return { data: rows.map((r) => ({ ...r, seq: r.seq.toString() })) };
    })
    .delete("/api/v1/devices/:id/snmp-credential", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      const device = await prisma.device.findUnique({ where: { id: params.id } });
      if (!device) notFound("อุปกรณ์");
      await prisma.device.update({
        where: { id: device.id },
        data: { snmpCommunityEnc: null, snmpUser: null, snmpAuthEnc: null, snmpPrivEnc: null, snmpSecurityLevel: null, snmpVersion: null },
      });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "device.snmp_credential.delete",
        entityType: "device",
        entityId: device.id,
      });
      return { data: { configured: false } };
    })
    .post(
      "/api/v1/topology/devices/:id/collect", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.write");
      try {
        const result = await collectSnmpDevice(params.id);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "discovery.snmp.collect",
          entityType: "device",
          entityId: params.id,
          after: { evidenceId: result.evidence.id, sysName: result.info.sysName },
        });
        return { data: { evidenceId: result.evidence.id, info: result.info } };
      } catch (e) {
        throw new ApiError(422, "SNMP_COLLECT_FAILED", e instanceof Error ? e.message : "SNMP collect ล้มเหลว");
      }
    })
    .post(
      "/api/v1/topology/views/:id/snapshot",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const snapshot = await createTopologySnapshot(params.id, body.reason ?? "manual", user.id);
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "topology.snapshot.create",
          entityType: "topology_snapshot",
          entityId: snapshot.id,
          after: { viewId: params.id, nodes: snapshot.nodeCount, links: snapshot.linkCount },
        });
        return { data: snapshot };
      },
      { body: t.Object({ reason: t.Optional(t.String()) }) },
    )
    .get("/api/v1/topology/views/:id/snapshots", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const data = await prisma.topologySnapshot.findMany({
        where: { viewId: params.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, viewId: true, reason: true, nodeCount: true, linkCount: true, createdAt: true, createdById: true },
      });
      return { data };
    })
    .post(
      "/api/v1/topology/snapshots/prune",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const days = body.days ?? 90;
        const keep = body.keep ?? 10;
        if (!Number.isInteger(days) || days < 1) badRequest("days ไม่ถูกต้อง");
        if (!Number.isInteger(keep) || keep < 1) badRequest("keep ไม่ถูกต้อง");
        const result = await pruneTopologySnapshots(days, Math.min(keep, 100));
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "topology.snapshot.prune",
          entityType: "topology_snapshot",
          entityId: null,
          after: { days, keep, deleted: result.deleted },
        });
        return { data: result };
      },
      { body: t.Object({ days: t.Optional(t.Number()), keep: t.Optional(t.Number()) }) },
    )
    .get("/api/v1/topology/snapshots/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const data = await prisma.topologySnapshot.findUnique({ where: { id: params.id } });
      if (!data) notFound("Snapshot");
      return { data };
    })
    .post(
      "/api/v1/topology/snapshots/:id/restore",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.write");
        const snapshot = await prisma.topologySnapshot.findUnique({ where: { id: params.id } });
        if (!snapshot) notFound("Snapshot");
        const mode = body?.mode === "replace" ? "replace" : "merge";
        type SnapNode = { id: string; deviceId?: string | null; kind?: string; label?: string | null; x: number; y: number; groupId?: string | null };
        type SnapLink = { id: string; sourceDeviceId: string; targetDeviceId: string; media: string; kind: string; verified?: boolean };
        const graph = snapshot.graphJson as { nodes?: SnapNode[]; links?: SnapLink[] };
        const snapshotNodes = graph.nodes ?? [];
        const snapshotLinks = graph.links ?? [];
        const [devices, groups, currentNodes] = await Promise.all([
          prisma.device.findMany({ select: { id: true } }),
          prisma.topologyGroup.findMany({ where: { viewId: snapshot.viewId }, select: { id: true } }),
          prisma.topologyNode.findMany({ where: { viewId: snapshot.viewId } }),
        ]);
        const deviceIds = new Set(devices.map((d) => d.id));
        const groupIds = new Set(groups.map((g) => g.id));
        const nodesById = new Map(currentNodes.map((n) => [n.id, n]));
        const nodesByDevice = new Map(currentNodes.filter((n) => n.deviceId).map((n) => [n.deviceId!, n]));
        let updatedNodes = 0;
        let createdNodes = 0;
        for (const node of snapshotNodes) {
          const existing = nodesById.get(node.id) ?? (node.deviceId ? nodesByDevice.get(node.deviceId) : undefined);
          const safeGroupId = node.groupId && groupIds.has(node.groupId) ? node.groupId : null;
          if (existing) {
            await prisma.topologyNode.update({
              where: { id: existing.id },
              data: { x: node.x, y: node.y, label: node.label ?? null, groupId: safeGroupId },
            });
            updatedNodes++;
          } else {
            const other = await prisma.topologyNode.findUnique({ where: { id: node.id } });
            if (other) continue;
            const safeDeviceId = node.deviceId && deviceIds.has(node.deviceId) ? node.deviceId : null;
            const created = await prisma.topologyNode.create({
              data: {
                id: node.id,
                viewId: snapshot.viewId,
                deviceId: safeDeviceId,
                kind: node.kind ?? "device",
                label: node.label ?? null,
                groupId: safeGroupId,
                x: node.x,
                y: node.y,
              },
            });
            nodesById.set(created.id, created);
            if (created.deviceId) nodesByDevice.set(created.deviceId, created);
            createdNodes++;
          }
        }

        const viewDeviceIds = [...nodesByDevice.keys()];
        const currentLinks = viewDeviceIds.length
          ? await prisma.topologyLink.findMany({ where: { sourceDeviceId: { in: viewDeviceIds }, targetDeviceId: { in: viewDeviceIds } } })
          : [];
        const linkIds = new Set(currentLinks.map((l) => l.id));
        const linkPairs = new Set(currentLinks.map((l) => `${l.sourceDeviceId}:${l.targetDeviceId}`));
        let restoredLinks = 0;
        let createdLinks = 0;
        for (const link of snapshotLinks) {
          if (!deviceIds.has(link.sourceDeviceId) || !deviceIds.has(link.targetDeviceId)) continue;
          const pair = `${link.sourceDeviceId}:${link.targetDeviceId}`;
          const existing = currentLinks.find((l) => l.id === link.id) ?? currentLinks.find((l) => `${l.sourceDeviceId}:${l.targetDeviceId}` === pair);
          if (existing) {
            if (!existing.verified && link.verified) {
              await prisma.topologyLink.update({ where: { id: existing.id }, data: { verified: true } });
            }
            restoredLinks++;
            continue;
          }
          if (linkIds.has(link.id) || linkPairs.has(pair)) continue;
          const other = await prisma.topologyLink.findUnique({ where: { id: link.id } });
          if (other) continue;
          const created = await prisma.topologyLink.create({
            data: {
              id: link.id,
              sourceDeviceId: link.sourceDeviceId,
              targetDeviceId: link.targetDeviceId,
              media: link.media as never,
              layer: "l2",
              kind: link.kind as never,
              status: "unknown",
              origin: "imported",
              verified: Boolean(link.verified),
            },
          });
          currentLinks.push(created);
          linkIds.add(created.id);
          linkPairs.add(pair);
          createdLinks++;
        }

        let deletedNodes = 0;
        let deletedLinks = 0;
        if (mode === "replace") {
          const keepNodeIds = snapshotNodes
            .map((n) => nodesById.get(n.id)?.id ?? (n.deviceId ? nodesByDevice.get(n.deviceId)?.id : undefined) ?? n.id)
            .filter(Boolean);
          const keepLinkIds = snapshotLinks.map((l) => l.id);
          const removedLinks = currentLinks.filter((l) => !keepLinkIds.includes(l.id)).map((l) => l.id);
          if (removedLinks.length > 0) {
            const result = await prisma.topologyLink.deleteMany({ where: { id: { in: removedLinks } } });
            deletedLinks = result.count;
          }
          const result = await prisma.topologyNode.deleteMany({
            where: { viewId: snapshot.viewId, id: { notIn: keepNodeIds } },
          });
          deletedNodes = result.count;
        }

        await prisma.topologyView.update({ where: { id: snapshot.viewId }, data: { version: { increment: 1 } } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "topology.snapshot.restore",
          entityType: "topology_snapshot",
          entityId: snapshot.id,
          after: { viewId: snapshot.viewId, mode, updatedNodes, createdNodes, restoredLinks, createdLinks, deletedNodes, deletedLinks },
        });
        return {
          data: {
            viewId: snapshot.viewId,
            mode,
            restored: updatedNodes,
            updatedNodes,
            createdNodes,
            restoredLinks,
            createdLinks,
            deletedNodes,
            deletedLinks,
          },
        };
      },
      { body: t.Optional(t.Object({ mode: t.Optional(t.String()) })) },
    )
    .get("/api/v1/topology/snapshots/:id/diff", async ({ request, params, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "topology.read");
        if (!query.against) badRequest("ต้องระบุ against snapshot id");
        const [left, right] = await Promise.all([
          prisma.topologySnapshot.findUnique({ where: { id: params.id } }),
          prisma.topologySnapshot.findUnique({ where: { id: query.against } }),
        ]);
        if (!left || !right) notFound("Snapshot");
        type SnapGraph = {
          nodes?: Array<{ id: string; label?: string | null; deviceId?: string | null }>;
          links?: Array<{ id: string; sourceDeviceId?: string; targetDeviceId?: string }>;
        };
        const graph = (s: typeof left) => s.graphJson as SnapGraph;
        const leftNodes = graph(left).nodes ?? [];
        const rightNodes = graph(right).nodes ?? [];
        const leftLinks = graph(left).links ?? [];
        const rightLinks = graph(right).links ?? [];
        const rightNodeIds = new Set(rightNodes.map((n) => n.id));
        const leftNodeIds = new Set(leftNodes.map((n) => n.id));
        const rightLinkIds = new Set(rightLinks.map((l) => l.id));
        const leftLinkIds = new Set(leftLinks.map((l) => l.id));
        const addedNodes = leftNodes.filter((n) => !rightNodeIds.has(n.id)).map((n) => ({ id: n.id, label: n.label ?? null, deviceId: n.deviceId ?? null }));
        const removedNodes = rightNodes.filter((n) => !leftNodeIds.has(n.id)).map((n) => ({ id: n.id, label: n.label ?? null, deviceId: n.deviceId ?? null }));
        const addedLinks = leftLinks.filter((l) => !rightLinkIds.has(l.id)).map((l) => ({ id: l.id, sourceDeviceId: l.sourceDeviceId ?? null, targetDeviceId: l.targetDeviceId ?? null }));
        const removedLinks = rightLinks.filter((l) => !leftLinkIds.has(l.id)).map((l) => ({ id: l.id, sourceDeviceId: l.sourceDeviceId ?? null, targetDeviceId: l.targetDeviceId ?? null }));
        return {
          data: {
            from: right.id,
            to: left.id,
            nodes: { added: addedNodes, removed: removedNodes },
            links: { added: addedLinks, removed: removedLinks },
            summary: {
              nodesAdded: addedNodes.length,
              nodesRemoved: removedNodes.length,
              linksAdded: addedLinks.length,
              linksRemoved: removedLinks.length,
            },
          },
        };
      },
      { query: t.Object({ against: t.Optional(t.String()) }) },
    )
    .get("/api/v1/topology/links/:id/metrics", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "topology.read");
      const link = await prisma.topologyLink.findUnique({
        where: { id: params.id },
        include: { sourceDevice: { select: { mgmtIp: true } }, sourceInterface: { select: { ifName: true, ifHighSpeedMbps: true } } },
      });
      if (!link) notFound("ลิงก์");
      const provider = providerName();
      if (provider === "simulated") {
        return { data: { dataOrigin: "simulated", points: simulatedLinkSeries(link.id, 48, Date.now(), 1_800_000), note: "ข้อมูลจำลอง — ยังไม่เชื่อม Prometheus" } };
      }
      if (provider === "prometheus" && config.prometheusUrl && link.sourceInterface) {
        const points = await prometheusUtilization(
          config.prometheusUrl,
          link.sourceDevice.mgmtIp,
          link.sourceInterface.ifName,
          link.sourceInterface.ifHighSpeedMbps ?? 1000,
          1440,
          300,
        );
        return {
          data: {
            dataOrigin: "prometheus",
            points,
            note: points ? null : "Prometheus ไม่มีข้อมูล interface นี้",
          },
        };
      }
      return { data: { dataOrigin: "none", points: null, note: "ไม่มี metrics provider/mapping" } };
    })

    /* ---------- dashboard ---------- */
    .get("/api/v1/dashboard/summary", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "dashboard.read");
      const [deviceTotal, deviceVerified, deviceSimulated, byType, incidentOpen, alertOpen, alertCritical, alertHigh, latestIncidents, latestAlerts] =
        await Promise.all([
          prisma.device.count(),
          prisma.device.count({ where: { status: "verified" } }),
          prisma.device.count({ where: { origin: "simulated" } }),
          prisma.device.groupBy({ by: ["type"], _count: { _all: true } }),
          prisma.incident.count({ where: { status: { notIn: ["closed", "cancelled"] } } }),
          prisma.alert.count({ where: { state: { not: "closed" } } }),
          prisma.alert.count({ where: { state: { not: "closed" }, severity: "critical" } }),
          prisma.alert.count({ where: { state: { not: "closed" }, severity: "high" } }),
          prisma.incident.findMany({
            where: { status: { notIn: ["closed", "cancelled"] } },
            orderBy: { startedAt: "desc" },
            take: 5,
            include: { device: { select: { name: true } } },
          }),
          prisma.alert.findMany({
            where: { state: { not: "closed" } },
            orderBy: { startedAt: "desc" },
            take: 5,
            include: { device: { select: { name: true } } },
          }),
        ]);

      return {
        generatedAt: new Date().toISOString(),
        dataOrigins: config.dataOrigins,
        devices: {
          total: deviceTotal,
          verified: deviceVerified,
          simulated: deviceSimulated,
          online: null,
          offline: null,
          warning: null,
          note: "สถานะออนไลน์/ออฟไลน์จะแสดงเมื่อเชื่อม Collector (Prometheus) — P4b",
          byType: byType.map((g) => ({ type: g.type, count: g._count._all })),
        },
        incidents: { open: incidentOpen, latest: latestIncidents },
        alerts: { open: alertOpen, critical: alertCritical, high: alertHigh, latest: latestAlerts },
        availability: null,
        mttrMinutes: null,
        detectedByNmsPct: null,
        integrations: { prometheus: false, siem: false, auth: false, wlc: false },
      };
    })

    /* ---------- internal: Email outbox ---------- */
    .post(
      "/internal/email/process",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) {
          throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        }
        const limit = body?.limit ?? 20;
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) badRequest("limit ต้องเป็น 1–100");
        const result = await processEmailOutbox(limit);
        await writeAudit({
          actorId: null,
          actorName: "Email Worker",
          actorIp: clientIp(request),
          action: "email.process",
          entityType: "email_outbox",
          entityId: null,
          after: { ...result },
        });
        return { data: result };
      },
      { body: t.Optional(t.Object({ limit: t.Optional(t.Number()) })) },
    )

    /* ---------- internal: Config retention ---------- */
    .post(
      "/internal/config/retention",
      async ({ request, body }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) {
          throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        }
        const days = body?.days ?? Number(process.env.CONFIG_RETENTION_DAYS ?? 365);
        const keepLatest = body?.keepLatest ?? Number(process.env.CONFIG_RETENTION_KEEP ?? 5);
        if (!Number.isFinite(days) || days < 1) badRequest("days ต้องมากกว่า 0");
        if (!Number.isInteger(keepLatest) || keepLatest < 1) badRequest("keepLatest ต้องเป็นจำนวนเต็ม ≥ 1");
        const result = await pruneConfigBackups(days, keepLatest);
        await writeAudit({
          actorId: null,
          actorName: "Config Retention",
          actorIp: clientIp(request),
          action: "config.retention",
          entityType: "config_backup",
          entityId: null,
          after: { deleted: result.deleted, kept: result.kept, days, keepLatest },
        });
        return { data: result };
      },
      { body: t.Optional(t.Object({ days: t.Optional(t.Number()), keepLatest: t.Optional(t.Number()) })) },
    )

    /* ---------- internal: Oxidized config capture ---------- */    .post(
      "/internal/configs/:deviceId",
      async ({ request, params, body, set }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (auth !== `Bearer ${config.internalToken}`) {
          throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
        }
        const device = await prisma.device.findUnique({ where: { id: params.deviceId } });
        if (!device) notFound("อุปกรณ์");
        if (!body.filename.trim()) badRequest("ต้องระบุชื่อไฟล์");
        if (body.filename.length > 200) badRequest("ชื่อไฟล์ยาวเกิน 200 ตัวอักษร");
        if (body.content.length === 0) badRequest("เนื้อหาคอนฟิกว่าง");
        if (body.content.length > 200_000) badRequest("คอนฟิกใหญ่เกิน 200,000 ตัวอักษร");
        const sha256 = createHash("sha256").update(body.content, "utf8").digest("hex");
        let git: { commit: string; path: string; pushed: boolean | null; remote: string | null; pushError: string | null };
        try {
          git = captureConfigToGit(device.name, body.filename.trim(), body.content, config.gitRemote, config.gitBranch, {
            retry: config.gitRetry,
            delayMs: config.gitRetryDelayMs,
          });
        } catch (e) {
          set.status = 503;
          return { title: "บันทึกคอนฟิกลง Git ล้มเหลว", detail: e instanceof Error ? e.message : String(e) };
        }
        const backup = await prisma.configBackup.create({
          data: {
            deviceId: device.id,
            filename: body.filename.trim(),
            content: sealConfig(body.content),
            sha256,
            gitCommit: git.commit,
            gitRemote: git.remote,
            gitPushed: git.pushed,
            source: "oxidized",
            createdById: null,
          },
          select: { id: true, deviceId: true, filename: true, sha256: true, gitCommit: true, gitRemote: true, gitPushed: true, capturedAt: true },
        });
        await writeAudit({
          actorId: null,
          actorName: "Oxidized",
          actorIp: clientIp(request),
          action: "config.capture",
          entityType: "config_backup",
          entityId: backup.id,
          after: { device: device.name, sha256, gitCommit: git.commit, path: git.path },
        });
        publish("config.captured", { device: device.name, backupId: backup.id });
        return { data: backup };
      },
      {
        body: t.Object({
          filename: t.String({ minLength: 1 }),
          content: t.String({ minLength: 1 }),
        }),
      },
    )

    /* ---------- internal: Alertmanager webhook ---------- */
    .post("/internal/alerts", async ({ request, body }) => {
      const auth = request.headers.get("authorization") ?? "";
      if (auth !== `Bearer ${config.internalToken}`) {
        throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
      }
      const payload = body as { alerts?: Array<{ fingerprint?: string; status?: string; labels?: Record<string, string>; annotations?: Record<string, string>; startsAt?: string; value?: string }> };
      const items = payload.alerts ?? [];
      let created = 0;
      let updated = 0;
      let resolved = 0;
      let suppressed = 0;
      for (const item of items) {
        const labels = item.labels ?? {};
        const fingerprint = item.fingerprint ?? sha256(JSON.stringify(labels));
        const severity = (labels.severity as Severity) ?? "high";
        if (item.status === "resolved") {
          const closed = await prisma.alert.updateMany({
            where: { fingerprint, state: { not: "closed" } },
            data: { state: "closed", closedAt: new Date() },
          });
          resolved += closed.count;
          continue;
        }
        const device = labels.instance ? await prisma.device.findFirst({ where: { mgmtIp: labels.instance } }) : null;
        const message = item.annotations?.summary ?? item.annotations?.description ?? labels.alertname ?? "แจ้งเตือนจาก Prometheus";
        const value = item.value ? Number(item.value) : null;
        let suppressedReason: string | null = null;
        const now = new Date();
        const window = await prisma.maintenanceWindow.findFirst({
          where: {
            startsAt: { lte: now },
            endsAt: { gte: now },
            OR: [{ scopeType: "global" }, ...(device ? [{ deviceId: device.id }] : [])],
          },
        });
        if (window) {
          suppressedReason = `อยู่ในช่วง Maintenance Window: ${window.title}`;
        } else if (device?.parentId) {
          const parent = await prisma.device.findUnique({ where: { id: device.parentId }, select: { name: true } });
          const parentAlert = await prisma.alert.findFirst({
            where: { deviceId: device.parentId, state: { not: "closed" } },
            orderBy: { startedAt: "desc" },
          });
          if (parentAlert) {
            suppressedReason = `ระงับเพราะอุปกรณ์แม่ ${parent?.name ?? ""} มีการแจ้งเตือนอยู่`;
          }
        }
        const existing = await prisma.alert.findFirst({ where: { fingerprint, state: { not: "closed" } } });
        if (existing) {
          await prisma.alert.update({
            where: { id: existing.id },
            data: { value, message, severity },
          });
          updated++;
        } else {
          await prisma.alert.create({
            data: {
              fingerprint,
              severity,
              state: suppressedReason ? "suppressed" : "open",
              suppressedReason,
              value,
              message,
              deviceId: device?.id ?? null,
              startedAt: item.startsAt ? new Date(item.startsAt) : new Date(),
            },
          });
          if (suppressedReason) suppressed++;
          else created++;
        }
      }
      await writeAudit({
        actorName: "alertmanager",
        action: "alerts.ingest",
        entityType: "alert",
        after: { created, updated, resolved, suppressed, total: items.length },
      });
      publish("alerts.ingested", { created, updated, resolved, suppressed, total: items.length });
      return { created, updated, resolved, suppressed, total: items.length };
    })

    /* ---------- admin ---------- */
    .get(
      "/api/v1/admin/audit",
      async ({ request, query }) => {
        const user = await requireUser(request);
        requirePermission(user, "audit.read");
        const { page, pageSize, skip, take } = pageParams(query);
        const [total, rows] = await Promise.all([
          prisma.auditLog.count(),
          prisma.auditLog.findMany({ orderBy: { seq: "desc" }, skip, take }),
        ]);
        return {
          data: rows.map((r) => ({ ...r, seq: r.seq.toString() })),
          meta: meta(total, page, pageSize),
        };
      },
      { query: t.Object({ page: t.Optional(t.String()), pageSize: t.Optional(t.String()) }) },
    )
    .post("/api/v1/admin/audit/verify", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "audit.verify");
      return await verifyAuditChain();
    });
}

export const app = createApp();
export type App = typeof app;
