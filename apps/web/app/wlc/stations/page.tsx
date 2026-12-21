import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

type WlcStation = {
  id: string;
  mac: string;
  apId: number | null;
  apName: string;
  radio: string | null;
  band: string | null;
  wifiType: string | null;
  rxTx: string | null;
  rssi: number | null;
  vlan: number | null;
  ip: string | null;
  ssid: string | null;
  updatedAt: string;
};

type StationsResponse = {
  data: WlcStation[];
  meta: {
    totalClients: number | null;
    showing: number;
    updatedAt: string | null;
    bands: Array<{ band: string; count: number }>;
    ssids: Array<{ ssid: string; count: number }>;
  };
};

function rssiClass(rssi: number | null): string {
  if (rssi === null) return "text-gray-500";
  if (rssi <= -75) return "text-red-700";
  if (rssi <= -65) return "text-orange-700";
  return "text-green-700";
}

export default async function WlcStationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; band?: string; ssid?: string }>;
}) {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const band = params.band === "2.4G" || params.band === "5G" ? params.band : "";
  const ssid = typeof params.ssid === "string" ? params.ssid : "";
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (band) query.set("band", band);
  if (ssid) query.set("ssid", ssid);
  const res = await apiFetch<StationsResponse>(`/api/v1/wlc/stations${query.size ? `?${query}` : ""}`);
  const stations = res.data?.data ?? [];
  const meta = res.data?.meta;

  return (
    <div className="min-h-screen">
      <div className="bg-teal-800 px-4 py-1.5 text-center text-[11px] text-white">
        WLC ACC1 · ข้อมูลจาก SSH collector · อัปเดตทุก 5 นาที
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/" className="text-sm hover:underline">Dashboard</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/wlc/aps?state=all" className="text-sm hover:underline">Access Point</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผู้ใช้เชื่อมต่อ</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">ผู้ใช้ที่เชื่อมต่อ Wireless</h1>
            <p className="text-xs text-gray-500">
              {meta ? `WLC ACC1 · ทั้งหมด ${meta.totalClients ?? "—"} clients · แสดง ${meta.showing} รายการ` : "ไม่พบข้อมูล WLC"}
              {meta?.updatedAt ? ` · ข้อมูล ณ ${new Date(meta.updatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link href="/wlc/aps?state=all" className="rounded-md border border-gray-300 bg-white px-3 py-1.5">รายการ AP</Link>
            <Link href="/" className="rounded-md border border-gray-300 bg-white px-3 py-1.5">Dashboard</Link>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="card p-3">
            <div className="text-[11px] text-gray-500">ผู้ใช้ทั้งหมด (WLC)</div>
            <div className="mt-1 text-2xl font-bold">{meta?.totalClients ?? "—"}</div>
            <div className="text-[11px] text-gray-500">จาก display station all</div>
          </div>
          {(meta?.bands ?? []).map((b) => (
            <div key={b.band} className="card p-3">
              <div className="text-[11px] text-gray-500">Client ย่าน {b.band}</div>
              <div className="mt-1 text-2xl font-bold">{b.count.toLocaleString()}</div>
              <div className="text-[11px] text-gray-500">จาก snapshot ปัจจุบัน</div>
            </div>
          ))}
          {meta && meta.bands.length === 0 ? (
            <div className="card p-3 sm:col-span-3 text-sm text-gray-500">ยังไม่มีข้อมูล client</div>
          ) : null}
        </div>

        <form method="GET" className="card mt-4 flex flex-wrap items-end gap-3 p-3 text-xs">
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-gray-600">
            ค้นหา MAC / IP / ชื่อ AP / SSID / VLAN
            <input name="q" defaultValue={q} placeholder="เช่น 10.215, HW1B6, 229" className="rounded-md border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-gray-600">
            ย่านความถี่
            <select name="band" defaultValue={band} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
              <option value="">ทั้งหมด</option>
              <option value="5G">5G</option>
              <option value="2.4G">2.4G</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-gray-600">
            SSID
            <select name="ssid" defaultValue={ssid} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
              <option value="">ทั้งหมด</option>
              {(meta?.ssids ?? []).map((s) => (
                <option key={s.ssid} value={s.ssid}>{s.ssid} ({s.count})</option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white">กรองข้อมูล</button>
          <Link href="/wlc/stations" className="rounded-md border border-gray-300 px-3 py-2 text-sm">ล้างตัวกรอง</Link>
        </form>

        {res.status !== 200 ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูล Client ไม่ได้ (สถานะ {res.status})</div>
        ) : stations.length === 0 ? (
          <div className="card mt-4 p-6 text-sm text-gray-600">ไม่พบ Client ตามเงื่อนไขที่กรอง</div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
                  <th className="px-3 py-2">STA MAC</th>
                  <th className="px-3 py-2">IP address</th>
                  <th className="px-3 py-2">AP name</th>
                  <th className="px-3 py-2">Band</th>
                  <th className="px-3 py-2">Wi-Fi</th>
                  <th className="px-3 py-2">Rf/WLAN</th>
                  <th className="px-3 py-2">Rx/Tx (Mbps)</th>
                  <th className="px-3 py-2">RSSI</th>
                  <th className="px-3 py-2">VLAN</th>
                  <th className="px-3 py-2">SSID</th>
                </tr>
              </thead>
              <tbody>
                {stations.map((s) => (
                  <tr key={s.id} className="border-b border-gray-100 last:border-0">
                    <td className="mono px-3 py-2 text-xs">{s.mac}</td>
                    <td className="mono px-3 py-2 text-xs">{s.ip ?? "—"}</td>
                    <td className="px-3 py-2 text-xs font-medium">{s.apName}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={s.band === "5G" ? "rounded bg-teal-50 px-1.5 py-0.5 text-teal-800" : "rounded bg-gray-100 px-1.5 py-0.5 text-gray-700"}>{s.band ?? "—"}</span>
                    </td>
                    <td className="px-3 py-2 text-xs">{s.wifiType ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{s.radio ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{s.rxTx ?? "—"}</td>
                    <td className={`px-3 py-2 text-xs font-medium ${rssiClass(s.rssi)}`}>{s.rssi === null ? "—" : `${s.rssi} dBm`}</td>
                    <td className="px-3 py-2 text-xs">{s.vlan ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{s.ssid ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          ข้อมูล client เป็น snapshot ล่าสุดจาก WLC ACC1 ผ่าน SSH CLI · ไม่ได้เก็บประวัติผู้ใช้ · ต้องมีสิทธิ์ dashboard.read
        </p>
      </main>
    </div>
  );
}
