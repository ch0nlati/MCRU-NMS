import { createHash } from "node:crypto";
import { Prisma, prisma } from "@mcru/db";

const AUDIT_LOCK_ID = 424242;

export type AuditInput = {
  actorId?: string | null;
  actorName?: string | null;
  actorIp?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function computeAuditHash(input: {
  prevHash: string;
  seq: bigint;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  createdAt: Date;
}): string {
  const payload = stableStringify({
    prevHash: input.prevHash,
    seq: input.seq.toString(),
    actorId: input.actorId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    reason: input.reason ?? null,
    createdAt: input.createdAt.toISOString(),
  });
  return createHash("sha256").update(payload).digest("hex");
}

/** เขียน Audit แบบ hash chain ภายใน transaction (advisory lock กันเขียนชนกัน) */
export async function writeAudit(input: AuditInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_ID})`;
    const last = await tx.auditLog.findFirst({ orderBy: { seq: "desc" } });
    const seq = (last?.seq ?? 0n) + 1n;
    const prevHash = last?.hash ?? "genesis";
    const createdAt = new Date();
    const hash = computeAuditHash({ ...input, seq, prevHash, createdAt });
    return tx.auditLog.create({
      data: {
        seq,
        prevHash,
        hash,
        createdAt,
        actorId: input.actorId ?? null,
        actorName: input.actorName ?? null,
        actorIp: input.actorIp ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        before: (input.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (input.after ?? undefined) as Prisma.InputJsonValue | undefined,
        reason: input.reason ?? null,
      },
    });
  });
}

export type AuditVerifyResult =
  | { valid: true; checked: number }
  | { valid: false; checked: number; reason: string };

/** ตรวจ chain ทั้งหมด — ใช้ในหน้า Admin และ worker รายวัน */
export async function verifyAuditChain(): Promise<AuditVerifyResult> {
  const rows = await prisma.auditLog.findMany({ orderBy: { seq: "asc" } });
  let prev = "genesis";
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.seq !== BigInt(i + 1)) {
      return { valid: false, checked: i, reason: `ลำดับ seq ขาดช่วงที่ ${i + 1}` };
    }
    const expected = computeAuditHash({
      prevHash: prev,
      seq: row.seq,
      actorId: row.actorId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      before: row.before,
      after: row.after,
      reason: row.reason,
      createdAt: row.createdAt,
    });
    if (row.prevHash !== prev) {
      return { valid: false, checked: i, reason: `prevHash ไม่ตรงที่ seq ${row.seq}` };
    }
    if (row.hash !== expected) {
      return { valid: false, checked: i, reason: `hash ไม่ตรงที่ seq ${row.seq}` };
    }
    prev = row.hash;
  }
  return { valid: true, checked: rows.length };
}
