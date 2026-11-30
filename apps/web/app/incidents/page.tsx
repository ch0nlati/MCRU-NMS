import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type IncidentList, type Me } from "@/lib/api";
import { Severity, Status } from "@/components/badges";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const list = await apiFetch<IncidentList>("/api/v1/incidents?pageSize=100");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">เหตุขัดข้อง</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="mb-4">
          <h1 className="text-2xl font-bold">ทะเบียนเหตุขัดข้อง</h1>
          <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.1 · ภาพที่ 4.1 · ตารางที่ 4.1 · ภาคผนวก ก · ทั้งหมด {list.data?.meta.total ?? 0} รายการ</p>
        </div>

        {!list.data ? (
          <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {list.status})</div>
        ) : (
          <>
            <div className="card hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-3 py-2">เลขที่</th>
                    <th className="px-3 py-2">ระดับ</th>
                    <th className="px-3 py-2">สถานะ</th>
                    <th className="px-3 py-2">อาการ</th>
                    <th className="px-3 py-2">อุปกรณ์</th>
                    <th className="px-3 py-2">ตรวจพบโดย</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.data.map((i) => (
                    <tr key={i.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 font-medium">
                        <Link className="text-teal-800 hover:underline mono" href={`/incidents/${i.id}`}>
                          {i.no}
                        </Link>
                      </td>
                      <td className="px-3 py-2"><Severity value={i.severity} /></td>
                      <td className="px-3 py-2"><Status value={i.status} /></td>
                      <td className="px-3 py-2 text-xs text-gray-700">{i.symptom ?? "—"}</td>
                      <td className="mono px-3 py-2 text-xs">{i.device?.name ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">{i.detectedByNms ? "NMS" : i.channel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2 md:hidden">
              {list.data.data.map((i) => (
                <Link key={i.id} href={`/incidents/${i.id}`} className="card block p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono text-sm font-semibold text-teal-800">{i.no}</span>
                    <Severity value={i.severity} />
                  </div>
                  <div className="mt-1 text-xs text-gray-700">{i.symptom ?? "—"}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                    <Status value={i.status} />
                    <span className="mono">{i.device?.name ?? "—"}</span>
                    <span>{i.detectedByNms ? "ตรวจพบโดย NMS" : i.channel}</span>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
