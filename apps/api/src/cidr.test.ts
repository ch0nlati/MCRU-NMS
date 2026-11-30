import { describe, expect, test } from "bun:test";
import { hostList, intToIp, ipToInt, isAllowedIp, parseCidr } from "./cidr.ts";

describe("CIDR allow-list", () => {
  test("แปลง IPv4 ไป-กลับ", () => {
    expect(intToIp(ipToInt("192.168.1.10"))).toBe("192.168.1.10");
  });

  test("ยอมรับ private และ TEST-NET", () => {
    expect(parseCidr("192.168.10.0/24").ok).toBe(true);
    expect(parseCidr("10.0.0.0/30").ok).toBe(true);
    expect(parseCidr("203.0.113.0/30").ok).toBe(true);
    expect(parseCidr("127.0.0.1/32").ok).toBe(true);
  });

  test("ปฏิเสธ public, prefix กว้างเกิน, hosts เกิน", () => {
    expect(parseCidr("8.8.8.0/24").ok).toBe(false);
    expect(parseCidr("192.168.0.0/7").ok).toBe(false);
    expect(parseCidr("10.0.0.0/8").ok).toBe(false);
  });

  test("คำนวณ host ของ /30 และ /32", () => {
    const c30 = parseCidr("192.168.1.0/30");
    expect(c30.ok).toBe(true);
    if (c30.ok) {
      expect(c30.cidr.hostCount).toBe(2);
      expect(hostList(c30.cidr)).toEqual(["192.168.1.1", "192.168.1.2"]);
    }
    const c32 = parseCidr("127.0.0.1/32");
    expect(c32.ok).toBe(true);
    if (c32.ok) expect(hostList(c32.cidr)).toEqual(["127.0.0.1"]);
  });

  test("isAllowedIp ครอบช่วงที่กำหนด", () => {
    expect(isAllowedIp(ipToInt("10.1.2.3"))).toBe(true);
    expect(isAllowedIp(ipToInt("172.31.255.1"))).toBe(true);
    expect(isAllowedIp(ipToInt("1.1.1.1"))).toBe(false);
  });
});
