import { prisma } from "@mcru/db";
import { writeAudit } from "./audit.ts";

export type AuthFailureEvent = {
  sourceIp: string;
  username?: string;
  type?: string;
  device?: string;
  at?: string;
};

export async function ingestAuthFailures(
  events: AuthFailureEvent[],
  opts: { threshold?: number; windowSec?: number; actorIp?: string } = {},
) {
  const windowSec = Math.min(3600, Math.max(60, opts.windowSec ?? 300));
  const threshold = Math.min(100, Math.max(1, opts.threshold ?? 5));
  const bucketMs = windowSec * 1000;
  const bucketStart = new Date(Math.floor(Date.now() / bucketMs) * bucketMs);
  const grouped = new Map<string, number>();
  for (const event of events) {
    if (!event.sourceIp) throw new Error("sourceIp จำเป็น");
    grouped.set(event.sourceIp, (grouped.get(event.sourceIp) ?? 0) + 1);
  }

  let created = 0;
  let suppressed = 0;
  for (const [sourceIp, count] of grouped) {
    const bucket = await prisma.authFailureBucket.upsert({
      where: { sourceIp_bucketStart: { sourceIp, bucketStart } },
      update: { count: { increment: count }, lastAt: new Date() },
      create: { sourceIp, bucketStart, count, lastAt: new Date() },
    });
    if (bucket.count >= threshold) {
      const externalId = `authfail:${sourceIp}:${bucketStart.toISOString()}`;
      const existing = await prisma.securityEvent.findFirst({ where: { externalId } });
      if (existing) {
        suppressed++;
      } else {
        await prisma.securityEvent.create({
          data: {
            externalId,
            source: "syslog",
            severity: "high",
            title: `พยายามเข้าสู่ระบบล้มเหลวหลายครั้งจาก ${sourceIp}`,
            description: `ล้มเหลว ${bucket.count} ครั้งใน ${windowSec} วินาที (เกณฑ์ ${threshold})`,
            stage: 1,
            stageUpdatedAt: new Date(),
          },
        });
        created++;
      }
    } else {
      suppressed++;
    }
  }

  await prisma.authFailureBucket.deleteMany({ where: { bucketStart: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
  await writeAudit({
    actorId: null,
    actorName: "Syslog Collector",
    actorIp: opts.actorIp ?? null,
    action: "security.auth_failure.ingest",
    entityType: "security_event",
    entityId: null,
    after: { accepted: events.length, created, suppressed, threshold, windowSec },
  });
  return { accepted: events.length, created, suppressed, threshold, windowSec };
}
