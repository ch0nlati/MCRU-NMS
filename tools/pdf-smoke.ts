// Phase 6/C6 — PDF smoke test (Chromium + ฟอนต์ไทยใน image)
import { htmlToPdf, reportHtml } from "../apps/api/src/pdf.ts";

const out = process.env.PDF_OUT ?? "/tmp/pdf-smoke.pdf";
const pdf = await htmlToPdf(
  reportHtml(
    "PDF Smoke Test",
    `<h1>ทดสอบ PDF ภาษาไทย</h1><p>มหาวิทยาลัยราชภัฏหมู่บ้านจอมบึง — MCRU-NMS</p><p>ตัวเลข 1234567890</p>`,
  ),
);
await Bun.write(out, pdf);
console.log(JSON.stringify({ out, bytes: pdf.length, magic: new TextDecoder().decode(pdf.slice(0, 5)) }));
