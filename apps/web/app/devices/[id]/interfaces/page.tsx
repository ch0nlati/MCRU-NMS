import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type LinkMetric, type LinksData, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { Sparkline } from "@/components/Sparkline";

export const dynamic = "force-dynamic";

type DeviceDetail = {
  id: string;
  name: string;
  mgmtIp: string;
  type: string;
  layer: string;
  status: string;
  vendor: string | null;
  model: string | null;
};

function throughput(bps: number | null): string {
  if (bps === null) return "—";
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  return `${(bps / 1e3).toFixed(0)} Kbps`;
}

function utilClass(value: number | null): string {
  if (value === null) return "border-gray-200 bg-gray-50 text-gray-600";
  if (value >= 80) return "border-red-200 bg-red-50 text-red-800";
  if (value >= 70) return "border-orange-200 bg-orange-50 text-orange-800";
  return "border-green-200 bg-green-50 text-green-800";
}

export default async function DeviceInterfacesPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const { id } = await params;
  const [device, links] = await Promise.all([
    apiFetch<{ data: DeviceDetail }>(`/api/v1/devices/${id}`),
    apiFetch<LinksData>(`/api/v1/performance/links?deviceId=${encodeURIComponent(id)}`),
  ]);
  const d = device.data?.data;
  const rows = links.data?.links ?? [];
  const up = rows.filter((r) => r.operStatus === "up").length;
  const maxUtil = rows.reduce<number | null>((max, r) => (r.currentUtilPct === null ? max : Math.max(max ?? 0, r.currentUtilPct)), null);

  return (
    <div className="min-h-screen">
      <div className="bg-teal-800 px-4 py-1.5 text-center text-[11px] text-white">
        ข้อมูลจริง — Prometheus / SNMP Exporter · Utilization จาก rate 5 นาที
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/devices" className="text-sm hover:underline">ทะเบียนอุปกรณ์</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">Interface รายอุปกรณ์</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{d ? d.name : "ไม่พบอุปกรณ์"}</h1>
            <p className="text-xs text-gray-500">
              {d ? `${d.mgmtIp} · ${d.type} · ${d.layer} · ${d.status}${d.vendor ? ` · ${d.vendor}` : ""}${d.model ? ` ${d.model}` : ""}` : `deviceId ${id}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link href="/" className="rounded-md border border-gray-300 bg-white px-3 py-1.5">Dashboard</Link>
            <Link href="/performance" className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800">Performance</Link>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">Interface ทั้งหมด</div>
            <div className="mt-1 text-2xl font-bold">{rows.length}</div>
            <div className="text-[11px] text-gray-500">เฉพาะความเร็ว &gt; 0</div>
          </div>
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">Oper Status Up</div>
            <div className="mt-1 text-2xl font-bold">{up}</div>
            <div className="text-[11px] text-gray-500">จาก {rows.length} interfaces</div>
          </div>
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">Utilization สูงสุด</div>
            <div className="mt-1 text-2xl font-bold">{maxUtil === null ? "—" : `${maxUtil}%`}</div>
            <div className="text-[11px] text-gray-500">{links.data?.note ?? "ไม่พบข้อมูล"}</div>
          </div>
        </div>

        {!links.data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูล Interface ไม่ได้ (สถานะ {links.status})</div>
        ) : rows.length === 0 ? (
          <div className="card mt-4 p-6 text-sm text-gray-500">ไม่พบ Interface ที่มีความเร็วมากกว่า 0 สำหรับอุปกรณ์นี้</div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full min-w-[1150px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
                  <th className="px-3 py-2">Interface</th>
                  <th className="px-3 py-2">Alias</th>
                  <th className="px-3 py-2">Speed</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Utilization</th>
                  <th className="px-3 py-2">Throughput</th>
                  <th className="px-3 py-2">95th 24 ชม.</th>
                  <th className="px-3 py-2">95th 30 วัน</th>
                  <th className="px-3 py-2">กราฟ 24 ชม.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: LinkMetric) => (
                  <tr key={r.interfaceId} className="border-b border-gray-100 last:border-0 align-top">
                    <td className="mono px-3 py-2 text-xs font-medium">{r.ifName}</td>
                    <td className="max-w-56 px-3 py-2 text-xs text-gray-600">{r.alias ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{r.speedMbps.toLocaleString()} Mbps</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={r.operStatus === "up" ? "text-green-700" : "text-red-700"}>{r.operStatus ?? "unknown"}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${utilClass(r.currentUtilPct)}`}>
                        {r.currentUtilPct === null ? "—" : `${r.currentUtilPct}%`}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">{throughput(r.currentBps)}</td>
                    <td className="px-3 py-2 text-xs">{r.p95_24h === null ? "—" : `${r.p95_24h}%`}</td>
                    <td className="px-3 py-2 text-xs">{r.p95_30d === null ? "—" : `${r.p95_30d}%`}</td>
                    <td className="px-3 py-2">
                      <div className="w-40">
                        <Sparkline points={r.series} />
                        {r.note ? <div className="mt-1 text-[10px] text-orange-700">{r.note}</div> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          Utilization = rate(ifHCInOctets + ifHCOutOctets) 5 นาที เทียบความเร็ว Interface · ค่า “—” คือยังไม่มีข้อมูล
        </p>
      </main>
    </div>
  );
}
