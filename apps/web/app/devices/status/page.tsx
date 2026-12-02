import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string;
  mgmtIp: string;
  type: string;
  layer: string;
  status: string;
  origin: string;
  locationText: string | null;
  online: boolean | null;
  warning: boolean | null;
};
type Response = {
  data: Row[];
  meta: {
    state: string;
    total: number;
    counts: { total: number; online: number | null; offline: number | null; warning: number | null };
    provider: string;
    healthy: boolean;
    note: string;
  };
};

const TYPE_TH: Record<string, string> = {
  router: "เราเตอร์", firewall: "ไฟร์วอลล์", core_switch: "สวิตช์หลัก",
  distribution_switch: "สวิตช์กระจาย", access_switch: "สวิตช์ปลายทาง",
  wireless_controller: "ตัวควบคุมไร้สาย", access_point: "AP", server: "เครื่องแม่ข่าย",
  load_balancer: "Load Balancer", internet_gateway: "Internet Gateway", other: "อื่น ๆ",
};
const STATE_TH: Record<string, string> = { all: "ทั้งหมด", online: "ออนไลน์", offline: "ออฟไลน์", warning: "Warning" };

export default async function DeviceStatusPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const requested = (await searchParams).state ?? "online";
  const state = ["all", "online", "offline", "warning"].includes(requested) ? requested : "online";
  const res = await apiFetch<Response>(`/api/v1/dashboard/devices?state=${state}`);
  const data = res.data;
  const rows = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white print:hidden">
        รายงานสถานะอุปกรณ์จาก Collector — ตัวเลขตรงกับ Dashboard
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/devices" className="text-sm hover:underline">ทะเบียนอุปกรณ์</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">รายงานสถานะอุปกรณ์</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">อุปกรณ์{STATE_TH[state]}</h1>
            <p className="text-xs text-gray-500">
              {meta ? `ทั้งหมด ${meta.counts.total} · ออนไลน์ ${meta.counts.online ?? "—"} · ออฟไลน์ ${meta.counts.offline ?? "—"} · Warning ${meta.counts.warning ?? "—"} · provider ${meta.provider}` : "—"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link href="/" className="rounded-md border border-gray-300 bg-white px-3 py-1.5">Dashboard</Link>
            <a href={`/api/v1/dashboard/devices/export?state=${state}`} className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800">Export CSV</a>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1">
          {(["online", "offline", "warning", "all"] as const).map((s) => (
            <Link key={s} href={`/devices/status?state=${s}`} className={`rounded-md border px-3 py-1.5 text-xs ${state === s ? "border-teal-700 bg-teal-700 text-white" : "border-gray-300 bg-white text-gray-700"}`}>
              {STATE_TH[s]}
            </Link>
          ))}
        </div>

        {!data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดรายงานไม่ได้ (สถานะ {res.status})</div>
        ) : (
          <>
            {!meta?.healthy ? <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{meta?.note}</div> : null}
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
                    <th className="px-3 py-2">#</th><th className="px-3 py-2">ชื่ออุปกรณ์</th><th className="px-3 py-2">IP</th>
                    <th className="px-3 py-2">ประเภท</th><th className="px-3 py-2">Layer</th><th className="px-3 py-2">สถานะ</th>
                    <th className="px-3 py-2">แหล่งข้อมูล</th><th className="px-3 py-2">ตำแหน่ง</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={row.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 text-xs text-gray-400">{i + 1}</td>
                      <td className="mono px-3 py-2 text-xs font-medium">{row.name}</td>
                      <td className="mono px-3 py-2 text-xs">{row.mgmtIp}</td>
                      <td className="px-3 py-2 text-xs">{TYPE_TH[row.type] ?? row.type}</td>
                      <td className="px-3 py-2 text-xs">{row.layer}</td>
                      <td className="px-3 py-2 text-xs">
                        <span className={`rounded px-1.5 py-0.5 ${row.online === true ? "bg-emerald-100 text-emerald-800" : row.online === false ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-600"}`}>
                          {row.online === null ? "ไม่ทราบ" : row.online ? "ออนไลน์" : "ออฟไลน์"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs">{row.origin}</td>
                      <td className="px-3 py-2 text-xs">{row.locationText ?? "—"}</td>
                    </tr>
                  ))}
                  {rows.length === 0 ? <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-gray-500">ไม่พบอุปกรณ์ในสถานะนี้</td></tr> : null}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-gray-500">ข้อมูลจาก {meta?.provider} — จำนวนต้องตรงกับ Dashboard</p>
          </>
        )}
      </main>
    </div>
  );
}
