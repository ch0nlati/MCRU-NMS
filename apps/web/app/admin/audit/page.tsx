import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type AuditRow, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { AuditVerify } from "@/components/AuditVerify";

export const dynamic = "force-dynamic";

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(value));
}

export default async function AuditPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  if (!(me.data?.user.permissions ?? []).includes("audit.read")) {
    return <div className="p-8"><h1 className="text-xl font-bold">ไม่มีสิทธิ์เข้าถึง</h1><Link className="mt-4 inline-block text-teal-800 underline" href="/">กลับ Dashboard</Link></div>;
  }
  const list = await apiFetch<{ data: AuditRow[]; meta: { total: number } }>("/api/v1/admin/audit?pageSize=100");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผู้ดูแล · Audit Log</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">Audit Log</h1>
            <p className="text-xs text-gray-500">Hash chain แบบ append-only · {list.data?.meta.total ?? 0} รายการ · แสดง 100 รายการล่าสุด</p>
          </div>
          <AuditVerify />
        </div>

        {!list.data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {list.status})</div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">Seq</th><th className="px-3 py-2">เวลา</th><th className="px-3 py-2">ผู้กระทำ</th><th className="px-3 py-2">การกระทำ</th><th className="px-3 py-2">Entity</th><th className="px-3 py-2">Hash</th></tr></thead>
              <tbody>
                {list.data.data.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 last:border-0">
                    <td className="mono px-3 py-2 text-xs">{r.seq}</td>
                    <td className="px-3 py-2 text-[11px]">{formatTime(r.createdAt)}</td>
                    <td className="px-3 py-2 text-xs">{r.actorName ?? "—"}</td>
                    <td className="mono px-3 py-2 text-xs">{r.action}</td>
                    <td className="px-3 py-2 text-[11px]">{r.entityType}{r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ""}</td>
                    <td className="mono px-3 py-2 text-[10px] text-gray-500">{r.hash.slice(0, 12)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
