import { prisma } from "@mcru/db";

export const DIAGRAM_STATUSES = ["draft", "published", "archived"] as const;
export const DIAGRAM_NODE_KINDS = [
  "router",
  "switch",
  "firewall",
  "server",
  "cloud",
  "internet",
  "user",
  "storage",
  "group",
  "other",
] as const;
export const DIAGRAM_LINK_KINDS = ["ethernet", "fiber", "wireless", "logical", "tunnel"] as const;
export const DIAGRAM_LINK_DIRECTIONS = ["one_way", "two_way"] as const;

export type DiagramStatusValue = (typeof DIAGRAM_STATUSES)[number];
export type DiagramNodeInput = {
  id?: string;
  label: string;
  kind?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  parentId?: string | null;
  metadata?: unknown;
};
export type DiagramLinkInput = {
  id?: string;
  sourceNodeId: string;
  targetNodeId: string;
  label?: string | null;
  kind?: string;
  direction?: string;
  style?: unknown;
  metadata?: unknown;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string | undefined | null): value is string {
  return Boolean(value && UUID_RE.test(value));
}

export class DiagramValidationError extends Error {
  field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = "DiagramValidationError";
    this.field = field;
  }
}

export function validateNodes(nodes: DiagramNodeInput[]) {
  if (!Array.isArray(nodes)) throw new DiagramValidationError("nodes", "nodes ต้องเป็น array");
  if (nodes.length > 500) throw new DiagramValidationError("nodes", "จำนวน node เกิน 500");
  const ids = new Set<string>();
  const labels = new Set<string>();
  const byId = new Map(nodes.filter((n) => n.id).map((n) => [n.id!, n]));
  for (const [index, node] of nodes.entries()) {
    if (!node.label?.trim()) throw new DiagramValidationError(`nodes[${index}].label`, "label ต้องไม่ว่าง");
    if (node.label.length > 200) throw new DiagramValidationError(`nodes[${index}].label`, "label ยาวเกิน 200");
    if (labels.has(node.label.trim())) throw new DiagramValidationError(`nodes[${index}].label`, "label ซ้ำ");
    labels.add(node.label.trim());
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) throw new DiagramValidationError(`nodes[${index}]`, "x/y ต้องเป็นตัวเลข");
    if (Math.abs(node.x) > 1_000_000 || Math.abs(node.y) > 1_000_000) throw new DiagramValidationError(`nodes[${index}]`, "พิกัดเกินขอบเขต");
    if (node.width !== undefined && (!Number.isFinite(node.width) || node.width <= 0)) throw new DiagramValidationError(`nodes[${index}].width`, "width ไม่ถูกต้อง");
    if (node.height !== undefined && (!Number.isFinite(node.height) || node.height <= 0)) throw new DiagramValidationError(`nodes[${index}].height`, "height ไม่ถูกต้อง");
    if (node.kind && !DIAGRAM_NODE_KINDS.includes(node.kind as never)) {
      throw new DiagramValidationError(`nodes[${index}].kind`, `kind ต้องเป็น ${DIAGRAM_NODE_KINDS.join(", ")}`);
    }
    if (node.id) {
      if (!isUuid(node.id)) throw new DiagramValidationError(`nodes[${index}].id`, "id ต้องเป็น UUID");
      if (ids.has(node.id)) throw new DiagramValidationError(`nodes[${index}].id`, "id ซ้ำ");
      ids.add(node.id);
    }
    if (node.parentId) {
      if (!node.id) throw new DiagramValidationError(`nodes[${index}].parentId`, "node ที่มี parent ต้องมี id");
      const parent = byId.get(node.parentId);
      if (!parent) throw new DiagramValidationError(`nodes[${index}].parentId`, "ไม่พบ parent node");
      if (parent.id === node.id) throw new DiagramValidationError(`nodes[${index}].parentId`, "parent ต้องไม่ใช่ตัวเอง");
      if (parent.kind !== "group") throw new DiagramValidationError(`nodes[${index}].parentId`, "parent ต้องเป็น group");
      if (parent.parentId) throw new DiagramValidationError(`nodes[${index}].parentId`, "ไม่รองรับ nested group");
      if (node.kind === "group") throw new DiagramValidationError(`nodes[${index}].parentId`, "group ซ้อน group ไม่ได้");
    }
  }
}

export function validateLinks(links: DiagramLinkInput[], nodes: Array<{ id: string; kind?: string }>) {
  if (!Array.isArray(links)) throw new DiagramValidationError("links", "links ต้องเป็น array");
  if (links.length > 1000) throw new DiagramValidationError("links", "จำนวน link เกิน 1000");
  const nodeIds = new Set(nodes.map((n) => n.id));
  const groupIds = new Set(nodes.filter((n) => n.kind === "group").map((n) => n.id));
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const [index, link] of links.entries()) {
    if (!nodeIds.has(link.sourceNodeId) || !nodeIds.has(link.targetNodeId)) {
      throw new DiagramValidationError(`links[${index}]`, "source/target ต้องอยู่ใน diagram เดียวกัน");
    }
    if (groupIds.has(link.sourceNodeId) || groupIds.has(link.targetNodeId)) {
      throw new DiagramValidationError(`links[${index}]`, "link ต้องไม่เชื่อมกับ group");
    }
    if (link.sourceNodeId === link.targetNodeId) throw new DiagramValidationError(`links[${index}]`, "ห้าม self-loop");
    const pair = [link.sourceNodeId, link.targetNodeId].sort().join(":");
    if (pairs.has(pair)) throw new DiagramValidationError(`links[${index}]`, "มี link ระหว่างคู่นี้อยู่แล้ว");
    pairs.add(pair);
    if (link.kind && !DIAGRAM_LINK_KINDS.includes(link.kind as never)) {
      throw new DiagramValidationError(`links[${index}].kind`, `kind ต้องเป็น ${DIAGRAM_LINK_KINDS.join(", ")}`);
    }
    if (link.direction && !DIAGRAM_LINK_DIRECTIONS.includes(link.direction as never)) {
      throw new DiagramValidationError(`links[${index}].direction`, `direction ต้องเป็น ${DIAGRAM_LINK_DIRECTIONS.join(", ")}`);
    }
    if (link.id) {
      if (!isUuid(link.id)) throw new DiagramValidationError(`links[${index}].id`, "id ต้องเป็น UUID");
      if (ids.has(link.id)) throw new DiagramValidationError(`links[${index}].id`, "id ซ้ำ");
      ids.add(link.id);
    }
  }
}

/** โหลด graph พร้อม summary — ใช้ทั้ง GET และผลลัพธ์หลัง mutation */
export async function getDiagramGraph(diagramId: string) {
  if (!isUuid(diagramId)) return null;
  const diagram = await prisma.networkDiagram.findUnique({
    where: { id: diagramId },
    include: {
      nodes: { orderBy: { createdAt: "asc" } },
      links: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!diagram) return null;
  diagram.nodes.sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
  return {
    id: diagram.id,
    name: diagram.name,
    description: diagram.description,
    status: diagram.status,
    version: diagram.version,
    createdById: diagram.createdById,
    updatedById: diagram.updatedById,
    createdAt: diagram.createdAt,
    updatedAt: diagram.updatedAt,
    nodes: diagram.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      kind: n.kind,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      parentId: n.parentId,
      metadata: n.metadata,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    })),
    links: diagram.links.map((l) => ({
      id: l.id,
      sourceNodeId: l.sourceNodeId,
      targetNodeId: l.targetNodeId,
      label: l.label,
      kind: l.kind,
      direction: l.direction,
      style: l.style,
      metadata: l.metadata,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
    })),
    summary: {
      nodeCount: diagram.nodes.length,
      linkCount: diagram.links.length,
      isolatedNodeCount: diagram.nodes.filter((n) => !diagram.links.some((l) => l.sourceNodeId === n.id || l.targetNodeId === n.id)).length,
    },
  };
}

/**
 * แทน graph ทั้งหมดใน transaction เดียว
 * - optimistic lock ด้วย version
 * - ตรวจ node/link ก่อนลบข้อมูลเดิม
 */
export async function replaceDiagramGraph(
  diagramId: string,
  payload: { version: number; nodes: DiagramNodeInput[]; links: DiagramLinkInput[] },
  actorId: string,
) {
  const diagram = await prisma.networkDiagram.findUnique({ where: { id: diagramId } });
  if (!diagram) throw new DiagramValidationError("diagram", "ไม่พบ diagram");
  if (diagram.version !== payload.version) throw new DiagramValidationError("version", "ข้อมูลถูกแก้ไขโดยผู้ใช้อื่น กรุณาโหลดใหม่");
  if (payload.nodes.some((n) => !n.id)) throw new DiagramValidationError("nodes", "bulk graph ต้องระบุ id ของทุก node");
  validateNodes(payload.nodes);
  validateLinks(payload.links, payload.nodes.map((n) => ({ id: n.id!, kind: n.kind })));

  await prisma.$transaction(async (tx) => {
    await tx.diagramLink.deleteMany({ where: { diagramId } });
    await tx.diagramNode.deleteMany({ where: { diagramId } });
    if (payload.nodes.length > 0) {
      const orderedNodes = [...payload.nodes].sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
      await tx.diagramNode.createMany({
        data: orderedNodes.map((n) => ({
          id: n.id,
          diagramId,
          label: n.label.trim(),
          kind: n.kind ?? "other",
          x: n.x,
          y: n.y,
          width: n.width ?? 160,
          height: n.height ?? 64,
          parentId: n.parentId ?? null,
          metadata: (n.metadata ?? undefined) as object | undefined,
        })),
      });
    }
    if (payload.links.length > 0) {
      await tx.diagramLink.createMany({
        data: payload.links.map((l) => ({
          id: l.id,
          diagramId,
          sourceNodeId: l.sourceNodeId,
          targetNodeId: l.targetNodeId,
          label: l.label ?? null,
          kind: (l.kind ?? "ethernet") as never,
          direction: (l.direction ?? "one_way") as never,
          style: (l.style ?? undefined) as object | undefined,
          metadata: (l.metadata ?? undefined) as object | undefined,
        })),
      });
    }
    await tx.networkDiagram.update({
      where: { id: diagramId },
      data: { version: { increment: 1 }, updatedById: actorId },
    });
  });
  return getDiagramGraph(diagramId);
}
