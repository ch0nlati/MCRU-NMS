import { Elysia, t } from "elysia";
import { Prisma, prisma } from "@mcru/db";
import { requirePermission, requireUser } from "../auth.ts";
import { writeAudit } from "../audit.ts";
import { badRequest, conflict, notFound } from "../errors.ts";
import { publish } from "../events.ts";
import {
  DIAGRAM_STATUSES,
  DiagramValidationError,
  getDiagramGraph,
  replaceDiagramGraph,
  validateLinks,
  validateNodes,
} from "../diagramService.ts";
import { clientIp, meta, pageParams } from "../helpers.ts";

async function diagramPayload(diagramId: string, action: string, actor: string) {
  const graph = await getDiagramGraph(diagramId);
  if (graph) publish("diagram.changed", { diagramId, version: graph.version, action, actor });
  return graph;
}

export function diagramRoutes() {
  return new Elysia({ name: "diagram-routes" })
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
  ;
}
