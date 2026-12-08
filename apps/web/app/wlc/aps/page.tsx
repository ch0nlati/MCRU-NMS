import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

type WlcAp = {
  id: string;
  mac: string;
  name: string;
  site: string | null;
  ip: string | null;
  model: string | null;
  state: string;
  updatedAt: string;
};

type WlcApsResponse = {
  data: WlcAp[];
  meta: { state: string; total: number; online: number | null; offline: number | null; updatedAt: string | null };
};

const STATE_LABEL: Record<string, string> = {
  nor: "Online",
  fault: "Fault",
  idle: "Idle",
  offline: "Offline",
  online: "Online",
  unknown: "Unknown",
};

export default async function WlcApsPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const params = await searchParams;
  const state = params.state === "online" || params.state === "offline" ? params.state : "all";
  const res = await apiFetch<WlcApsResponse>(`/api/v1/wlc/aps?state=${state}`);
  const aps = res.data?.data ?? [];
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
          <span className="text-sm">Access Point</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] px-4 py-6">
        <h1 className="text-2xl font-bold">รายละเอียด Access Point</h1>
        <p className="text-xs text-gray-500">
          {meta ? `ทั้งหมด ${meta.total} · Online ${meta.online ?? "—"} · Offline ${meta.offline ?? "—"}` : "ไม่พบข้อมูล WLC"}
          {meta?.updatedAt ? ` · ข้อมูล ณ ${new Date(meta.updatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}` : ""}
        </p>

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {[
            ["all", "ทั้งหมด"],
            ["online", "Online"],
            ["offline", "Offline"],
          ].map(([key, label]) => (
            <Link
              key={key}
              href={`/wlc/aps?state=${key}`}
              className={`rounded-md border px-3 py-1.5 font-medium ${state === key ? "border-teal-700 bg-teal-50 text-teal-800" : "border-gray-300 bg-white text-gray-700"}`}
            >
              {label}
            </Link>
          ))}
          <Link href="/" className="ml-auto rounded-md border border-gray-300 bg-white px-3 py-1.5 text-gray-700">กลับ Dashboard</Link>
        </div>

        {res.status !== 200 ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูล AP ไม่ได้ (สถานะ {res.status})</div>
        ) : aps.length === 0 ? (
          <div className="card mt-4 p-6 text-sm text-gray-600">
            ไม่พบรายละเอียด AP ในหมวดนี้
            {state === "offline" && (meta?.offline ?? 0) > 0 ? " — collector อ่านรายละเอียด AP offline ไม่ครบ ต้องตรวจ parser" : ""}
          </div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
                  <th className="px-3 py-2">AP</th>
                  <th className="px-3 py-2">MAC</th>
                  <th className="px-3 py-2">Site</th>
                  <th className="px-3 py-2">IP</th>
                  <th className="px-3 py-2">Model</th>
                  <th className="px-3 py-2">State</th>
                </tr>
              </thead>
              <tbody>
                {aps.map((ap) => (
                  <tr key={ap.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-3 py-2 font-medium">{ap.name}</td>
                    <td className="mono px-3 py-2 text-xs text-gray-600">{ap.mac}</td>
                    <td className="px-3 py-2 text-xs">{ap.site ?? "—"}</td>
                    <td className="mono px-3 py-2 text-xs">{ap.ip ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{ap.model ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={ap.state === "nor" ? "text-green-700" : "text-red-700"}>
                        {STATE_LABEL[ap.state] ?? ap.state}
                      </span>
                    </td>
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
