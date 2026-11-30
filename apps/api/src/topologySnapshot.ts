import { prisma } from "@mcru/db";

/** สร้าง snapshot โครงสร้าง topology (ใช้โดย API และ scheduler) */
export async function createTopologySnapshot(viewId: string, reason: string, createdById: string | null = null) {
  const view = await prisma.topologyView.findUnique({ where: { id: viewId } });
  if (!view) throw new Error("ไม่พบ Topology view");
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
    data: { viewId, reason, nodeCount: nodes.length, linkCount: links.length, graphJson: graphJson as object, createdById },
  });
}

/** ลบ snapshot เก่าตามนโยบาย retention โดยเก็บ snapshot ล่าสุดขั้นต่ำต่อ view */
export async function pruneTopologySnapshots(retentionDays = 90, keepLatest = 10) {
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
  const views = await prisma.topologyView.findMany({ select: { id: true } });
  let deleted = 0;
  for (const view of views) {
    const snapshots = await prisma.topologySnapshot.findMany({
      where: { viewId: view.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true },
    });
    const remove = snapshots.slice(Math.max(0, keepLatest)).filter((s) => s.createdAt < cutoff).map((s) => s.id);
    if (remove.length > 0) {
      const result = await prisma.topologySnapshot.deleteMany({ where: { id: { in: remove } } });
      deleted += result.count;
    }
  }
  return { views: views.length, deleted };
}

export async function snapshotIfDue(intervalMs = 86_400_000) {
  const cutoff = new Date(Date.now() - intervalMs);
  const views = await prisma.topologyView.findMany({ select: { id: true, name: true } });
  const created: string[] = [];
  for (const view of views) {
    const last = await prisma.topologySnapshot.findFirst({ where: { viewId: view.id }, orderBy: { createdAt: "desc" } });
    if (last && last.createdAt > cutoff) continue;
    const snapshot = await createTopologySnapshot(view.id, "scheduled");
    created.push(snapshot.id);
  }
  return { views: views.length, created };
}
