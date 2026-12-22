import { isIP } from "node:net";
import { Elysia, t } from "elysia";
import { Prisma, prisma } from "@mcru/db";
import * as XLSX from "xlsx";
import { requirePermission, requireUser } from "../auth.ts";
import { writeAudit } from "../audit.ts";
import { badRequest, conflict, forbidden, notFound } from "../errors.ts";
import { clientIp } from "../helpers.ts";
import { htmlToPdf, reportHtml } from "../pdf.ts";

const PAGE_SIZE_MAX = 100;
const SORT_FIELDS = new Set(["name", "type", "ip", "status", "source", "location", "gps", "updatedAt"]);

function isIpAddress(value: string): boolean {
  return isIP(value) === 4 || isIP(value) === 6;
}

function parseId(value: string): bigint {
  if (!/^\d+$/.test(value)) badRequest("id ต้องเป็นตัวเลข");
  return BigInt(value);
}

function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

type EquipmentRow = Prisma.EquipmentGetPayload<{ include: typeof include }>;

function parseGps(latitudeInput: string | undefined, longitudeInput: string | undefined): { latitude: number | null; longitude: number | null } {
  const latitudeText = (latitudeInput ?? "").trim();
  const longitudeText = (longitudeInput ?? "").trim();
  if (!latitudeText && !longitudeText) return { latitude: null, longitude: null };
  if (!latitudeText || !longitudeText) badRequest("ต้องระบุ latitude และ longitude พร้อมกัน");
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) badRequest("latitude ต้องเป็นตัวเลขระหว่าง -90 ถึง 90");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) badRequest("longitude ต้องเป็นตัวเลขระหว่าง -180 ถึง 180");
  return { latitude, longitude };
}

function toItem(row: EquipmentRow) {
  return {
    id: row.id.toString(),
    deviceName: row.deviceName,
    deviceType: row.deviceType.code,
    deviceTypeName: row.deviceType.nameTh,
    ipAddress: row.ipAddress,
    status: row.status.code,
    statusName: row.status.nameTh,
    source: row.source.code,
    sourceName: row.source.nameTh,
    location: row.location?.name ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    description: row.description,
    model: row.model,
    serialNumber: row.serialNumber,
    firmwareVersion: row.firmwareVersion,
    vlanId: row.vlanId,
    portInfo: row.portInfo,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    isDemo: row.source.code === "simulated",
  };
}

const include = {
  deviceType: { select: { code: true, nameTh: true } },
  status: { select: { code: true, nameTh: true } },
  source: { select: { code: true, nameTh: true } },
  location: { select: { name: true } },
} as const;

async function resolveLookups(input: {
  deviceType?: string;
  status?: string;
  source?: string;
}): Promise<{ deviceTypeId: bigint; statusId: bigint; sourceId: bigint }> {
  const [deviceType, status, source] = await Promise.all([
    prisma.equipmentType.findUnique({ where: { code: input.deviceType ?? "" } }),
    prisma.equipmentStatus.findUnique({ where: { code: input.status ?? "manual" } }),
    prisma.dataSource.findUnique({ where: { code: input.source ?? "manual" } }),
  ]);
  if (!input.deviceType || !deviceType) badRequest(`deviceType ไม่ถูกต้อง: ${input.deviceType ?? ""}`);
  if (!status) badRequest(`status ไม่ถูกต้อง: ${input.status ?? "manual"}`);
  if (!source) badRequest(`source ไม่ถูกต้อง: ${input.source ?? "manual"}`);
  return { deviceTypeId: deviceType!.id, statusId: status!.id, sourceId: source!.id };
}

async function resolveLocation(nameInput: string | null | undefined): Promise<bigint | null> {
  const name = (nameInput ?? "").trim();
  if (!name) return null;
  const location = await prisma.location.upsert({
    where: { name },
    update: {},
    create: { name },
  });
  return location.id;
}

function whereFilter(query: {
  q?: string;
  type?: string;
  status?: string;
  source?: string;
  location?: string;
}): Prisma.EquipmentWhereInput {
  return {
    deletedAt: null,
    ...(query.q
      ? {
          OR: [
            { deviceName: { contains: query.q, mode: "insensitive" } },
            { ipAddress: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.type ? { deviceType: { code: query.type } } : {}),
    ...(query.status ? { status: { code: query.status } } : {}),
    ...(query.source ? { source: { code: query.source } } : {}),
    ...(query.location ? { location: { name: { contains: query.location, mode: "insensitive" } } } : {}),
  };
}

function parseBase64(value: string): Buffer {
  return Buffer.from(value.replace(/^data:[^;]+;base64,/, ""), "base64");
}

function importRowsFromBody(body: { csv?: string; filename?: string; contentBase64?: string }): string[][] {
  if (body.csv?.trim()) return parseCsv(body.csv);
  if (body.contentBase64) {
    const buf = parseBase64(body.contentBase64);
    if (body.filename?.toLowerCase().endsWith(".xlsx") || buf.subarray(0, 2).toString() === "PK") {
      const wb = XLSX.read(buf, { type: "buffer" });
      const sheet = wb.Sheets[wb.SheetNames[0]!]!;
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const keys = Object.keys(json[0] ?? {});
      return [keys, ...json.map((r) => keys.map((k) => String(r[k] ?? "")))];
    }
    return parseCsv(buf.toString("utf8"));
  }
  badRequest("ต้องส่ง csv หรือ contentBase64");
}

export function equipmentRoutes() {
  return new Elysia({ name: "equipment-routes" })
    .get("/api/equipment/types", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const rows = await prisma.equipmentType.findMany({ orderBy: [{ sortOrder: "asc" }, { code: "asc" }] });
      return { data: rows.map((r) => ({ id: r.id.toString(), code: r.code, nameTh: r.nameTh, sortOrder: r.sortOrder })) };
    })
    .get("/api/equipment/statuses", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const rows = await prisma.equipmentStatus.findMany({ orderBy: { id: "asc" } });
      return { data: rows.map((r) => ({ id: r.id.toString(), code: r.code, nameTh: r.nameTh })) };
    })
    .get("/api/equipment/sources", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const rows = await prisma.dataSource.findMany({ orderBy: { id: "asc" } });
      return { data: rows.map((r) => ({ id: r.id.toString(), code: r.code, nameTh: r.nameTh })) };
    })
    .get("/api/equipment/locations", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const rows = await prisma.location.findMany({ orderBy: { name: "asc" } });
      return { data: rows.map((r) => ({ id: r.id.toString(), name: r.name, building: r.building, floor: r.floor })) };
    })
    .get("/api/equipment/statistics", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const active = { deletedAt: null } as const;
      const [total, verified, pending, simulated, byType, byStatus, bySource] = await Promise.all([
        prisma.equipment.count({ where: active }),
        prisma.equipment.count({ where: { ...active, status: { code: "verified" } } }),
        prisma.equipment.count({ where: { ...active, status: { code: "pending" } } }),
        prisma.equipment.count({ where: { ...active, source: { code: "simulated" } } }),
        prisma.equipment.groupBy({ by: ["deviceTypeId"], where: active, _count: { _all: true } }),
        prisma.equipment.groupBy({ by: ["statusId"], where: active, _count: { _all: true } }),
        prisma.equipment.groupBy({ by: ["sourceId"], where: active, _count: { _all: true } }),
      ]);
      const [types, statuses, sources] = await Promise.all([
        prisma.equipmentType.findMany(),
        prisma.equipmentStatus.findMany(),
        prisma.dataSource.findMany(),
      ]);
      const typeMap = new Map(types.map((r) => [r.id.toString(), r]));
      const statusMap = new Map(statuses.map((r) => [r.id.toString(), r]));
      const sourceMap = new Map(sources.map((r) => [r.id.toString(), r]));
      const codeCount = (groupId: bigint, map: Map<string, { code: string; nameTh: string }>) => {
        const row = map.get(groupId.toString());
        return { code: row?.code ?? "unknown", nameTh: row?.nameTh ?? "ไม่ทราบ" };
      };
      return {
        data: {
          total,
          switches: byType
            .filter((r) => ["core_switch", "distribution_switch", "access_switch"].includes(typeMap.get(r.deviceTypeId.toString())?.code ?? ""))
            .reduce((sum, r) => sum + r._count._all, 0),
          firewalls: byType.filter((r) => typeMap.get(r.deviceTypeId.toString())?.code === "firewall").reduce((s, r) => s + r._count._all, 0),
          accessPoints: byType.filter((r) => typeMap.get(r.deviceTypeId.toString())?.code === "access_point").reduce((s, r) => s + r._count._all, 0),
          servers: byType.filter((r) => typeMap.get(r.deviceTypeId.toString())?.code === "server").reduce((s, r) => s + r._count._all, 0),
          verified,
          pending,
          simulated,
          byType: byType.map((r) => ({ ...codeCount(r.deviceTypeId, typeMap), count: r._count._all })),
          byStatus: byStatus.map((r) => ({ ...codeCount(r.statusId, statusMap), count: r._count._all })),
          bySource: bySource.map((r) => ({ ...codeCount(r.sourceId, sourceMap), count: r._count._all })),
        },
      };
    })
    .get("/api/equipment/export", async ({ request, query, set }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const format = query.format ?? "csv";
      if (!["csv", "xlsx", "pdf"].includes(format)) badRequest("format ต้องเป็น csv, xlsx หรือ pdf");
      const rows = await prisma.equipment.findMany({
        where: whereFilter(query),
        include,
        orderBy: { deviceName: "asc" },
      });
      const items = rows.map(toItem);
      const flat = items.map((r) => ({
        device_name: r.deviceName,
        device_type: r.deviceType,
        device_type_name: r.deviceTypeName,
        ip_address: r.ipAddress,
        status: r.status,
        status_name: r.statusName,
        source: r.source,
        source_name: r.sourceName,
        location: r.location ?? "",
        latitude: r.latitude ?? "",
        longitude: r.longitude ?? "",
        description: r.description ?? "",
        updated_at: r.updatedAt.toISOString(),
      }));
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "equipment.export",
        entityType: "equipment",
        entityId: null,
        after: { format, count: flat.length },
      });
      if (format === "csv") {
        set.headers["content-type"] = "text/csv; charset=utf-8";
        set.headers["content-disposition"] = 'attachment; filename="equipment.csv"';
        const header = ["device_name", "device_type", "device_type_name", "ip_address", "status", "status_name", "source", "source_name", "location", "latitude", "longitude", "description", "updated_at"];
        return "\uFEFF" + [header, ...flat.map((r) => header.map((h) => (r as Record<string, unknown>)[h] ?? ""))].map((r) => r.map(csvCell).join(",")).join("\n");
      }
      if (format === "xlsx") {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat), "equipment");
        const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
        set.headers["content-type"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        set.headers["content-disposition"] = 'attachment; filename="equipment.xlsx"';
        const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
        return new Response(ab, { headers: { "content-type": set.headers["content-type"]!, "content-disposition": set.headers["content-disposition"]! } });
      }
      const body = `<h1>ทะเบียนอุปกรณ์เครือข่าย</h1><p class="muted">${flat.length} รายการ</p><table><thead><tr><th>ชื่อ</th><th>ประเภท</th><th>IP</th><th>สถานะ</th><th>แหล่งข้อมูล</th><th>ตำแหน่ง GPS</th></tr></thead><tbody>${flat
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r.device_name)}</td><td>${escapeHtml(r.device_type_name)}</td><td>${escapeHtml(r.ip_address)}</td><td>${escapeHtml(r.status_name)}</td><td>${escapeHtml(r.source_name)}</td><td>${escapeHtml(r.latitude !== "" && r.longitude !== "" ? `${r.latitude}, ${r.longitude}` : "ยังไม่ระบุ")}</td></tr>`,
        )
        .join("")}</tbody></table>`;
      const pdf = await htmlToPdf(reportHtml("ทะเบียนอุปกรณ์เครือข่าย", body));
      const pdfAb = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
      return new Response(pdfAb, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'attachment; filename="equipment.pdf"',
        },
      });
    })
    .get("/api/equipment", async ({ request, query }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const page = Math.max(1, Number(query.page ?? 1) || 1);
      const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, Number(query.pageSize ?? 20) || 20));
      const sortBy = SORT_FIELDS.has(query.sortBy ?? "") ? (query.sortBy as string) : "updatedAt";
      const sortDir = query.sortDir === "asc" ? "asc" : "desc";
      const where = whereFilter(query);
      const direction: Prisma.SortOrder = sortDir;
      const orderBy: Prisma.EquipmentOrderByWithRelationInput =
        sortBy === "updatedAt" ? { updatedAt: direction } :
        sortBy === "name" ? { deviceName: direction } :
        sortBy === "ip" ? { ipAddress: direction } :
        sortBy === "type" ? { deviceType: { code: direction } } :
        sortBy === "status" ? { status: { code: direction } } :
        sortBy === "source" ? { source: { code: direction } } :
        sortBy === "gps" ? { latitude: direction } :
        { location: { name: direction } };
      const [total, rows] = await Promise.all([
        prisma.equipment.count({ where }),
        prisma.equipment.findMany({ where, include, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      ]);
      return { data: rows.map(toItem), meta: { total, page, pageSize, totalPages: Math.ceil(total / pageSize) } };
    })
    .get("/api/equipment/gps", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const rows = await prisma.equipment.findMany({
        where: { deletedAt: null, latitude: { not: null }, longitude: { not: null } },
        include,
        orderBy: { deviceName: "asc" },
      });
      return { data: rows.map(toItem), meta: { count: rows.length } };
    })
    .get("/api/equipment/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.read");
      const id = parseId(params.id);
      const row = await prisma.equipment.findFirst({ where: { id, deletedAt: null }, include });
      if (!row) notFound("ไม่พบอุปกรณ์");
      return { data: toItem(row) };
    })
    .post(
      "/api/equipment",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const name = body.deviceName.trim();
        const ip = body.ipAddress.trim();
        if (!name) badRequest("deviceName ต้องไม่เป็นค่าว่าง");
        if (!isIpAddress(ip)) badRequest("ipAddress ต้องเป็น IPv4 หรือ IPv6 ที่ถูกต้อง");
        const lookups = await resolveLookups(body);
        const locationId = await resolveLocation(body.location);
        const gps = parseGps(body.latitude, body.longitude);
        try {
          const row = await prisma.equipment.create({
            data: {
              deviceName: name,
              ipAddress: ip,
              deviceTypeId: lookups.deviceTypeId,
              statusId: lookups.statusId,
              sourceId: lookups.sourceId,
              locationId,
              ...gps,
              description: body.description?.trim() || null,
              model: body.model?.trim() || null,
              serialNumber: body.serialNumber?.trim() || null,
              firmwareVersion: body.firmwareVersion?.trim() || null,
              vlanId: body.vlanId ?? null,
              portInfo: body.portInfo?.trim() || null,
              createdById: user.id,
              updatedById: user.id,
            },
            include,
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "equipment.create",
            entityType: "equipment",
            entityId: row.id.toString(),
            after: toItem(row),
          });
          return { data: toItem(row) };
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") conflict("ชื่ออุปกรณ์หรือ IP นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          deviceName: t.String({ minLength: 1, maxLength: 150 }),
          deviceType: t.String(),
          ipAddress: t.String({ minLength: 1, maxLength: 45 }),
          status: t.Optional(t.String()),
          source: t.Optional(t.String()),
          location: t.Optional(t.String({ maxLength: 255 })),
          latitude: t.Optional(t.String({ maxLength: 32 })),
          longitude: t.Optional(t.String({ maxLength: 32 })),
          description: t.Optional(t.String()),
          model: t.Optional(t.String({ maxLength: 100 })),
          serialNumber: t.Optional(t.String({ maxLength: 100 })),
          firmwareVersion: t.Optional(t.String({ maxLength: 100 })),
          vlanId: t.Optional(t.Number()),
          portInfo: t.Optional(t.String()),
        }),
      },
    )
    .put(
      "/api/equipment/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const id = parseId(params.id);
        const current = await prisma.equipment.findFirst({ where: { id, deletedAt: null }, include });
      if (!current) notFound("ไม่พบอุปกรณ์");
        if (current.version !== body.version) conflict("ข้อมูลถูกแก้ไขโดยผู้ใช้อื่น กรุณาโหลดใหม่");
        const name = body.deviceName.trim();
        const ip = body.ipAddress.trim();
        if (!name) badRequest("deviceName ต้องไม่เป็นค่าว่าง");
        if (!isIpAddress(ip)) badRequest("ipAddress ต้องเป็น IPv4 หรือ IPv6 ที่ถูกต้อง");
        const lookups = await resolveLookups(body);
        const locationId = body.location !== undefined ? await resolveLocation(body.location) : current.locationId;
        const gps = body.latitude !== undefined || body.longitude !== undefined
          ? parseGps(body.latitude, body.longitude)
          : { latitude: current.latitude, longitude: current.longitude };
        try {
          const row = await prisma.equipment.update({
            where: { id },
            data: {
              deviceName: name,
              ipAddress: ip,
              deviceTypeId: lookups.deviceTypeId,
              statusId: lookups.statusId,
              sourceId: lookups.sourceId,
              locationId,
              ...gps,
              description: body.description?.trim() || null,
              model: body.model?.trim() || null,
              serialNumber: body.serialNumber?.trim() || null,
              firmwareVersion: body.firmwareVersion?.trim() || null,
              vlanId: body.vlanId ?? null,
              portInfo: body.portInfo?.trim() || null,
              updatedById: user.id,
              version: { increment: 1 },
            },
            include,
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "equipment.update",
            entityType: "equipment",
            entityId: id.toString(),
            before: toItem(current),
            after: toItem(row),
          });
          return { data: toItem(row) };
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") conflict("ชื่ออุปกรณ์หรือ IP นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          version: t.Number(),
          deviceName: t.String({ minLength: 1, maxLength: 150 }),
          deviceType: t.String(),
          ipAddress: t.String({ minLength: 1, maxLength: 45 }),
          status: t.Optional(t.String()),
          source: t.Optional(t.String()),
          location: t.Optional(t.String({ maxLength: 255 })),
          latitude: t.Optional(t.String({ maxLength: 32 })),
          longitude: t.Optional(t.String({ maxLength: 32 })),
          description: t.Optional(t.String()),
          model: t.Optional(t.String({ maxLength: 100 })),
          serialNumber: t.Optional(t.String({ maxLength: 100 })),
          firmwareVersion: t.Optional(t.String({ maxLength: 100 })),
          vlanId: t.Optional(t.Number()),
          portInfo: t.Optional(t.String()),
        }),
      },
    )
    .delete("/api/equipment/:id", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "inventory.write");
      if (!user.roles.includes("super_admin")) forbidden("เฉพาะ Administrator เท่านั้นที่ลบได้");
      const id = parseId(params.id);
      const current = await prisma.equipment.findFirst({ where: { id, deletedAt: null }, include });
      if (!current) notFound("ไม่พบอุปกรณ์");
      const row = await prisma.equipment.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id, version: { increment: 1 } }, include });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "equipment.delete",
        entityType: "equipment",
        entityId: id.toString(),
        before: toItem(current),
        after: toItem(row),
      });
      return { data: { id: id.toString(), deleted: true } };
    })
    .post(
      "/api/equipment/bulk-verify",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const ids = [...new Set(body.ids)].map(parseId);
        if (ids.length === 0) badRequest("ต้องเลือกอุปกรณ์อย่างน้อย 1 รายการ");
        if (ids.length > 200) badRequest("ยืนยันได้ไม่เกิน 200 รายการต่อครั้ง");
        const verified = await prisma.equipmentStatus.findUnique({ where: { code: "verified" } });
        if (!verified) conflict("ยังไม่มีสถานะ verified ในฐานข้อมูล");
        const current = await prisma.equipment.findMany({
          where: { id: { in: ids }, deletedAt: null },
          select: { id: true, deviceName: true, status: { select: { code: true } } },
        });
        if (current.length === 0) notFound("อุปกรณ์");
        const updated = await prisma.equipment.updateMany({
          where: { id: { in: current.map((r) => r.id) }, deletedAt: null },
          data: { statusId: verified.id, updatedById: user.id, version: { increment: 1 } },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "equipment.bulk_verify",
          entityType: "equipment",
          entityId: null,
          before: current.map((r) => ({ id: r.id.toString(), deviceName: r.deviceName, status: r.status.code })),
          after: { verified: updated.count, ids: current.map((r) => r.id.toString()) },
        });
        return { data: { verified: updated.count } };
      },
      { body: t.Object({ ids: t.Array(t.String()) }) },
    )
    .post(
      "/api/equipment/import",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "inventory.write");
        const rows = importRowsFromBody(body);
        if (rows.length < 2) badRequest("ไฟล์ต้องมี header และข้อมูลอย่างน้อย 1 แถว");
        const header = rows[0]!.map((h) => h.trim().toLowerCase());
        const col = (names: string[]) => names.map((n) => header.indexOf(n)).find((i) => i >= 0);
        const errors: Array<{ row: number; message: string }> = [];
        let created = 0;
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i]!;
          const pick = (names: string[]) => {
            const idx = col(names);
            return idx === undefined ? "" : (r[idx] ?? "").trim();
          };
          const deviceName = pick(["device_name", "devicename", "name"]);
          const deviceType = pick(["device_type", "devicetype", "type"]);
          const ipAddress = pick(["ip_address", "ipaddress", "ip"]);
          if (!deviceName) {
            errors.push({ row: i + 1, message: "ไม่มี device_name" });
            continue;
          }
          if (!isIpAddress(ipAddress)) {
            errors.push({ row: i + 1, message: `IP ไม่ถูกต้อง: ${ipAddress}` });
            continue;
          }
          try {
            const lookups = await resolveLookups({
              deviceType,
              status: pick(["status"]) || "manual",
              source: pick(["source"]) || "imported",
            });
            const locationId = await resolveLocation(pick(["location"]));
            const gps = parseGps(pick(["latitude", "lat", "gps_latitude"]), pick(["longitude", "lng", "lon", "gps_longitude"]));
            const exists = await prisma.equipment.findFirst({ where: { OR: [{ deviceName }, { ipAddress }] } });
            if (exists) {
              errors.push({ row: i + 1, message: "???????????????????????? IP ???????????�??????????????????????????�????????????????????????" });
              continue;
            }
            await prisma.equipment.create({
              data: {
                deviceName,
                deviceTypeId: lookups.deviceTypeId,
                ipAddress,
                statusId: lookups.statusId,
                sourceId: lookups.sourceId,
                locationId,
                ...gps,
                description: pick(["description"]) || null,
                model: pick(["model"]) || null,
                serialNumber: pick(["serial_number", "serialnumber", "serial"]) || null,
                firmwareVersion: pick(["firmware_version", "firmware"]) || null,
                vlanId: Number(pick(["vlan_id", "vlan"])) || null,
                createdById: user.id,
                updatedById: user.id,
              },
            });
            created++;
          } catch (e) {
            errors.push({ row: i + 1, message: e instanceof Error ? e.message.slice(0, 160) : "นำเข้าไม่สำเร็จ" });
          }
        }
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "equipment.import",
          entityType: "equipment",
          entityId: null,
          after: { created, errors: errors.length },
        });
        return { data: { created, errors } };
      },
      {
        body: t.Object({
          csv: t.Optional(t.String()),
          filename: t.Optional(t.String()),
          contentBase64: t.Optional(t.String()),
        }),
      },
    );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}