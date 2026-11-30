import { describe, expect, test } from "bun:test";
import { prometheusAvailability, prometheusP95, prometheusUtilization } from "./metrics.ts";

function mockPrometheus() {
  return Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/v1/query_range") {
        return Response.json({
          status: "success",
          data: { result: [{ metric: {}, values: [[1700000000, "40"], [1700000300, "50.5"]] }] },
        });
      }
      if (url.pathname === "/api/v1/query") {
        const query = url.searchParams.get("query") ?? "";
        const value = query.includes("avg_over_time") ? "99.9" : "55.5";
        return Response.json({ status: "success", data: { result: [{ metric: {}, value: [1700000000, value] }] } });
      }
      return new Response("not found", { status: 404 });
    },
  });
}

describe("Prometheus adapter", () => {
  test("อ่าน utilization จาก query_range และแปลงเป็นจุดเวลา", async () => {
    const server = mockPrometheus();
    try {
      const series = await prometheusUtilization(`http://127.0.0.1:${server.port}`, "192.0.2.10", "Gi1/0/1", 10000);
      expect(series).not.toBeNull();
      expect(series).toHaveLength(2);
      expect(series![0]!.v).toBe(40);
      expect(series![1]!.v).toBe(50.5);
      expect(series![1]!.t).toBeGreaterThan(series![0]!.t);
    } finally {
      server.stop(true);
    }
  });

  test("อ่าน 95th และ availability จาก PromQL", async () => {
    const server = mockPrometheus();
    try {
      const base = `http://127.0.0.1:${server.port}`;
      expect(await prometheusP95(base, "192.0.2.10", "Gi1/0/1", 10000)).toBe(55.5);
      expect(await prometheusAvailability(base)).toBe(99.9);
    } finally {
      server.stop(true);
    }
  });

  test("คืน null เมื่อ Prometheus ตอบผิดพลาด", async () => {
    const server = Bun.serve({ port: 0, fetch: () => new Response("boom", { status: 500 }) });
    try {
      const base = `http://127.0.0.1:${server.port}`;
      expect(await prometheusUtilization(base, "192.0.2.10", "Gi1/0/1", 10000)).toBeNull();
      expect(await prometheusP95(base, "192.0.2.10", "Gi1/0/1", 10000)).toBeNull();
      expect(await prometheusAvailability(base)).toBeNull();
    } finally {
      server.stop(true);
    }
  });
});
