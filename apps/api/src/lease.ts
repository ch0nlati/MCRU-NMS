import { randomUUID } from "node:crypto";
import { prisma } from "@mcru/db";

/**
 * Distributed lease อย่างง่ายด้วยตาราง scheduler_leases
 * - รับ lease เมื่อไม่มีเจ้าของ หรือ lease หมดอายุแล้ว
 * - ปล่อยเมื่อจบงาน (ถ้ายังถืออยู่)
 */
export async function withLease<T>(
  name: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<{ ran: boolean; result?: T; reason?: "locked" }> {
  const holder = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + Math.max(1000, ttlMs));
  const existing = await prisma.schedulerLease.findUnique({ where: { name } });

  if (!existing) {
    try {
      await prisma.schedulerLease.create({ data: { name, holder, expiresAt } });
    } catch {
      return { ran: false, reason: "locked" };
    }
  } else {
    const taken = await prisma.schedulerLease.updateMany({
      where: { name, expiresAt: { lt: now } },
      data: { holder, expiresAt },
    });
    if (taken.count === 0) return { ran: false, reason: "locked" };
  }

  try {
    const result = await fn();
    return { ran: true, result };
  } finally {
    await prisma.schedulerLease.deleteMany({ where: { name, holder } }).catch(() => undefined);
  }
}
