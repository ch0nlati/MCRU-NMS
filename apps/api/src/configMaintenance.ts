import { prisma } from "@mcru/db";
import { pushConfigRepo } from "./configStore.ts";

/**
 * ลบคอนฟิกเก่าตามอายุ แต่เก็บเวอร์ชันล่าสุดต่ออุปกรณ์ไว้เสมอ
 * - days: อายุขั้นต่ำ (วัน) ที่ถือว่าเก่า
 * - keepLatest: จำนวนเวอร์ชันล่าสุดที่ห้ามลบต่ออุปกรณ์
 */
export async function pruneConfigBackups(days: number, keepLatest = 5) {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const devices = await prisma.device.findMany({ select: { id: true } });
  let deleted = 0;
  let kept = 0;
  for (const device of devices) {
    const backups = await prisma.configBackup.findMany({
      where: { deviceId: device.id },
      orderBy: { capturedAt: "desc" },
      select: { id: true, capturedAt: true },
    });
    const toDelete = backups
      .filter((b, index) => index >= keepLatest && b.capturedAt < cutoff)
      .map((b) => b.id);
    kept += backups.length - toDelete.length;
    if (toDelete.length > 0) {
      const result = await prisma.configBackup.deleteMany({ where: { id: { in: toDelete } } });
      deleted += result.count;
    }
  }
  return { deleted, kept, days, keepLatest, cutoff };
}

/** ลอง push คอนฟิกที่ยังไม่ขึ้น remote (ใช้โดย scheduler) */
export async function pushPendingConfigs(remote: string, branch = "main", limit = 20) {
  if (!remote) return { checked: 0, pushed: 0, failed: 0, error: "ยังไม่ได้ตั้งค่า CONFIG_GIT_REMOTE" };
  const rows = await prisma.configBackup.findMany({
    where: { gitPushed: false, gitCommit: { not: null } },
    orderBy: { capturedAt: "desc" },
    take: limit,
    select: { id: true },
  });
  if (rows.length === 0) return { checked: 0, pushed: 0, failed: 0, error: null };
  const result = pushConfigRepo(remote, branch);
  if (!result.ok) {
    return { checked: rows.length, pushed: 0, failed: rows.length, error: result.error ?? "push ล้มเหลว" };
  }
  await prisma.configBackup.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { gitPushed: true, gitRemote: remote },
  });
  return { checked: rows.length, pushed: rows.length, failed: 0, error: null };
}
