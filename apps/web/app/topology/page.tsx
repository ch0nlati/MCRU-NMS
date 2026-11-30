import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type TopologyGraph, type TopologyView } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { TopologyWorkspace } from "@/components/TopologyWorkspace";

export const dynamic = "force-dynamic";

export default async function TopologyPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const viewsRes = await apiFetch<{ data: TopologyView[] }>("/api/v1/topology/views");
  const views = viewsRes.data?.data ?? [];
  const defaultView = views.find((v) => v.isDefault) ?? views[0];
  const graphRes = defaultView
    ? await apiFetch<{ data: TopologyGraph }>(`/api/v1/topology/views/${defaultView.id}/graph`)
    : null;

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผังเครือข่าย</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">ผังเครือข่าย (Topology)</h1>
            <p className="text-xs text-gray-500">
              อ้างอิงคู่มือ: 2.1.3 · ภาพที่ 2.2 · {views.length} views · สถานะจาก Alert/Interface/Monitoring เท่านั้น
            </p>
          </div>
          <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs hover:bg-gray-50" href="/discovery">
            ค้นหาอุปกรณ์ (Discovery)
          </Link>
          <Link className="ml-2 rounded-md border border-teal-700 bg-white px-3 py-1.5 text-xs text-teal-800 hover:bg-teal-50" href="/diagrams">
            Network Diagram
          </Link>
        </div>

        <div className="mt-4">
          {!viewsRes.data ? (
            <div className="card p-6 text-sm text-red-800">โหลด Topology views ไม่ได้ (สถานะ {viewsRes.status})</div>
          ) : views.length === 0 ? (
            <div className="card p-6 text-sm text-gray-700">
              ยังไม่มี Topology view — รัน <span className="mono">bun run db:seed</span> เพื่อสร้าง Demo view
            </div>
          ) : !graphRes?.data ? (
            <div className="card p-6 text-sm text-red-800">โหลด graph ไม่ได้ (สถานะ {graphRes?.status ?? "—"})</div>
          ) : (
            <TopologyWorkspace views={views} initialGraph={graphRes.data.data} />
          )}
        </div>
      </main>
    </div>
  );
}
