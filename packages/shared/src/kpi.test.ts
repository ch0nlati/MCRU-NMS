import { describe, expect, test } from "bun:test";
import {
  availabilityPct,
  counterDelta,
  mttrMinutes,
  percentile95,
  requiredBandwidthMbps,
  speedBpsFromIfHighSpeed,
  sustainedOverThreshold,
  throughputBps,
  utilizationPct,
} from "./kpi.ts";

describe("KPI ตามคู่มือ 3.2.2", () => {
  test("ตัวอย่าง 10 Gbps: Δ112.5e9 bytes, 300s → 3 Gbps, 30%", () => {
    const bps = throughputBps(112_500_000_000n, 300);
    expect(bps).toBe(3_000_000_000);
    expect(utilizationPct(bps, 10_000_000_000)).toBeCloseTo(30, 6);
  });

  test("32-bit counter wrap", () => {
    const prev = 4294967295n - 1000n;
    const { delta, kind } = counterDelta(prev, 500n, 32);
    expect(kind).toBe("wrap");
    expect(delta).toBe(1501n);
  });

  test("64-bit ปกติ", () => {
    const { delta, kind } = counterDelta(10_000_000_000n, 11_200_000_000n, 64);
    expect(kind).toBe("normal");
    expect(delta).toBe(1_200_000_000n);
  });

  test("reset หลังรีบูต → ใช้ค่าปัจจุบัน", () => {
    const { delta, kind } = counterDelta(9_000_000_000n, 1_000_000n, 64);
    expect(kind).toBe("reset");
    expect(delta).toBe(1_000_000n);
  });

  test("ifHighSpeed 10000 Mbps = 10 Gbps (ifSpeed เก็บไม่ได้)", () => {
    expect(speedBpsFromIfHighSpeed(10000)).toBe(10_000_000_000);
  });

  test("95th จาก 8,640 ค่า ตัด 5% (432)", () => {
    const values = Array.from({ length: 8640 }, (_, i) => ((i * 7919) % 10000) + Math.floor(i / 100));
    const sorted = [...values].sort((a, b) => a - b);
    expect(percentile95(values)).toBe(sorted[8640 - 432 - 1] as number);
  });

  test("Availability 43,200 นาที down 90 นาที = 99.7917%", () => {
    expect(availabilityPct(43200, 90)).toBeCloseTo(99.7916666667, 6);
  });

  test("MTTR = 90/2 = 45 นาที", () => {
    expect(mttrMinutes(90, 2)).toBe(45);
    expect(mttrMinutes(0, 0)).toBeNull();
  });

  test("แบนด์วิดท์ที่ต้องการ = 8000 × 1.5 × 1.3 = 15,600 Mbps", () => {
    expect(requiredBandwidthMbps(8000, 1.5, 0.3)).toBe(15600);
  });

  test("Utilization > 80% ต่อเนื่อง ≥ 15 นาที", () => {
    const samples = Array.from({ length: 20 }, (_, i) => ({
      value: 90,
      atMs: i * 60_000,
    }));
    expect(sustainedOverThreshold(samples, 80, 15 * 60)).toBe(true);
    expect(sustainedOverThreshold(samples.slice(0, 10), 80, 15 * 60)).toBe(false);
  });
});
