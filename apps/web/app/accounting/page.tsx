import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type CompletenessData, type Me, type StorageStats, type TrafficRow } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

function gb(bytes: string): string {
  return (Number(bytes) / 1024 ** 3).toFixed(2);
}

export default async function AccountingPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [traffic, completeness, storage] = await Promise.all([
    apiFetch<{ data: TrafficRow[]; days: number }>("/api/v1/accounting/traffic?days=30&limit=200"),
    apiFetch<{ data: CompletenessData }>("/api/v1/accounting/completeness?days=90"),
    apiFetch<{ data: StorageStats }>("/api/v1/accounting/storage"),
  ]);
  const c = completeness.data?.data;
  const s = storage.data?.data;

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">บัญชีจราจร</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">บัญชีข้อมูลจราจร (Accounting)</h1>
            <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.4 · เก็บเฉพาะ Metadata (ไบต์เข้า/ออก) — ไม่เก็บเนื้อหาการสื่อสาร</p>
          </div>
          <a className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs hover:bg-gray-50" href="/api/v1/accounting/export">ส่งออก CSV (Audit)</a>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">ความครบถ้วน 90 วัน</div>
            <div className="mt-1 text-2xl font-bold">{c ? `${c.completenessPct}%` : "—"}</div>
            <div className="text-[11px] text-gray-500">{c ? `ขาด ${c.missingDays} วัน-ลิงก์` : "รอข้อมูล"}</div>
          </div>
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">ข้อมูลที่มี</div>
            <div className="mt-1 text-2xl font-bold">{c ? c.present : "—"}</div>
            <div className="text-[11px] text-gray-500">{c ? `จาก ${c.expected} · ${c.interfaces} interfaces` : "—"}</div>
          </div>
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">พื้นที่ใช้งาน</div>
            <div className="mt-1 text-2xl font-bold">{s ? `${s.usedPct}%` : "—"}</div>
            <div className="text-[11px] text-gray-500">{s ? `${gb(s.totalBytes)} / ${s.capacityGb} GB` : "—"}</div>
          </div>
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">คาดว่าเต็มใน</div>
            <div className="mt-1 text-2xl font-bold">{s?.forecastDays === null ? "—" : s ? `${s.forecastDays} วัน` : "—"}</div>
            <div className="text-[11px] text-gray-500">{s ? `เฉลี่ย ${gb(String(s.avgDailyBytes))} GB/วัน` : "—"}</div>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="card p-4">
            <h2 className="text-sm font-semibold">ความครบถ้วนราย Interface (90 วัน)</h2>
            {!c ? (
              <div className="mt-2 text-sm text-red-800">โหลดไม่ได้ (สถานะ {completeness.status})</div>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                      <th className="py-1.5">อุปกรณ์ / พอร์ต</th>
                      <th className="py-1.5">มี/คาด</th>
                      <th className="py-1.5">ขาด</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.details.map((d) => (
                      <tr key={d.interfaceId} className="border-b border-gray-100 last:border-0">
                        <td className="mono py-1.5 text-xs">{d.device} · {d.ifName}</td>
                        <td className="py-1.5 text-xs">{d.presentDays}/{d.expectedDays}</td>
                        <td className="py-1.5 text-xs text-orange-700">{d.missing.length > 0 ? d.missing.slice(0, 3).join(", ") + (d.missing.length > 3 ? "…" : "") : "ครบ"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card p-4">
            <h2 className="text-sm font-semibold">ข้อมูลจราจร 30 วันล่าสุด</h2>
            {!traffic.data ? (
              <div className="mt-2 text-sm text-red-800">โหลดไม่ได้ (สถานะ {traffic.status})</div>
            ) : (
              <div className="mt-2 max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                      <th className="py-1.5">วันที่</th>
                      <th className="py-1.5">อุปกรณ์</th>
                      <th className="py-1.5 text-right">เข้า (GB)</th>
                      <th className="py-1.5 text-right">ออก (GB)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traffic.data.data.map((r) => (
                      <tr key={r.id} className="border-b border-gray-100 last:border-0">
                        <td className="py-1.5 text-xs">{r.date}</td>
                        <td className="mono py-1.5 text-xs">{r.device} · {r.ifName}</td>
                        <td className="py-1.5 text-right text-xs">{gb(r.inBytes)}</td>
                        <td className="py-1.5 text-right text-xs">{gb(r.outBytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <p className="mt-3 text-[11px] text-gray-500">
          ข้อมูลที่แสดงเป็น Metadata จาก Collector — การส่งออกทุกครั้งถูกบันทึก Audit (AM-09) และไม่มีการเก็บเนื้อหาการสื่อสาร (AM-10)
        </p>
      </main>
    </div>
  );
}
