/**
 * Collector / Metrics Provider
 * - prometheus: อ่านจาก PROMETHEUS_URL
 * - simulated: ข้อมูลจำลองสำหรับ dev/test เท่านั้น (ห้ามใช้ production)
 * - none: ไม่มีแหล่งข้อมูล
 */
import { config } from "./config.ts";

export type SeriesPoint = { t: number; v: number };
export type ProviderName = "prometheus" | "simulated" | "none";

export function providerName(): ProviderName {
  const p = config.metricsProvider;
  if (p === "prometheus" || p === "simulated" || p === "none") return p;
  return "none";
}

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** ชุดข้อมูล Utilization (%) 24 ชม. แบบ deterministic (5 นาที/จุด) */
export function simulatedLinkSeries(key: string, points = 288, endMs = Date.now(), stepMs = 300_000): SeriesPoint[] {
  const seed = hash(key);
  const base = 30 + (seed % 25);
  const amp = 12 + ((seed >>> 8) % 12);
  const out: SeriesPoint[] = [];
  for (let i = 0; i < points; i++) {
    const t = endMs - (points - 1 - i) * stepMs;
    const hour = Number(
      new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", hour: "2-digit", hour12: false }).format(new Date(t)),
    );
    const phase = ((hour - 9 + 24) % 24) / 24;
    const noise = (((seed * (i + 1)) % 100) / 100 - 0.5) * 3.5;
    out.push({ t, v: clamp(base + amp * Math.sin(2 * Math.PI * phase) + noise, 3, 96) });
  }
  return out;
}

/** ตัวอย่างรายเดือนสำหรับ 95th (5 นาที × 30 วัน = 8,640 ค่า) */
export function simulatedMonthlySamples(key: string, days = 30): number[] {
  const points = days * 288;
  return simulatedLinkSeries(key, points).map((p) => p.v);
}

export function simulatedAvailability(key: string, totalMinutes = 43_200) {
  const seed = hash(key);
  const downMinutes = 20 + (seed % 120); // 20–139 นาที/เดือน
  const availability = ((totalMinutes - downMinutes) / totalMinutes) * 100;
  return { availabilityPct: Number(availability.toFixed(3)), downMinutes, totalMinutes, targetPct: 99.5 };
}

export function simulatedApMetrics() {
  return { total: 40, online: 38, clients: 1284 };
}

/** สถานะอุปกรณ์ — simulated ใช้ชื่อ sim-ap ที่มี alert ค้างเป็น offline */
export function simulatedDeviceHealth(devices: Array<{ id: string; name: string }>) {
  return new Map(
    devices.map((d) => {
      const offline = d.name.includes("sim-ap-aks-114");
      return [d.id, { online: !offline, warning: false }];
    }),
  );
}

export type DeviceHealth = { online: boolean; warning: boolean };

async function prometheusQuery(query: string): Promise<Array<{ metric: Record<string, string>; value: [number, string] }> | null> {
  if (!config.prometheusUrl) return null;
  try {
    const url = new URL("/api/v1/query", config.prometheusUrl);
    url.searchParams.set("query", query);
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; data?: { result?: Array<{ metric: Record<string, string>; value: [number, string] }> } };
    if (body.status !== "success") return null;
    return body.data?.result ?? [];
  } catch {
    return null;
  }
}

/** สถานะอุปกรณ์จาก Prometheus (`up{instance=...}`) — คืน null เมื่ออ่านไม่ได้ */
export async function getDeviceHealth(devices: Array<{ id: string; name: string; mgmtIp: string }>): Promise<Map<string, DeviceHealth> | null> {
  const provider = providerName();
  if (provider === "none") return null;
  if (provider === "simulated") return simulatedDeviceHealth(devices);

  const result = await prometheusQuery("up");
  if (!result) return null;
  const byIp = new Map<string, boolean>();
  for (const r of result) {
    const instance = r.metric.instance?.split(":")[0];
    if (instance) byIp.set(instance, r.value[1] === "1");
  }
  const map = new Map<string, DeviceHealth>();
  for (const d of devices) map.set(d.id, { online: byIp.get(d.mgmtIp) ?? false, warning: false });
  return map;
}

let statusCache: { at: number; value: Awaited<ReturnType<typeof buildProviderStatus>> } | null = null;
const STATUS_TTL_MS = 10_000;

async function buildProviderStatus() {
  const provider = providerName();
  if (provider === "simulated") {
    return { provider, healthy: true, note: "โหมดข้อมูลจำลองสำหรับพัฒนา — ไม่ใช่ค่าจากอุปกรณ์จริง", url: null as string | null };
  }
  if (provider === "none") {
    return { provider, healthy: false, note: "ยังไม่ได้ตั้งค่า PROMETHEUS_URL", url: null };
  }
  const probe = await prometheusQuery("vector(1)");
  return {
    provider,
    healthy: Boolean(probe),
    note: probe ? "เชื่อม Prometheus ได้" : "เชื่อม Prometheus ไม่ได้ (timeout/URL ผิด)",
    url: config.prometheusUrl,
  };
}

export async function getProviderStatus() {
  if (statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value;
  const value = await buildProviderStatus();
  statusCache = { at: Date.now(), value };
  return value;
}

/* -------------------- Prometheus adapter -------------------- */

function escapeProm(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&");
}

async function prometheusQueryRange(
  baseUrl: string,
  query: string,
  startSec: number,
  endSec: number,
  stepSec: number,
): Promise<SeriesPoint[] | null> {
  try {
    const url = new URL("/api/v1/query_range", baseUrl);
    url.searchParams.set("query", query);
    url.searchParams.set("start", String(startSec));
    url.searchParams.set("end", String(endSec));
    url.searchParams.set("step", String(stepSec));
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; data?: { result?: Array<{ values?: Array<[number, string]> }> } };
    if (body.status !== "success") return null;
    const values = body.data?.result?.[0]?.values ?? [];
    return values
      .map(([ts, raw]) => ({ t: ts * 1000, v: Number(raw) }))
      .filter((p) => Number.isFinite(p.v));
  } catch {
    return null;
  }
}

async function prometheusQueryScalar(baseUrl: string, query: string): Promise<number | null> {
  try {
    const url = new URL("/api/v1/query", baseUrl);
    url.searchParams.set("query", query);
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; data?: { result?: Array<{ value?: [number, string] }> } };
    if (body.status !== "success") return null;
    const raw = body.data?.result?.[0]?.value?.[1];
    if (raw === undefined) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function utilizationExpr(instance: string, ifName: string, speedMbps: number): string {
  const inst = escapeProm(instance);
  const ifn = escapeProm(ifName);
  const inRate = `rate(ifHCInOctets{instance=~"${inst}(:.*)?",ifName="${ifn}"}[5m])`;
  const outRate = `rate(ifHCOutOctets{instance=~"${inst}(:.*)?",ifName="${ifn}"}[5m])`;
  return `((${inRate} + ${outRate}) * 8) / (${speedMbps} * 1000000) * 100`;
}

/** Utilization 24 ชม. จาก Prometheus (คืน null เมื่ออ่านไม่ได้/ไม่มีข้อมูล) */
export async function prometheusUtilization(
  baseUrl: string,
  instance: string,
  ifName: string,
  speedMbps: number,
  minutes = 1440,
  stepSec = 300,
): Promise<SeriesPoint[] | null> {
  const end = Math.floor(Date.now() / 1000);
  const start = end - minutes * 60;
  const series = await prometheusQueryRange(baseUrl, utilizationExpr(instance, ifName, speedMbps), start, end, stepSec);
  if (!series || series.length === 0) return null;
  return series;
}

/** 95th Percentile 30 วันด้วย PromQL subquery */
export async function prometheusP95(
  baseUrl: string,
  instance: string,
  ifName: string,
  speedMbps: number,
  days = 30,
): Promise<number | null> {
  const inst = escapeProm(instance);
  const ifn = escapeProm(ifName);
  const expr = `quantile_over_time(0.95, (rate(ifHCInOctets{instance=~"${inst}(:.*)?",ifName="${ifn}"}[5m]) + rate(ifHCOutOctets{instance=~"${inst}(:.*)?",ifName="${ifn}"}[5m]))[${days}d:5m]) * 8 / (${speedMbps} * 1000000) * 100`;
  return prometheusQueryScalar(baseUrl, expr);
}

/** Availability จาก `up` (เฉลี่ยทุก target) — ใช้เมื่อยังไม่มี mapping ต่อลิงก์ */
export async function prometheusAvailability(baseUrl: string, days = 30): Promise<number | null> {
  return prometheusQueryScalar(baseUrl, `avg(avg_over_time(up[${days}d])) * 100`);
}

export type PrometheusAvailabilityTarget = {
  instance: string;
  job: string;
  availabilityPct: number;
  currentUp: boolean;
};

/** Per-target 30-day availability from Prometheus `up`, for the KPI drill-down. */
export async function prometheusAvailabilityTargets(baseUrl: string, days = 30): Promise<PrometheusAvailabilityTarget[] | null> {
  const query = async (expr: string) => {
    try {
      const url = new URL("/api/v1/query", baseUrl);
      url.searchParams.set("query", expr);
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const body = (await res.json()) as { status?: string; data?: { result?: Array<{ metric: Record<string, string>; value: [number, string] }> } };
      if (body.status !== "success") return null;
      return body.data?.result ?? [];
    } catch {
      return null;
    }
  };
  const [historical, current] = await Promise.all([
    query(`avg by (instance, job) (avg_over_time(up[${days}d])) * 100`),
    query("max by (instance, job) (up)"),
  ]);
  if (!historical || !current) return null;
  const currentByKey = new Map(current.map((r) => [`${r.metric.instance ?? ""}|${r.metric.job ?? ""}`, r.value[1] === "1"]));
  return historical
    .map((r) => {
      const instance = r.metric.instance ?? "";
      const job = r.metric.job ?? "";
      const raw = Number(r.value[1]);
      if (!Number.isFinite(raw)) return null;
      return {
        instance,
        job,
        availabilityPct: Number(Math.max(0, Math.min(100, raw)).toFixed(3)),
        currentUp: currentByKey.get(`${instance}|${job}`) ?? false,
      };
    })
    .filter((r): r is PrometheusAvailabilityTarget => r !== null)
    .sort((a, b) => a.availabilityPct - b.availabilityPct || a.instance.localeCompare(b.instance));
}
