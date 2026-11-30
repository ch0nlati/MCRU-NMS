import { createHash } from "node:crypto";
import { prisma } from "@mcru/db";

export type DisclosureScope = {
  caseNo: string;
  agency: string;
  requesterName: string;
  letterRef: string;
  scopeStart: Date;
  scopeEnd: Date;
  deviceId: string | null;
  dataTypes: string[];
};

function csv(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** สร้างไฟล์ส่งมอบ: traffic อย่างเดียว = CSV, หลายประเภท = JSON (มีทุก section) */
export async function buildDisclosureArtifact(scope: DisclosureScope, generatedAt: Date) {
  const types = new Set(scope.dataTypes);
  const traffic =
    types.has("traffic")
      ? await prisma.trafficDaily.findMany({
          where: {
            date: { gte: scope.scopeStart, lte: scope.scopeEnd },
            ...(scope.deviceId ? { interface: { deviceId: scope.deviceId } } : {}),
          },
          include: { interface: { include: { device: { select: { name: true } } } } },
          orderBy: [{ date: "asc" }, { interfaceId: "asc" }],
        })
      : [];
  const incidents =
    types.has("incidents")
      ? await prisma.incident.findMany({
          where: { startedAt: { gte: scope.scopeStart, lte: scope.scopeEnd }, ...(scope.deviceId ? { deviceId: scope.deviceId } : {}) },
          select: { no: true, severity: true, status: true, symptom: true, startedAt: true, closedAt: true, deviceId: true },
          orderBy: { startedAt: "asc" },
        })
      : [];
  const security =
    types.has("security")
      ? await prisma.securityEvent.findMany({
          where: { createdAt: { gte: scope.scopeStart, lte: scope.scopeEnd } },
          select: { title: true, severity: true, source: true, status: true, stage: true, flagsLegal: true, flagsPdpa: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        })
      : [];
  const audit =
    types.has("audit")
      ? await prisma.auditLog.findMany({
          where: { createdAt: { gte: scope.scopeStart, lte: scope.scopeEnd } },
          select: { seq: true, action: true, actorName: true, entityType: true, entityId: true, createdAt: true },
          orderBy: { seq: "asc" },
          take: 5000,
        })
      : [];

  const trafficRows = traffic.map((r) => ({
    date: r.date.toISOString().slice(0, 10),
    device: r.interface.device.name,
    ifName: r.interface.ifName,
    inBytes: r.inBytes.toString(),
    outBytes: r.outBytes.toString(),
    source: r.source,
  }));

  if (types.size === 1 && types.has("traffic")) {
    const lines = ["date,device,ifName,inBytes,outBytes,source"];
    for (const r of trafficRows) lines.push([r.date, r.device, r.ifName, r.inBytes, r.outBytes, r.source].map(csv).join(","));
    const content = `\uFEFF${lines.join("\r\n")}`;
    return {
      content,
      contentType: "text/csv; charset=utf-8",
      ext: "csv",
      rowCount: trafficRows.length,
      hash: createHash("sha256").update(content).digest("hex"),
    };
  }

  const bundle = {
    case: {
      caseNo: scope.caseNo,
      agency: scope.agency,
      requesterName: scope.requesterName,
      letterRef: scope.letterRef,
      scopeStart: scope.scopeStart.toISOString(),
      scopeEnd: scope.scopeEnd.toISOString(),
      deviceId: scope.deviceId,
      dataTypes: scope.dataTypes,
    },
    generatedAt: generatedAt.toISOString(),
    traffic: trafficRows,
    incidents: incidents.map((i) => ({
      no: i.no,
      severity: i.severity,
      status: i.status,
      symptom: i.symptom,
      startedAt: i.startedAt.toISOString(),
      closedAt: i.closedAt?.toISOString() ?? null,
      deviceId: i.deviceId,
    })),
    security: security.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
    audit: audit.map((a) => ({ seq: a.seq.toString(), action: a.action, actorName: a.actorName, entityType: a.entityType, entityId: a.entityId, createdAt: a.createdAt.toISOString() })),
  };
  const content = JSON.stringify(bundle, null, 2);
  return {
    content,
    contentType: "application/json; charset=utf-8",
    ext: "json",
    rowCount: trafficRows.length + incidents.length + security.length + audit.length,
    hash: createHash("sha256").update(content).digest("hex"),
  };
}
