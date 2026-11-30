import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter((p): p is string => Boolean(p));

function chromePath(): string {
  const found = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new Error("ไม่พบ Chrome สำหรับสร้าง PDF (ตั้ง CHROME_PATH)");
  return found;
}

/** แปลง HTML → PDF ด้วย Chrome headless (ไม่ต้องเพิ่ม service) */
export async function htmlToPdf(html: string): Promise<Uint8Array> {
  const dir = mkdtempSync(join(tmpdir(), "mcru-pdf-"));
  const htmlPath = join(dir, "report.html");
  const pdfPath = join(dir, "report.pdf");
  try {
    writeFileSync(htmlPath, html, "utf8");
    const fileUrl = `file:///${htmlPath.replace(/\\/g, "/")}`;
    const proc = Bun.spawnSync({
      cmd: [
        chromePath(),
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-pdf-header-footer",
        "--virtual-time-budget=1500",
        `--print-to-pdf=${pdfPath}`,
        fileUrl,
      ],
      stdout: "pipe",
      stderr: "pipe",
    });
    if (proc.exitCode !== 0 || !existsSync(pdfPath)) {
      throw new Error(`สร้าง PDF ล้มเหลว: ${proc.stderr.toString().slice(0, 200)}`);
    }
    return readFileSync(pdfPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function reportHtml(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"/><title>${title}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: "Sarabun", "TH Sarabun New", "Leelawadee UI", Arial, sans-serif; color:#111827; font-size:12px; }
  h1 { font-size:18px; margin:0 0 4px; }
  h2 { font-size:14px; margin:18px 0 6px; border-bottom:1px solid #d1d5db; padding-bottom:3px; }
  table { width:100%; border-collapse:collapse; margin:6px 0; }
  th,td { border:1px solid #d1d5db; padding:4px 6px; text-align:left; vertical-align:top; }
  th { background:#f3f4f6; }
  .muted { color:#6b7280; font-size:10px; }
  .pass { color:#047857; } .fail { color:#b91c1c; }
</style></head><body>${bodyHtml}</body></html>`;
}
