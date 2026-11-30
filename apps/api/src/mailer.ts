import nodemailer from "nodemailer";
import { prisma } from "@mcru/db";
import { config } from "./config.ts";

export type MailInput = { to: string; subject: string; text: string };

/** HTML template แบบ inline (ไม่ต้องมี asset ภายนอก) */
export function renderEmailHtml(subject: string, text: string, link?: string | null): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;">${p.replaceAll("\n", "<br/>").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</p>`)
    .join("");
  const button = link
    ? `<p style="margin:20px 0;"><a href="${link}" style="background:#0f5e63;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;">เปิดในระบบ</a></p><p style="color:#6b7280;font-size:12px;">${link}</p>`
    : "";
  return `<!doctype html><html lang="th"><body style="margin:0;background:#f3f4f6;font-family:'Sarabun',Arial,sans-serif;color:#111827;">
<div style="max-width:600px;margin:0 auto;padding:24px;">
  <div style="background:#0f5e63;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0;">
    <div style="font-size:13px;opacity:.85;">MCRU-NMS</div>
    <div style="font-size:18px;font-weight:700;">${subject}</div>
  </div>
  <div style="background:#fff;padding:20px;border:1px solid #e5e7eb;border-top:0;border-radius:0 0 8px 8px;font-size:14px;line-height:1.55;">
    ${paragraphs}
    ${button}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;"/>
    <p style="color:#6b7280;font-size:12px;margin:0;">อีเมลนี้ส่งจากระบบ MCRU-NMS โดยอัตโนมัติ — กรุณาอย่าตอบกลับ</p>
  </div>
</div></body></html>`;
}

/** ส่งอีเมลจริงถ้าตั้ง SMTP_URL; ไม่งั้น log (dev) เพื่อไม่ให้ข้อมูลหลุด */
export async function deliverMail(
  mail: MailInput,
  options: { mode?: string; smtpUrl?: string; from?: string; link?: string | null } = {},
): Promise<"smtp" | "log"> {
  const mode = options.mode ?? config.emailMode;
  const smtpUrl = options.smtpUrl ?? config.smtpUrl;
  if (mode === "smtp" && smtpUrl) {
    const transport = nodemailer.createTransport(smtpUrl);
    try {
      await transport.sendMail({
        from: options.from ?? config.mailFrom,
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: renderEmailHtml(mail.subject, mail.text, options.link),
      });
      return "smtp";
    } finally {
      transport.close();
    }
  }
  console.log(`[mail:log] to=${mail.to} subject=${mail.subject}`);
  return "log";
}

export async function queueEmail(to: string | null | undefined, subject: string, body: string) {
  if (!to) return null;
  return prisma.emailOutbox.create({ data: { toEmail: to, subject, body } });
}

/** ประมวลผล outbox (queued → sent/failed) — เรียกจาก scheduler หรือ internal endpoint */
export async function processEmailOutbox(limit = 20) {
  const rows = await prisma.emailOutbox.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  let failed = 0;
  let logged = 0;
  for (const row of rows) {
    try {
      const mode = await deliverMail({ to: row.toEmail, subject: row.subject, text: row.body });
      if (mode === "log") logged++;
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: {
          status: "sent",
          sentAt: new Date(),
          attempts: { increment: 1 },
          error: mode === "log" ? "log-transport (ยังไม่ได้ตั้ง SMTP_URL)" : null,
        },
      });
      sent++;
    } catch (e) {
      const attempts = row.attempts + 1;
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: {
          status: attempts >= 3 ? "failed" : "queued",
          attempts,
          error: e instanceof Error ? e.message : String(e),
        },
      });
      failed++;
    }
  }
  return { processed: rows.length, sent, failed, logged };
}
