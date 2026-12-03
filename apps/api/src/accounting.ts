import { prisma } from "@mcru/db";

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

/** ตรวจความครบถ้วนของข้อมูลจราจรรายวัน (AM-03) — นับเฉพาะวันทีผ่านมาแล้ว */
export async function trafficCompleteness(days = 90) {
  const end = new Date(`${dayKey(addDays(new Date(), -1))}T00:00:00.000Z`);
  const start = addDays(end, -(days - 1));
  const interfaces = await prisma.interface.findMany({
    where: { ifHighSpeedMbps: { gt: 0 } },
    include: { device: { select: { name: true } } },
    orderBy: [{ deviceId: "asc" }, { ifIndex: "asc" }],
  });
  const rows = await prisma.trafficDaily.findMany({
    where: { date: { gte: start, lte: end } },
    select: { interfaceId: true, date: true },
  });
  const present = new Set(rows.map((r) => `${r.interfaceId}:${r.date.toISOString().slice(0, 10)}`));
  const details = interfaces.map((i) => {
    const missing: string[] = [];
    for (let offset = 0; offset < days; offset++) {
      const key = dayKey(addDays(start, offset));
      if (!present.has(`${i.id}:${key}`)) missing.push(key);
    }
    return {
      interfaceId: i.id,
      device: i.device.name,
      ifName: i.ifName,
      expectedDays: days,
      presentDays: days - missing.length,
      missing,
    };
  });
  const expected = interfaces.length * days;
  const presentCount = details.reduce((sum, d) => sum + d.presentDays, 0);
  const pct = expected > 0 ? Number(((presentCount / expected) * 100).toFixed(2)) : 0;
  return {
    days,
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    interfaces: interfaces.length,
    expected,
    present: presentCount,
    missingDays: expected - presentCount,
    completenessPct: pct,
    details,
  };
}

/** พื้นที่จัดเก็บ/คาดการณ์วันเต็ม (AM-04) */
export async function storageStats(retentionDays = 90) {
  const end = new Date(`${dayKey(addDays(new Date(), -1))}T00:00:00.000Z`);
  const start = addDays(end, -(retentionDays - 1));
  const agg = await prisma.trafficDaily.aggregate({
    _sum: { inBytes: true, outBytes: true },
    _count: { _all: true },
  });
  const inBytes = agg._sum.inBytes ?? 0n;
  const outBytes = agg._sum.outBytes ?? 0n;
  const totalBytes = inBytes + outBytes;
  const capacityGb = Number(process.env.TRAFFIC_STORAGE_GB ?? 51_200);
  const capacityBytes = BigInt(Math.round(capacityGb * 1024 ** 3));
  const usedPct = capacityBytes > 0n ? Number(((Number(totalBytes) / Number(capacityBytes)) * 100).toFixed(3)) : 0;
  const avgDaily = agg._count._all > 0 ? Number(totalBytes) / retentionDays : 0;
  const remaining = Number(capacityBytes) - Number(totalBytes);
  const forecastDays = avgDaily > 0 ? Math.max(0, Math.floor(remaining / avgDaily)) : null;
  return {
    retentionDays,
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    rows: agg._count._all,
    totalBytes: totalBytes.toString(),
    inBytes: inBytes.toString(),
    outBytes: outBytes.toString(),
    capacityGb,
    usedPct,
    avgDailyBytes: Math.round(avgDaily),
    forecastDays,
  };
}

export function serializeTraffic(row: {
  id: string;
  date: Date;
  inBytes: bigint;
  outBytes: bigint;
  source: string;
  interfaceId: string;
}) {
  return {
    id: row.id,
    date: row.date.toISOString().slice(0, 10),
    inBytes: row.inBytes.toString(),
    outBytes: row.outBytes.toString(),
    source: row.source,
    interfaceId: row.interfaceId,
  };
}
