import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type WeeklyReport } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { PeriodSubmit } from "@/components/PeriodSubmit";

export const dynamic = "force-dynamic";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" }).format(new Date(value));
}

export default async function WeeklyReportPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const res = await apiFetch<{ data: WeeklyReport }>("/api/v1/reports/weekly");
  const data = res.data?.data;

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/reports" className="text-sm hover:underline">รายงาน</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">รายสัปดาห์</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">สรุปสัปดาห์ {data?.week ?? ""}</h1>
        <p className="text-xs text-gray-500">{data ? `${formatDate(data.start)} – ${formatDate(data.end)} · สรุปประกอบรายงาน (RPT-05)` : "—"}</p>

        {!data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {res.status})</div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {[
                ["เหตุขัดข้อง", data.sections.incidents?.total ?? 0],
                ["MTTR (ชม.)", data.sections.incidents?.mttrHours ?? "—"],
                ["NMS ตรวจพบ", data.sections.incidents?.detectedPct === null || data.sections.incidents?.detectedPct === undefined ? "—" : `${data.sections.incidents.detectedPct}%`],
                ["ความครบถ้วนจราจร", data.sections.accounting?.completenessPct === null || data.sections.accounting?.completenessPct === undefined ? "—" : `${data.sections.accounting.completenessPct}%`],
              ].map(([label, value]) => (
                <div key={String(label)} className="card p-3">
                  <div className="text-[11px] text-gray-500">{label}</div>
                  <div className="mt-1 text-2xl font-bold">{value}</div>
                </div>
              ))}
            </div>

            <div className="card mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">ตัวชี้วัด</th><th className="px-3 py-2">ค่า</th><th className="px-3 py-2">เป้าหมาย</th><th className="px-3 py-2">สถานะ</th></tr></thead>
                <tbody>
                  {data.kpis.map((k) => (
                    <tr key={k.code} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 text-xs">{k.label}</td>
                      <td className="px-3 py-2 text-sm font-semibold">{k.value === null ? "—" : `${k.value} ${k.unit}`}</td>
                      <td className="px-3 py-2 text-xs">{k.target}</td>
                      <td className="px-3 py-2 text-xs">{k.pass === null ? "—" : k.pass ? "ผ่าน" : "ไม่ผ่าน"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="card p-4 text-xs"><div className="font-semibold">การเปลี่ยนแปลง</div>ทั้งหมด {data.sections.changes?.total ?? 0} · ย้อนคืน {data.sections.changes?.rolledBack ?? 0} · รออนุมัติ {data.sections.changes?.pendingApproval ?? 0}</div>
              <div className="card p-4 text-xs"><div className="font-semibold">ความปลอดภัย</div>เหตุการณ์ {data.sections.security?.total ?? 0} · สูง/วิกฤต {data.sections.security?.high ?? 0} · เปิด {data.sections.security?.open ?? 0}</div>
              <div className="card p-4 text-xs"><div className="font-semibold">บัญชีจราจร</div>มี {data.sections.accounting?.rows ?? 0} / คาด {data.sections.accounting?.expectedRows ?? 0} แถว</div>
            </div>

            <p className="mt-3 text-[11px] text-gray-500">{data.notes.join(" · ")}</p>
            <div className="mt-3">
              <PeriodSubmit kind="weekly" period={data.week} status={data.status} hash={data.hash} submittedAt={data.submittedAt} />
            </div>
            <Link className="mt-3 inline-block text-xs text-teal-800 underline" href="/reports">← กลับรายงานประจำเดือน</Link>
          </>
        )}
      </main>
    </div>
  );
}
