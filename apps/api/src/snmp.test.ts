import { describe, expect, test } from "bun:test";
import { parseLldpTable } from "./snmpCollector.ts";

describe("LLDP parser", () => {
  test("แปลง lldpRemTable เป็น neighbors", () => {
    const table = {
      "12345.3.1": { 7: "Gi0/1", 9: "access-01" },
      "12345.4.1": { 7: Buffer.from("Gi0/2\0"), 9: Buffer.from("core-02\0") },
    };
    expect(parseLldpTable(table)).toEqual([
      { sysName: "access-01", portId: "Gi0/1", localPortNum: 3 },
      { sysName: "core-02", portId: "Gi0/2", localPortNum: 4 },
    ]);
  });

  test("ข้ามแถวที่ไม่มี sysName", () => {
    expect(parseLldpTable({ "1.2.1": { 7: "x" } })).toEqual([]);
    expect(parseLldpTable({})).toEqual([]);
  });
});
