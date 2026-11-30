import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type EmailOutboxRow, type Me, type SchedulerStatus } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { EmailAdminPanel } from "@/components/EmailAdminPanel";

export const dynamic = "force-dynamic";

export default async function AdminEmailPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const allowed = (me.data?.user.permissions ?? []).includes("audit.read");
  if (!allowed) {
    return (
      <div className="min-h-screen p-8">
        <h1 className="text-xl font-bold">ไม่มีสิทธิ์เข้าถึง</h1>
        <p className="mt-2 text-sm text-gray-600">หน้านี้ต้องมีสิทธิ์ audit.read</p>
        <Link className="mt-4 inline-block text-sm text-teal-800 underline" href="/">กลับ Dashboard</Link>
      </div>
    );
  }
  const [outbox, scheduler] = await Promise.all([
    apiFetch<{ data: EmailOutboxRow[]; counts: { queued: number; sent: number; failed: number } }>("/api/v1/admin/email-outbox"),
    apiFetch<{ data: SchedulerStatus }>("/api/v1/admin/scheduler"),
  ]);

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผู้ดูแล · อีเมลออก</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">อีเมลแจ้งเตือน (Outbox)</h1>
        <p className="text-xs text-gray-500">โหมด log = ไม่ส่งจริง (ยังไม่ตั้ง SMTP_URL) · Scheduler ทำงานใน API process</p>
        <div className="mt-4">
          {!outbox.data || !scheduler.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (outbox {outbox.status}, scheduler {scheduler.status})</div>
          ) : (
            <EmailAdminPanel rows={outbox.data.data} counts={outbox.data.counts} scheduler={scheduler.data.data} />
          )}
        </div>
      </main>
    </div>
  );
}
