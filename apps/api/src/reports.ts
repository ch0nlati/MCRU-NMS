import { prisma } from "@mcru/db";
import { percentile95 } from "@mcru/shared";
import { config } from "./config.ts";
import { prometheusAvailability, prometheusP95, providerName, simulatedAvailability, simulatedMonthlySamples } from "./metrics.ts";
import { storageStats, trafficCompleteness } from "./accounting.ts";

function monthRange(month: string) {
  const start = new Date(`${month}-01T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { start, end };
}

export type ReportKpi = {
  code: string;
  label: string;
  target: string;
  value: number | null;
  unit: string;
  pass: boolean | null;
  source: string;
};

export type ReportContent = {
  month: string;
  generatedAt: string;
  sections: Record<string, unknown>;
  kpis: ReportKpi[];
  recommendations: string;
  satisfactionScore: number | null;
  notes: string[];
};

/** สร้างเนื้อหารายงานประจำเดือน 8 หัวข้อ + KPI 7 ตัว (ภาคผนวก ค / ตาราง 4.7) */
export async function buildMonthlyReport(
  month: string,
  existing?: { recommendations?: string; satisfactionScore?: number | null },
): Promise<ReportContent> {
  const { start, end } = monthRange(month);
  const provider = providerName();
  const notes: string[] = [];

  const [incidents, closedIncidents, changes, securityEvents, checkpointRuns, alerts, interfaces, completeness, storage] =
    await Promise.all([
      prisma.incident.findMany({ where: { startedAt: { gte: start, lt: end } }, select: { severity: true, detectedByNms: true, cause: true } }),
      prisma.incident.findMany({
        where: { closedAt: { gte: start, lt: end } },
        select: { startedAt: true, closedAt: true, severity: true },
      }),
      prisma.change.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { status: true } }),
      prisma.securityEvent.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { severity: true, flagsLegal: true, flagsPdpa: true, status: true } }),
      prisma.checklistRun.findMany({ where: { runDate: { gte: start, lt: end } }, select: { signedAt: true } }),
      prisma.alert.findMany({ where: { startedAt: { gte: start, lt: end } }, select: { severity: true } }),
      prisma.interface.findMany({ include: { device: { select: { name: true, layer: true, mgmtIp: true } } } }),
      trafficCompleteness(90),
      storageStats(90),
    ]);

  const bySeverity = incidents.reduce<Record<string, number>>((acc, i) => {
    acc[i.severity] = (acc[i.severity] ?? 0) + 1;
    return acc;
  }, {});
  const detected = incidents.filter((i) => i.detectedByNms).length;
  const detectedPct = incidents.length > 0 ? Number(((detected / incidents.length) * 100).toFixed(1)) : null;
  const ttrMinutes = closedIncidents
    .filter((i) => i.closedAt)
    .map((i) => (i.closedAt!.getTime() - i.startedAt.getTime()) / 60_000)
    .filter((m) => m >= 0);
  const mttrHours = ttrMinutes.length > 0 ? Number((ttrMinutes.reduce((a, b) => a + b, 0) / ttrMinutes.length / 60).toFixed(2)) : null;
  const causes = incidents.map((i) => i.cause).filter((c): c is string => Boolean(c));
  const topCauses = [...new Set(causes)].slice(0, 5);

  const completed = changes.filter((c) => c.status === "completed").length;
  const rolledBack = changes.filter((c) => c.status === "rolled_back").length;
  const rollbackPct = completed + rolledBack > 0 ? Number(((rolledBack / (completed + rolledBack)) * 100).toFixed(1)) : null;

  let availabilityPct: number | null = null;
  if (provider === "simulated") {
    availabilityPct = simulatedAvailability(`${month}:wan`).availabilityPct;
  } else if (provider === "prometheus" && config.prometheusUrl) {
    const value = await prometheusAvailability(config.prometheusUrl);
    if (value !== null) {
      availabilityPct = Number(value.toFixed(3));
      notes.push("Availability คำนวณจาก Prometheus `up` เฉลี่ยทุก target ย้อนหลัง 30 วัน");
    } else {
      notes.push("อ่านค่า Availability จาก Prometheus `up` ไม่ได้");
    }
  } else {
    notes.push("ยังไม่มีแหล่งข้อมูล Availability (ต้องเชื่อม Prometheus)");
  }

  const candidates = interfaces
    .filter((i) => (i.device.layer === "core" || i.device.layer === "distribution") && (i.ifHighSpeedMbps ?? 0) > 0)
    .sort((a, b) => (b.ifHighSpeedMbps ?? 0) - (a.ifHighSpeedMbps ?? 0))
    .slice(0, 5);
  const linkPerf = (
    await Promise.all(
      candidates.map(async (i) => {
        if (provider === "simulated") {
          const samples = simulatedMonthlySamples(`${i.device.name}:${i.ifName}`);
          return { device: i.device.name, ifName: i.ifName, p95: Number(percentile95(samples).toFixed(1)) };
        }
        if (provider === "prometheus" && config.prometheusUrl) {
          const p95 = await prometheusP95(config.prometheusUrl, i.device.mgmtIp, i.ifName, i.ifHighSpeedMbps ?? 1000);
          return { device: i.device.name, ifName: i.ifName, p95: p95 === null ? null : Number(p95.toFixed(1)) };
        }
        return { device: i.device.name, ifName: i.ifName, p95: null as number | null };
      }),
    )
  ).sort((a, b) => (b.p95 ?? -1) - (a.p95 ?? -1));
  const maxP95 = linkPerf.find((l) => l.p95 !== null)?.p95 ?? null;

  const securityHigh = securityEvents.filter((e) => e.severity === "critical" || e.severity === "high").length;
  const securityOpen = securityEvents.filter((e) => e.status !== "closed").length;
  const legal = securityEvents.filter((e) => e.flagsLegal).length;
  const pdpa = securityEvents.filter((e) => e.flagsPdpa).length;

  const satisfaction = existing?.satisfactionScore ?? null;
  const kpis: ReportKpi[] = [
    {
      code: "availability",
      label: "Availability เฉลี่ย target ที่ Prometheus monitor (30 วัน)",
      target: "≥ 99.5%",
      value: availabilityPct,
      unit: "%",
      pass: availabilityPct === null ? null : availabilityPct >= 99.5,
      source: "PM-05",
    },
    {
      code: "mttr",
      label: "MTTR",
      target: "≤ 4 ชม.",
      value: mttrHours,
      unit: "ชม.",
      pass: mttrHours === null ? null : mttrHours <= 4,
      source: "FM-16",
    },
    {
      code: "detected",
      label: "% เหตุที่ NMS ตรวจพบก่อน",
      target: "เพิ่มขึ้นทุกไตรมาส",
      value: detectedPct,
      unit: "%",
      pass: null,
      source: "FM-15",
    },
    {
      code: "p95",
      label: "95th ลิงก์อินเทอร์เน็ต",
      target: "≤ 70%",
      value: maxP95,
      unit: "%",
      pass: maxP95 === null ? null : maxP95 <= 70,
      source: "PM-04",
    },
    {
      code: "traffic_completeness",
      label: "ความครบถ้วนข้อมูลจราจร",
      target: "ครบ 90 วัน",
      value: completeness.completenessPct,
      unit: "%",
      pass: completeness.completenessPct >= 99.9,
      source: "AM-03",
    },
    {
      code: "rollback",
      label: "% การเปลี่ยนแปลงที่ต้องย้อนคืน",
      target: "≤ 5%",
      value: rollbackPct,
      unit: "%",
      pass: rollbackPct === null ? null : rollbackPct <= 5,
      source: "CM-13",
    },
    {
      code: "satisfaction",
      label: "ความพึงพอใจผู้ใช้",
      target: "≥ 4.00/5",
      value: satisfaction,
      unit: "คะแนน",
      pass: satisfaction === null ? null : satisfaction >= 4,
      source: "RPT-08",
    },
  ];

  return {
    month,
    generatedAt: new Date().toISOString(),
    sections: {
      overview: {
        availabilityPct,
        criticalHigh: (bySeverity.critical ?? 0) + (bySeverity.high ?? 0),
        openIncidents: incidents.length - closedIncidents.length,
        summary: `เหตุขัดข้อง ${incidents.length} รายการ · เปลี่ยนแปลง ${changes.length} รายการ · เหตุการณ์ความปลอดภัย ${securityEvents.length} รายการ`,
      },
      kpis,
      performance: { topLinks: linkPerf.slice(0, 5), note: provider === "simulated" ? "ค่าจำลอง (simulated)" : provider === "prometheus" ? "Prometheus" : "ยังไม่มีแหล่งข้อมูล (METRICS_PROVIDER=none)" },
      incidents: {
        total: incidents.length,
        bySeverity,
        mttrHours,
        detectedPct,
        topCauses,
        closed: closedIncidents.length,
      },
      changes: { total: changes.length, completed, rolledBack, rollbackPct, pendingApproval: changes.filter((c) => c.status === "pending_approval").length },
      security: { total: securityEvents.length, high: securityHigh, open: securityOpen, legal, pdpa },
      accounting: { completenessPct: completeness.completenessPct, missingDays: completeness.missingDays, interfaces: completeness.interfaces, expected: completeness.expected, present: completeness.present, storage },
      recommendations: { text: existing?.recommendations ?? "", satisfactionScore: satisfaction },
    },
    kpis,
    recommendations: existing?.recommendations ?? "",
    satisfactionScore: satisfaction,
    notes,
  };
}

export function currentIsoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const firstDay = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDay + 3);
  const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function weekRange(week: string) {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!match) throw new Error("week ต้องเป็น YYYY-Www");
  const year = Number(match[1]);
  const weekNo = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = (jan4.getUTCDay() + 6) % 7;
  const start = new Date(jan4);
  start.setUTCDate(jan4.getUTCDate() - day + (weekNo - 1) * 7);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 7);
  return { start, end };
}

/** สรุปสัปดาห์จากข้อมูลจริง (RPT-05) — ใช้ประกอบรายงาน ไม่เก็บ/lock */
export async function buildWeeklyReport(week: string) {
  const { start, end } = weekRange(week);
  const [incidents, closed, changes, security, interfaces, traffic] = await Promise.all([
    prisma.incident.findMany({ where: { startedAt: { gte: start, lt: end } }, select: { severity: true, detectedByNms: true, startedAt: true, closedAt: true } }),
    prisma.incident.findMany({ where: { closedAt: { gte: start, lt: end } }, select: { startedAt: true, closedAt: true } }),
    prisma.change.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { status: true } }),
    prisma.securityEvent.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { severity: true, flagsLegal: true, flagsPdpa: true, status: true } }),
    prisma.interface.count(),
    prisma.trafficDaily.findMany({ where: { date: { gte: start, lt: end } }, select: { id: true } }),
  ]);
  const mttrHours = closed.length
    ? Number((closed.reduce((sum, i) => sum + ((i.closedAt?.getTime() ?? 0) - i.startedAt.getTime()), 0) / closed.length / 3_600_000).toFixed(2))
    : null;
  const detectedPct = incidents.length ? Number(((incidents.filter((i) => i.detectedByNms).length / incidents.length) * 100).toFixed(1)) : null;
  const expected = interfaces * 7;
  const completenessPct = expected ? Number(((traffic.length / expected) * 100).toFixed(2)) : null;
  const rolledBack = changes.filter((c) => c.status === "rolled_back").length;
  const rollbackPct = changes.length ? Number(((rolledBack / changes.length) * 100).toFixed(1)) : null;
  const kpis: ReportKpi[] = [
    { code: "MTTR", label: "MTTR", target: "≤ 4 ชม.", value: mttrHours, unit: "ชม.", pass: mttrHours === null ? null : mttrHours <= 4, source: "FM-16" },
    { code: "detected", label: "% เหตุที่ NMS ตรวจพบก่อน", target: "เพิ่มขึ้นทุกไตรมาส", value: detectedPct, unit: "%", pass: null, source: "FM-15" },
    { code: "completeness", label: "ความครบถ้วนข้อมูลจราจร (7 วัน)", target: "ครบ 7 วัน", value: completenessPct, unit: "%", pass: completenessPct === null ? null : completenessPct >= 100, source: "AM-03" },
    { code: "rollback", label: "% การเปลี่ยนแปลงที่ต้องย้อนคืน", target: "≤ 5%", value: rollbackPct, unit: "%", pass: rollbackPct === null ? null : rollbackPct <= 5, source: "CM-13" },
  ];
  return {
    week,
    start: start.toISOString(),
    end: end.toISOString(),
    generatedAt: new Date().toISOString(),
    sections: {
      incidents: { total: incidents.length, closed: closed.length, mttrHours, detectedPct },
      changes: { total: changes.length, completed: changes.filter((c) => c.status === "completed").length, rolledBack, pendingApproval: changes.filter((c) => c.status === "pending_approval").length },
      security: { total: security.length, high: security.filter((s) => s.severity === "critical" || s.severity === "high").length, open: security.filter((s) => s.status !== "closed").length, legal: security.filter((s) => s.flagsLegal).length },
      accounting: { rows: traffic.length, expectedRows: expected, completenessPct },
    },
    kpis,
    notes: ["รายงานรายสัปดาห์เป็นการสรุปประกอบ — รายงานส่งราชการให้ใช้รายงานประจำเดือน"],
  };
}

/** สรุปรายปี (RPT-04) — read-only จากข้อมูลจริง */
export async function buildAnnualReport(year: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("year ไม่ถูกต้อง");
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const [incidents, closed, changes, security] = await Promise.all([
    prisma.incident.findMany({
      where: { startedAt: { gte: start, lt: end } },
      select: { severity: true, detectedByNms: true, startedAt: true, closedAt: true },
    }),
    prisma.incident.findMany({ where: { closedAt: { gte: start, lt: end } }, select: { startedAt: true, closedAt: true } }),
    prisma.change.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { status: true, createdAt: true } }),
    prisma.securityEvent.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { severity: true, createdAt: true } }),
  ]);
  const mttrHours = closed.length
    ? Number((closed.reduce((sum, i) => sum + ((i.closedAt?.getTime() ?? 0) - i.startedAt.getTime()), 0) / closed.length / 3_600_000).toFixed(2))
    : null;
  const detectedPct = incidents.length ? Number(((incidents.filter((i) => i.detectedByNms).length / incidents.length) * 100).toFixed(1)) : null;
  const rollbackPct = changes.length
    ? Number(((changes.filter((c) => c.status === "rolled_back").length / changes.length) * 100).toFixed(1))
    : null;
  const months = Array.from({ length: 12 }, (_, m) => {
    const monthStart = new Date(Date.UTC(year, m, 1));
    const monthEnd = new Date(Date.UTC(year, m + 1, 1));
    const inRange = (d: Date) => d >= monthStart && d < monthEnd;
    return {
      month: `${year}-${String(m + 1).padStart(2, "0")}`,
      incidents: incidents.filter((i) => inRange(i.startedAt)).length,
      changes: changes.filter((c) => inRange(c.createdAt)).length,
      security: security.filter((s) => inRange(s.createdAt)).length,
    };
  });
  const kpis: ReportKpi[] = [
    { code: "MTTR", label: "MTTR (ปี)", target: "≤ 4 ชม.", value: mttrHours, unit: "ชม.", pass: mttrHours === null ? null : mttrHours <= 4, source: "FM-16" },
    { code: "detected", label: "% เหตุที่ NMS ตรวจพบ", target: "เพิ่มขึ้นทุกไตรมาส", value: detectedPct, unit: "%", pass: null, source: "FM-15" },
    { code: "rollback", label: "% การเปลี่ยนแปลงที่ต้องย้อนคืน", target: "≤ 5%", value: rollbackPct, unit: "%", pass: rollbackPct === null ? null : rollbackPct <= 5, source: "CM-13" },
  ];
  return {
    year,
    start: start.toISOString(),
    end: end.toISOString(),
    generatedAt: new Date().toISOString(),
    months,
    totals: {
      incidents: incidents.length,
      closed: closed.length,
      changes: changes.length,
      rolledBack: changes.filter((c) => c.status === "rolled_back").length,
      security: security.length,
      securityHigh: security.filter((s) => s.severity === "critical" || s.severity === "high").length,
    },
    kpis,
    notes: ["รายงานรายปีเป็นการสรุปแนวโน้ม — ตรวจสอบกับรายงานประจำเดือนก่อนส่ง"],
  };
}
