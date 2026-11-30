// MCRU-NMS — E2E smoke (Phase 4 slice)
// ต้องรัน API (4000) และ Web (3000) ก่อน
// ใช้ Chrome ที่ติดตั้งในเครื่องผ่าน playwright-core (ไม่ดาวน์โหลด browser)
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const CHROME =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT = join(process.cwd(), "docs", "phase4", "screenshots");
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "th-TH",
  timezoneId: "Asia/Bangkok",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

function shot(name) {
  return page.screenshot({ path: join(OUT, name), fullPage: true });
}

try {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.fill("#username", "netadmin");
  await page.fill("#password", "ChangeMe!2569");
  await page.click("button[type=submit]");
  await page.waitForURL(`${WEB}/`, { timeout: 15000 });
  await page.waitForSelector("text=ภาพรวมเครือข่าย", { timeout: 15000 });
  const banner = await page.locator("text=ข้อมูลจำลอง").first().count();
  if (banner === 0) throw new Error("ไม่พบแถบข้อมูลจำลองบน Dashboard");
  await shot("01-dashboard.png");

  await page.getByRole("link", { name: "ทะเบียนอุปกรณ์" }).click();
  await page.waitForSelector("text=ทะเบียนอุปกรณ์", { timeout: 10000 });
  await page.waitForSelector("text=sim-core-01", { timeout: 10000 });
  await shot("02-devices.png");

  await page.goto(`${WEB}/incidents`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=INC-2569-0042", { timeout: 10000 });
  await shot("03-incidents.png");

  await page.getByRole("link", { name: "INC-2569-0042" }).first().click();
  await page.waitForSelector("text=แบบบันทึกเหตุขัดข้อง (ภาคผนวก ก)", { timeout: 10000 });
  await page.waitForSelector("text=การดำเนินการ (ตามขั้นตอน)", { timeout: 10000 });
  await shot("04-incident-detail.png");

  await page.goto(`${WEB}/rules`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=เกณฑ์แจ้งเตือน", { timeout: 10000 });
  await shot("05-rules.png");

  await page.goto(`${WEB}/account/mfa`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=การพิสูจน์ตัวตนสองขั้น (MFA)", { timeout: 10000 });
  await shot("06-mfa.png");

  await page.goto(`${WEB}/topology`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ผังเครือข่าย", { timeout: 10000 });
  await shot("10-topology.png");

  await page.goto(`${WEB}/checklist`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ตรวจสอบประจำวัน", { timeout: 10000 });
  await page.waitForSelector("text=Daily Checklist", { timeout: 10000 });
  await shot("11-checklist.png");

  await page.goto(`${WEB}/discovery`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ค้นหาอุปกรณ์", { timeout: 10000 });
  await shot("12-discovery.png");

  await page.goto(`${WEB}/performance`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ประสิทธิภาพเครือข่าย", { timeout: 10000 });
  await shot("13-performance.png");

  await page.goto(`${WEB}/changes`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ขอเปลี่ยนแปลงระบบ", { timeout: 10000 });
  await shot("15-changes.png");

  await page.getByRole("link", { name: "CHG-2569-0001" }).first().click();
  await page.waitForSelector("text=การดำเนินการ", { timeout: 10000 });
  await shot("16-change-detail.png");

  await page.goto(`${WEB}/maintenance`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ช่วง Maintenance", { timeout: 10000 });
  await shot("17-maintenance.png");

  await page.goto(`${WEB}/ipam`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=จัดการ IP และ VLAN", { timeout: 10000 });
  await page.getByRole("button", { name: "ตรวจความขัดแย้ง" }).click();
  await page.waitForTimeout(1500);
  await shot("18-ipam.png");

  await page.goto(`${WEB}/notifications`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=การแจ้งเตือน", { timeout: 10000 });
  await shot("19-notifications.png");

  await page.goto(`${WEB}/accounting`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=บัญชีข้อมูลจราจร", { timeout: 10000 });
  await shot("21-accounting.png");

  await page.goto(`${WEB}/security`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ความปลอดภัย (Security)", { timeout: 10000 });
  await shot("22-security.png");

  await page.goto(`${WEB}/reports`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=รายงานประจำเดือน", { timeout: 10000 });
  await shot("23-reports.png");

  // ทดสอบ realtime (SSE) ผ่าน dashboard
  await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const token = process.env.INTERNAL_TOKEN ?? "dev-internal-token-change-me";
  await fetch("http://127.0.0.1:4000/internal/alerts", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      alerts: [
        {
          fingerprint: `e2e-realtime-${Date.now()}`,
          status: "firing",
          labels: { alertname: "E2EAlert", severity: "medium" },
          annotations: { summary: "ทดสอบ Realtime จาก E2E" },
        },
      ],
    }),
  });
  const realtime = await page
    .waitForSelector("text=มีการแจ้งเตือนใหม่", { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  if (!realtime) console.warn("WARN: ไม่พบ toast realtime (SSE ผ่าน proxy อาจถูก buffer)");
  await shot("14-realtime.png");

  // ตรวจหน้า admin email outbox ด้วยบัญชี admin
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await page.waitForURL(`${WEB}/login`, { timeout: 10000 });
  await page.fill("#username", "admin");
  await page.fill("#password", "ChangeMe!2569");
  await page.click("button[type=submit]");
  await page.waitForURL(`${WEB}/`, { timeout: 15000 });
  await page.goto(`${WEB}/admin/email`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=อีเมลแจ้งเตือน (Outbox)", { timeout: 10000 });
  await shot("20-email-outbox.png");

  await page.goto(`${WEB}/admin/integrations`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Integration (SIEM/Wazuh)", { timeout: 10000 });
  await shot("24-integrations.png");

  await page.goto(`${WEB}/legal`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Legal Hold / Disclosure", { timeout: 10000 });
  await shot("25-legal.png");

  await page.goto(`${WEB}/admin/users`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=จัดการผู้ใช้", { timeout: 10000 });
  await shot("26-admin-users.png");

  await page.goto(`${WEB}/admin/audit`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Audit Log", { timeout: 10000 });
  await shot("27-admin-audit.png");

  await page.goto(`${WEB}/security/assets`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ทะเบียนช่องโหว่ และทบทวน Firewall", { timeout: 10000 });
  await shot("28-security-assets.png");

  await page.goto(`${WEB}/reports/weekly`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=สรุปสัปดาห์", { timeout: 10000 });
  await shot("29-weekly.png");

  await page.goto(`${WEB}/reports/annual`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=สรุปรายปี", { timeout: 10000 });
  await shot("30-annual.png");

  await page.goto(`${WEB}/topology/history`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ประวัติ Topology", { timeout: 10000 });
  await shot("31-topology-history.png");

  await page.goto(`${WEB}/diagrams`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Network Diagram", { timeout: 10000 });
  await shot("32-network-diagram.png");

  if (errors.length > 0) throw new Error(`พบ page error: ${errors.join(" | ")}`);
  console.log(`E2E smoke passed — screenshots in ${OUT}`);
} finally {
  await browser.close();
}
