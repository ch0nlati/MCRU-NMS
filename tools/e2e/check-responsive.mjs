// ตรวจว่าไม่มี horizontal overflow ในหน้าหลักทุกความกว้าง 390–1024
// และบันทึกภาพมือถือไว้เป็นหลักฐาน
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const CHROME = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT = join(process.cwd(), "docs", "phase4", "screenshots");
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 856, height: 900 }, locale: "th-TH" });
try {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.fill("#username", "netadmin");
  await page.fill("#password", "ChangeMe!2569");
  await page.click("button[type=submit]");
  await page.waitForURL(`${WEB}/`, { timeout: 15000 });

  const pages = ["/", "/devices", "/incidents", "/rules", "/account/mfa", "/topology", "/topology/history", "/diagrams", "/checklist", "/discovery", "/performance", "/changes", "/maintenance", "/ipam", "/notifications", "/accounting", "/security", "/reports", "/security/assets", "/reports/weekly", "/reports/annual"];
  const failures = [];
  for (const width of [390, 480, 640, 768, 856, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of pages) {
      await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
      const result = await page.evaluate(() => ({
        vw: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      if (result.scrollWidth > result.vw + 1) failures.push({ width, path, ...result });
    }
  }

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${WEB}/devices`, { waitUntil: "networkidle" });
  await page.screenshot({ path: join(OUT, "08-devices-mobile.png"), fullPage: true });
  await page.goto(`${WEB}/incidents`, { waitUntil: "networkidle" });
  await page.screenshot({ path: join(OUT, "09-incidents-mobile.png"), fullPage: true });

  if (failures.length > 0) {
    console.error("พบ horizontal overflow:", JSON.stringify(failures, null, 2));
    process.exit(1);
  }
  console.log("responsive check passed (390–1024, 21 pages) — no horizontal overflow");
} finally {
  await browser.close();
}
