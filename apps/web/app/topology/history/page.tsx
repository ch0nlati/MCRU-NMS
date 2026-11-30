import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type TopologySnapshot, type TopologyView } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { SnapshotRestoreButton } from "@/components/SnapshotRestoreButton";
import { SnapshotDiffDialog } from "@/components/SnapshotDiffDialog";

export const dynamic = "force-dynamic";

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export default async function TopologyHistoryPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const viewsRes = await apiFetch<{ data: TopologyView[] }>("/api/v1/topology/views");
  const view = (viewsRes.data?.data ?? []).find((v) => v.isDefault) ?? viewsRes.data?.data[0];
  const snapshots = view ? await apiFetch<{ data: TopologySnapshot[] }>(`/api/v1/topology/views/${view.id}/snapshots`) : null;

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/topology" className="text-sm hover:underline">ผังเครือข่าย</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ประวัติ</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 py-6">
        <h1 className="text-2xl font-bold">ประวัติ Topology</h1>
        <p className="text-xs text-gray-500">{view ? `${view.name} · ${view.mode}` : "—"} · snapshot เก็บโครงสร้าง (ไม่เก็บ monitoring ย้อนหลัง) · retention 90 วัน/เก็บล่าสุด 10 ต่อ view</p>

        {!snapshots?.data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดประวัติไม่ได้</div>
        ) : snapshots.data.data.length === 0 ? (
          <div className="card mt-4 p-6 text-sm text-gray-700">
            ยังไม่มี snapshot — เปิด <Link className="text-teal-800 underline" href="/topology">Topology</Link> แล้วกด **Snapshot**
          </div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">เวลา</th><th className="px-3 py-2">เหตุผล</th><th className="px-3 py-2">Nodes</th><th className="px-3 py-2">Links</th><th className="px-3 py-2"></th></tr></thead>
              <tbody>
                {snapshots.data.data.map((s, index) => (
                  <tr key={s.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-3 py-2 text-xs">{formatTime(s.createdAt)}</td>
                    <td className="px-3 py-2 text-xs">{s.reason}</td>
                    <td className="px-3 py-2 text-xs">{s.nodeCount}</td>
                    <td className="px-3 py-2 text-xs">{s.linkCount}</td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <SnapshotDiffDialog snapshotId={s.id} againstId={snapshots.data!.data[index + 1]?.id ?? null} />
                        <SnapshotRestoreButton snapshotId={s.id} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Link className="mt-4 inline-block text-xs text-teal-800 underline" href="/topology">← กลับ Topology</Link>
      </main>
    </div>
  );
}
