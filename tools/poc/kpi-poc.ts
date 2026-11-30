// MCRU-NMS — PoC: ตรรกะ KPI / Counter / Hash chain (ไม่แตะอุปกรณ์จริง)
// รัน: bun run tools/poc/kpi-poc.ts
// วัตถุประสงค์: พิสูจน์สูตรตามคู่มือ 3.2.2 และการจัดการ counter 32/64-bit + audit hash chain

type Case = { name: string; ok: boolean; detail: string };
const results: Case[] = [];
function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail}`);
}

const MAX32 = 4294967295n; // 2^32 - 1

/** คำนวณ delta ของ counter พร้อมจัดการ wrap (32-bit) และ reset */
function counterDelta(prev: bigint, curr: bigint, bits: 32 | 64): { delta: bigint; kind: "normal" | "wrap" | "reset" } {
  if (curr >= prev) return { delta: curr - prev, kind: "normal" };
  if (bits === 32) {
    const wrapped = (MAX32 - prev) + 1n + curr;
    // ถ้า wrapped ใหญ่ผิดปกติ (เกือบเต็มช่วง) ให้ถือว่า reset
    if (wrapped < MAX32 / 2n) return { delta: wrapped, kind: "wrap" };
  }
  return { delta: curr, kind: "reset" };
}

function bps(deltaBytes: bigint, dtSec: number): number {
  return Number(deltaBytes * 8n) / dtSec;
}
function utilization(pct: number, speedBps: number): number {
  return (pct / speedBps) * 100;
}

// 1) ตัวอย่างในคู่มือ 3.2.2: 10 Gbps, Δ=112,500,000,000 bytes, Δt=300s → 3 Gbps = 30%
{
  const b = bps(112_500_000_000n, 300);
  const u = utilization(b, 10_000_000_000);
  check("example-10g", Math.abs(b - 3_000_000_000) < 1 && Math.abs(u - 30) < 0.01, `bps=${b} util=${u.toFixed(2)}%`);
}

// 2) 32-bit counter wrap (เช่นพอร์ต 1G ที่อ่านทุก 5 นาทีไม่ควรใช้ 32-bit แต่ต้องคำนวณถูกถ้าหลุดมา)
{
  const prev = MAX32 - 1000n;
  const curr = 500n;
  const { delta, kind } = counterDelta(prev, curr, 32);
  check("wrap-32bit", kind === "wrap" && delta === 1501n, `delta=${delta} kind=${kind}`);
}

// 3) 64-bit ปกติ ไม่ wrap
{
  const { delta, kind } = counterDelta(10_000_000_000n, 11_200_000_000n, 64);
  check("normal-64bit", kind === "normal" && delta === 1_200_000_000n, `delta=${delta}`);
}

// 4) Counter reset หลังอุปกรณ์รีบูต → ใช้ค่าปัจจุบันเป็น delta และติดธง reset
{
  const { delta, kind } = counterDelta(9_000_000_000n, 1_000_000n, 64);
  check("reset-after-reboot", kind === "reset" && delta === 1_000_000n, `delta=${delta} kind=${kind}`);
}

// 5) ifSpeed เก็บได้สูงสุด ~4.29 Gbps → ต้องใช้ ifHighSpeed กับ 10G/100G
{
  const ifSpeedMax = 4294967295; // bps
  const ifHighSpeed10g = 10000; // Mbps
  const speedFromHigh = ifHighSpeed10g * 1_000_000;
  check(
    "ifhighspeed-10g",
    ifSpeedMax < 10_000_000_000 && speedFromHigh === 10_000_000_000,
    `ifSpeedMax=${(ifSpeedMax / 1e9).toFixed(2)}Gbps, ifHighSpeed→${(speedFromHigh / 1e9).toFixed(0)}Gbps`,
  );
}

// 6) 95th percentile: 8,640 ค่า (5 นาที × 30 วัน) — ตัด 5% สูงสุด (432 ค่า)
{
  const n = 8640;
  const values: number[] = [];
  for (let i = 0; i < n; i++) {
    // ลำดับที่แน่นอน (deterministic) และมีค่าซ้ำบ้างเหมือนข้อมูลจริง
    values.push(((i * 7919) % 10000) + Math.floor(i / 100));
  }
  const sorted = [...values].sort((a, b) => a - b);
  const drop = Math.floor(n * 0.05); // 432
  const manual = sorted[n - drop - 1]; // ค่าสูงสุดที่เหลือ
  const discIndex = Math.ceil(0.95 * n) - 1; // semantics ของ percentile_disc
  const disc = sorted[discIndex];
  check(
    "p95-8640",
    manual === disc && drop === 432,
    `drop=${drop}, index=${discIndex}, p95=${manual}`,
  );
}

// 7) Availability: เดือน 30 วัน = 43,200 นาที, down 90 นาที → 99.79%
{
  const total = 43_200;
  const down = 90;
  const av = ((total - down) / total) * 100;
  check("availability-30d", Math.abs(av - 99.7916666667) < 1e-6, `availability=${av.toFixed(4)}%`);
}

// 8) MTTR: down รวม 90 นาที 2 ครั้ง → 45 นาที
{
  const mttr = 90 / 2;
  check("mttr", mttr === 45, `mttr=${mttr} นาที`);
}

// 9) Audit hash chain: ตรวจการแก้ไขย้อนหลังได้
{
  const enc = new TextEncoder();
  const sha256 = async (s: string) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  const log: { seq: number; action: string; prev: string; hash: string }[] = [];
  let prev = "genesis";
  for (let i = 1; i <= 100; i++) {
    const action = `user=${i % 5} act=update entity=${i}`;
    const hash = await sha256(`${prev}|${i}|${action}`);
    log.push({ seq: i, action, prev, hash });
    prev = hash;
  }
  // ตรวจปกติ
  let ok = true;
  for (let i = 1; i < log.length; i++) {
    if (log[i].prev !== log[i - 1].hash) ok = false;
  }
  // แก้ไข record 50 → ต้องตรวจพบ
  const tampered = log.map((r) => ({ ...r }));
  tampered[49].action = "user=9 act=delete entity=50";
  let detected = false;
  for (let i = 1; i < tampered.length; i++) {
    const expect = await sha256(`${tampered[i].prev}|${tampered[i].seq}|${tampered[i].action}`);
    if (expect !== tampered[i].hash) { detected = true; break; }
  }
  check("audit-hash-chain", ok && detected, `chainOK=${ok}, tamperDetected=${detected}`);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(", "));
  process.exit(1);
}
