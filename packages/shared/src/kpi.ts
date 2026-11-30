/**
 * สูตร KPI ตามคู่มือ 3.2.2 — ตรรกะบริสุทธิ์ (ทดสอบได้โดยไม่ต้องมีฐานข้อมูล)
 * อ้างอิง: docs/phase1/02-manual-to-system-mapping.md ส่วน C
 */

export type CounterBits = 32 | 64;
export type CounterKind = "normal" | "wrap" | "reset";

const MAX_32 = 4294967295n; // 2^32 - 1
const MAX_64 = 18446744073709551615n; // 2^64 - 1

export function counterMax(bits: CounterBits): bigint {
  return bits === 32 ? MAX_32 : MAX_64;
}

/**
 * ผลต่างของตัวนับ พร้อมจัดการ wrap (32-bit) และ reset (อุปกรณ์รีบูต)
 * - curr >= prev → normal
 * - curr < prev และเป็น 32-bit และผลต่างหลัง wrap สมเหตุสมผล → wrap
 * - กรณีอื่น → reset (ใช้ค่าปัจจุบันเป็น delta)
 */
export function counterDelta(
  prev: bigint,
  curr: bigint,
  bits: CounterBits,
): { delta: bigint; kind: CounterKind } {
  if (curr >= prev) return { delta: curr - prev, kind: "normal" };
  if (bits === 32) {
    const wrapped = MAX_32 - prev + 1n + curr;
    if (wrapped > 0n && wrapped < MAX_32 / 2n) return { delta: wrapped, kind: "wrap" };
  }
  return { delta: curr, kind: "reset" };
}

/** Throughput (bps) = (Δbytes × 8) ÷ Δt(วินาที) */
export function throughputBps(deltaBytes: bigint, deltaSeconds: number): number {
  if (deltaSeconds <= 0) throw new Error("deltaSeconds ต้องมากกว่า 0");
  return Number(deltaBytes * 8n) / deltaSeconds;
}

/** Utilization (%) = throughput ÷ ความเร็วพอร์ต(bps) × 100 */
export function utilizationPct(throughput: number, speedBps: number): number {
  if (speedBps <= 0) throw new Error("speedBps ต้องมากกว่า 0");
  return (throughput / speedBps) * 100;
}

/** ความเร็วพอร์ตจาก ifHighSpeed (Mbps) → bps */
export function speedBpsFromIfHighSpeed(mbps: number): number {
  return mbps * 1_000_000;
}

/**
 * 95th Percentile ตามคู่มือ: เรียงค่าน้อย→มาก ตัดค่าสูงสุด 5%
 * แล้วค่าสูงสุดที่เหลือคือ p95 (semantics เดียวกับ PostgreSQL percentile_disc(0.95))
 */
export function percentile95(values: readonly number[]): number {
  if (values.length === 0) throw new Error("ไม่มีข้อมูลสำหรับคำนวณ p95");
  const sorted = [...values].sort((a, b) => a - b);
  const drop = Math.floor(sorted.length * 0.05);
  const index = sorted.length - drop - 1;
  return sorted[index] as number;
}

/** Availability (%) = ((เวลาทั้งหมด − downtime) ÷ เวลาทั้งหมด) × 100 */
export function availabilityPct(totalMinutes: number, downMinutes: number): number {
  if (totalMinutes <= 0) throw new Error("totalMinutes ต้องมากกว่า 0");
  const down = Math.min(Math.max(downMinutes, 0), totalMinutes);
  return ((totalMinutes - down) / totalMinutes) * 100;
}

/** MTTR = ผลรวมเวลาแก้ไข ÷ จำนวนครั้ง (นาที) — null เมื่อไม่มีเหตุ */
export function mttrMinutes(totalDownMinutes: number, incidentCount: number): number | null {
  if (incidentCount <= 0) return null;
  return totalDownMinutes / incidentCount;
}

/** แบนด์วิดท์ที่ต้องการ (Mbps) = ผู้ใช้พร้อมกันสูงสุด × เฉลี่ย/คน × (1 + เผื่อ) */
export function requiredBandwidthMbps(
  concurrentUsers: number,
  avgMbpsPerUser: number,
  growthRatio: number,
): number {
  return concurrentUsers * avgMbpsPerUser * (1 + growthRatio);
}

/** ตรวจว่าเกินเกณฑ์ Utilization ต่อเนื่องหรือไม่ (ค่าเป็น % และเวลาเป็นวินาที) */
export function sustainedOverThreshold(
  samples: readonly { value: number; atMs: number }[],
  thresholdPct: number,
  durationSec: number,
): boolean {
  if (samples.length === 0) return false;
  const sorted = [...samples].sort((a, b) => a.atMs - b.atMs);
  const needMs = durationSec * 1000;
  let startMs: number | null = null;
  for (const s of sorted) {
    if (s.value > thresholdPct) {
      if (startMs === null) startMs = s.atMs;
      if (s.atMs - startMs >= needMs) return true;
    } else {
      startMs = null;
    }
  }
  return false;
}
