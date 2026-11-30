/** IPv4 CIDR (เฉพาะที่จำเป็นสำหรับ Discovery Allow-list) */

export type ParsedCidr = {
  network: number;
  prefix: number;
  first: number;
  last: number;
  hostCount: number;
};

export type CidrResult = { ok: true; cidr: ParsedCidr } | { ok: false; error: string };

const MAX_HOSTS = 1024;

const ALLOWED_RANGES: Array<{ network: number; prefix: number }> = [
  { network: ipToInt("10.0.0.0"), prefix: 8 },
  { network: ipToInt("172.16.0.0"), prefix: 12 },
  { network: ipToInt("192.168.0.0"), prefix: 16 },
  { network: ipToInt("127.0.0.0"), prefix: 8 },
  // TEST-NET สำหรับเอกสาร/ทดสอบ (RFC 5737)
  { network: ipToInt("192.0.2.0"), prefix: 24 },
  { network: ipToInt("198.51.100.0"), prefix: 24 },
  { network: ipToInt("203.0.113.0"), prefix: 24 }
];

export function ipToInt(ip: string): number {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) throw new Error("IPv4 ไม่ถูกต้อง");
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) throw new Error("IPv4 ไม่ถูกต้อง");
    const n = Number(part);
    if (n < 0 || n > 255) throw new Error("IPv4 ไม่ถูกต้อง");
    value = (value << 8) | n;
  }
  return value >>> 0;
}

export function intToIp(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join(".");
}

function mask(prefix: number): number {
  if (prefix === 0) return 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function isAllowedIp(ip: number): boolean {
  return ALLOWED_RANGES.some((r) => ((ip & mask(r.prefix)) >>> 0) === r.network);
}

export function parseCidr(input: string): CidrResult {
  const text = input.trim();
  const parts = text.split("/");
  if (parts.length !== 2) return { ok: false, error: "รูปแบบต้องเป็น IPv4/prefix เช่น 192.168.10.0/24" };
  const [ipText, prefixText] = parts;
  if (!prefixText || !/^\d{1,2}$/.test(prefixText)) return { ok: false, error: "prefix ต้องเป็นตัวเลข 0–32" };
  const prefix = Number(prefixText);
  if (prefix < 8 || prefix > 32) return { ok: false, error: "อนุญาต prefix 8–32 (กันการสแกนกว้างเกินไป)" };

  let ip: number;
  try {
    ip = ipToInt(ipText ?? "");
  } catch {
    return { ok: false, error: "IPv4 ไม่ถูกต้อง" };
  }
  const network = (ip & mask(prefix)) >>> 0;
  const broadcast = (network | (~mask(prefix) >>> 0)) >>> 0;
  const first = prefix >= 31 ? network : network + 1;
  const last = prefix >= 31 ? broadcast : broadcast - 1;
  const hostCount = last - first + 1;

  if (hostCount <= 0) return { ok: false, error: "ช่วง IP ไม่มี host ที่ใช้งานได้" };
  if (hostCount > MAX_HOSTS) return { ok: false, error: `ช่วง IP ใหญ่เกินไป (สูงสุด ${MAX_HOSTS} hosts ต่อครั้ง)` };
  if (!isAllowedIp(first) || !isAllowedIp(last)) {
    return { ok: false, error: "อนุญาตเฉพาะ Private (10/8, 172.16/12, 192.168/16), Loopback หรือ TEST-NET (RFC 5737)" };
  }
  return { ok: true, cidr: { network, prefix, first, last, hostCount } };
}

export function hostList(cidr: ParsedCidr): string[] {
  const out: string[] = [];
  for (let ip = cidr.first; ip <= cidr.last; ip++) out.push(intToIp(ip));
  return out;
}
