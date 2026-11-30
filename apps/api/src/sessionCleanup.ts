import { prisma } from "@mcru/db";

/** ลบ session ที่หมดอายุหรือถูก revoke ออกจาก DB */
export async function pruneExpiredSessions(now = new Date()): Promise<number> {
  const result = await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: now } }, { revokedAt: { not: null } }],
    },
  });
  return result.count;
}
