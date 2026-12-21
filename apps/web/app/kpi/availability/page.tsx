import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

type AvailabilityTarget = {
  instance: string;
  job: string;
  ip: string;
  availabilityPct: number;
  currentUp: boolean;
  downMinutes: number;
  deviceId: string | null;
  deviceName: string | null;
  deviceType: string | null;
  layer: string | null;
};

type AvailabilityDetails = {
  availabilityPct: number;
  downMinutes: number;
  totalMinutes: number;
  targetPct: number;
  days: number;
  source: string;
  targetCount: number;
  onlineNow: number;
  offlineNow: number;
  targets: AvailabilityTarget[];
};

type AvailabilityResponse = { data: AvailabilityDetails | null; note?: string };

export default async function AvailabilityDrilldownPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string }>;
}) {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const filter = params.filter === "offline" || params.filter === "failing" ? params.filter : "all";
  const res = await apiFetch<AvailabilityResponse>("/api/v1/kpi/availability/targets");
  const details = res.data?.data;
  const targets = details?.targets ?? [];
  const filtered = targets.filter((t) => {
    if (filter === "offline" && t.currentUp) return false;
    if (filter === "failing" && t.availabilityPct >= (details?.targetPct ?? 99.5)) return false;
    if (!q) return true;
    return [t.deviceName, t.ip, t.instance, t.job, t.deviceType, t.layer]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="min-h-screen">
      <div className="bg-teal-800 px-4 py-1.5 text-center text-[11px] text-white">
        ข้อมูลจริง — Prometheus metric `up` · Availability 30 วัน
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/" className="text-sm hover:underline">Dashboard</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">Availability detail</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Availability ราย target</h1>
            <p className="text-xs text-gray-500">
              {details ? `ค่าเฉลี่ยทุก target ${details.availabilityPct}% · เป้า ≥ ${details.targetPct}% · ช่วง ${details.days} วัน` : "ไม่พบข้อมูล Availability"}
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <Link href="/" className="rounded-md border border-gray-300 bg-white px-3 py-1.5">กลับ Dashboard</Link>
            <Link href="/reports" className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800">Reports</Link>
          </div>
        </div>

        {!details ? (
          <div className="card mt-4 p-6 text-sm text-gray-700">{res.data?.note ?? `โหลดข้อมูลไม่ได้ (สถานะ ${res.status})`}</div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="card p-3">
                <div className="text-[11px] text-gray-500">Availability เฉลี่ย</div>
                <div className="mt-1 text-2xl font-bold">{details.availabilityPct}%</div>
                <div className={`text-[11px] ${details.availabilityPct >= details.targetPct ? "text-green-700" : "text-red-700"}`}>
                  {details.availabilityPct >= details.targetPct ? "ผ่านเป้า" : "ต่ำกว่าเป้า"}
                </div>
              </div>
              <div className="card p-3">
                <div className="text-[11px] text-gray-500">Downtime โดยประมาณ</div>
                <div className="mt-1 text-2xl font-bold">{details.downMinutes.toLocaleString()} นาที</div>
                <div className="text-[11px] text-gray-500">จาก {details.totalMinutes.toLocaleString()} นาที</div>
              </div>
              <div className="card p-3">
                <div className="text-[11px] text-gray-500">Target ทั้งหมด</div>
                <div className="mt-1 text-2xl font-bold">{details.targetCount}</div>
                <div className="text-[11px] text-gray-500">avg_over_time(up[30d])</div>
              </div>
              <div className="card p-3">
                <div className="text-[11px] text-gray-500">Online ตอนนี้</div>
                <div className="mt-1 text-2xl font-bold text-green-700">{details.onlineNow}</div>
                <div className="text-[11px] text-gray-500">up = 1</div>
              </div>
              <div className="card p-3">
                <div className="text-[11px] text-gray-500">Offline ตอนนี้</div>
                <div className="mt-1 text-2xl font-bold text-red-700">{details.offlineNow}</div>
                <div className="text-[11px] text-gray-500">up = 0</div>
              </div>
            </div>

            <form method="GET" className="card mt-4 flex flex-wrap items-end gap-3 p-3 text-xs">
              <label className="flex min-w-64 flex-1 flex-col gap-1 text-gray-600">
                ค้นหา Device / IP / Instance / Job
                <input name="q" defaultValue={params.q ?? ""} placeholder="เช่น 10.98.11.12, core, switches" className="rounded-md border border-gray-300 px-3 py-2 text-sm" />
              </label>
              <label className="flex flex-col gap-1 text-gray-600">
                ตัวกรอง
                <select name="filter" defaultValue={filter} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
                  <option value="all">ทั้งหมด</option>
                  <option value="offline">Offline ตอนนี้</option>
                  <option value="failing">ต่ำกว่าเป้า 99.5%</option>
                </select>
              </label>
              <button type="submit" className="rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white">กรองข้อมูล</button>
              <Link href="/kpi/availability" className="rounded-md border border-gray-300 px-3 py-2 text-sm">ล้างตัวกรอง</Link>
            </form>

            {filtered.length === 0 ? (
              <div className="card mt-4 p-6 text-sm text-gray-600">ไม่พบ target ตามเงื่อนไข</div>
            ) : (
              <div className="card mt-4 overflow-x-auto">
                <table className="w-full min-w-[1000px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
                      <th className="px-3 py-2">อุปกรณ์ / Device</th>
                      <th className="px-3 py-2">IP / Instance</th>
                      <th className="px-3 py-2">Job</th>
                      <th className="px-3 py-2">Availability 30 วัน</th>
                      <th className="px-3 py-2">Downtime 30 วัน</th>
                      <th className="px-3 py-2">สถานะล่าสุด</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((t) => (
                      <tr key={`${t.instance}|${t.job}`} className="border-b border-gray-100 last:border-0">
                        <td className="px-3 py-2 text-xs">
                          {t.deviceId ? (
                            <Link href={`/devices/${t.deviceId}/interfaces`} className="font-medium text-teal-800 hover:underline">{t.deviceName ?? t.ip}</Link>
                          ) : (
                            <span className="text-gray-500">ไม่พบในทะเบียนอุปกรณ์</span>
                          )}
                          {t.deviceType ? <span className="ml-1 text-[10px] text-gray-400">{t.deviceType}</span> : null}
                        </td>
                        <td className="mono px-3 py-2 text-xs">
                          {t.ip}
                          <div className="text-[10px] text-gray-400">{t.instance}</div>
                        </td>
                        <td className="px-3 py-2 text-xs">{t.job}</td>
                        <td className={`px-3 py-2 text-xs font-semibold ${t.availabilityPct >= details.targetPct ? "text-green-700" : "text-red-700"}`}>
                          {t.availabilityPct.toFixed(3)}%
                        </td>
                        <td className="px-3 py-2 text-xs">{t.downMinutes.toLocaleString()} นาที</td>
                        <td className="px-3 py-2 text-xs">
                          <span className={t.currentUp ? "rounded-full border border-green-200 bg-green-50 px-2 py-0.5 font-semibold text-green-800" : "rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-800"}>
                            {t.currentUp ? "Online" : "Offline"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="mt-3 text-[11px] text-gray-500">
              {res.data?.note ?? "Availability = avg_over_time(up[30d]) × 100 ต่อ target"} · อุปกรณ์ที่ไม่มี target ใน Prometheus จะไม่ถูกนับในค่านี้ · ตารางเรียงจาก Availability ต่ำสุดก่อน
            </p>
          </>
        )}
      </main>
    </div>
  );
}
