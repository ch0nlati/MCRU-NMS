import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type AnnualReport, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { PeriodSubmit } from "@/components/PeriodSubmit";

export const dynamic = "force-dynamic";

export default async function AnnualReportPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const res = await apiFetch<{ data: AnnualReport }>("/api/v1/reports/annual");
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
          <span className="text-sm">รายปี</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">สรุปรายปี {data?.year ?? ""}</h1>
        <p className="text-xs text-gray-500">สรุปแนวโน้ม 12 เดือนจากข้อมูลจริง (RPT-04) · ใช้ประกอบการวางแผน ไม่ใช่ฉบับส่ง</p>

        {!data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {res.status})</div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {[
                ["เหตุขัดข้อง", data.totals.incidents],
                ["ปิดแล้ว", data.totals.closed],
                ["การเปลี่ยนแปลง", data.totals.changes],
                ["เหตุการณ์ความปลอดภัย", data.totals.security],
              ].map(([label, value]) => (
                <div key={String(label)} className="card p-3">
                  <div className="text-[11px] text-gray-500">{label}</div>
                  <div className="mt-1 text-2xl font-bold">{value}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="card overflow-x-auto">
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

              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">เดือน</th><th className="px-3 py-2">เหตุ</th><th className="px-3 py-2">เปลี่ยน</th><th className="px-3 py-2">Security</th></tr></thead>
                  <tbody>
                    {data.months.map((m) => (
                      <tr key={m.month} className="border-b border-gray-100 last:border-0">
                        <td className="px-3 py-2 text-xs">{m.month}</td>
                        <td className="px-3 py-2 text-xs">{m.incidents}</td>
                        <td className="px-3 py-2 text-xs">{m.changes}</td>
                        <td className="px-3 py-2 text-xs">{m.security}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-gray-500">{data.notes.join(" · ")}</p>
            <div className="mt-3">
              <PeriodSubmit kind="annual" period={String(data.year)} status={data.status} hash={data.hash} submittedAt={data.submittedAt} />
            </div>
            <div className="mt-3 flex gap-3 text-xs">
              <Link className="text-teal-800 underline" href="/reports">← รายงานประจำเดือน</Link>
              <Link className="text-teal-800 underline" href="/reports/weekly">รายงานรายสัปดาห์ →</Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
