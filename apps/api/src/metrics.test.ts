import { describe, expect, test } from "bun:test";
import { percentile95 } from "@mcru/shared";
import { simulatedApMetrics, simulatedAvailability, simulatedLinkSeries, simulatedMonthlySamples } from "./metrics.ts";

describe("Metrics provider (simulated)", () => {
  test("series 24 ชม. = 288 จุด และค่า Utilization อยู่ในช่วงที่สมเหตุสมผล", () => {
    const series = simulatedLinkSeries("sim-core-01:Gi1/0/1");
    expect(series).toHaveLength(288);
    for (const p of series) {
      expect(p.v).toBeGreaterThanOrEqual(3);
      expect(p.v).toBeLessThanOrEqual(96);
      expect(p.t).toBeGreaterThan(0);
    }
    expect(series[0]!.t).toBeLessThan(series[287]!.t);
  });

  test("ค่าคงที่เมื่อเรียกซ้ำด้วย key เดียวกัน (deterministic)", () => {
    const a = simulatedLinkSeries("key-x");
    const b = simulatedLinkSeries("key-x");
    expect(a.map((p) => p.v)).toEqual(b.map((p) => p.v));
  });

  test("ตัวอย่างรายเดือน 8,640 ค่า และ 95th อยู่ในช่วง", () => {
    const samples = simulatedMonthlySamples("sim-core-01:Gi1/0/1");
    expect(samples).toHaveLength(8640);
    const p95 = percentile95(samples);
    expect(p95).toBeGreaterThan(30);
    expect(p95).toBeLessThanOrEqual(96);
  });

  test("Availability อยู่ในช่วง 99.5–100 และ down สอดคล้องสูตร", () => {
    const a = simulatedAvailability("2026-11:wan");
    expect(a.availabilityPct).toBeGreaterThanOrEqual(99.5);
    expect(a.availabilityPct).toBeLessThanOrEqual(100);
    expect(a.downMinutes).toBeGreaterThanOrEqual(20);
    expect(a.totalMinutes).toBe(43200);
  });

  test("AP metrics มีความสอดคล้อง", () => {
    const ap = simulatedApMetrics();
    expect(ap.online).toBeLessThanOrEqual(ap.total);
    expect(ap.clients).toBeGreaterThan(0);
  });
});
