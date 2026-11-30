import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DiagramSummary, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { DiagramWorkspace } from "@/components/DiagramWorkspace";

export const dynamic = "force-dynamic";

export default async function DiagramPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const diagramsRes = await apiFetch<{ data: DiagramSummary[] }>("/api/v1/diagrams?pageSize=100");
  const permissions = me.data?.user.permissions ?? [];

  return (
    <div className="min-h-screen">
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/topology" className="text-sm hover:underline">ผังเครือข่าย</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">Network Diagram</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">Network Diagram</h1>
            <p className="text-xs text-gray-500">สร้างแผนผัง node-to-node · บันทึกด้วย optimistic version · ตรวจสอบก่อนใช้งาน</p>
          </div>
          <Link href="/topology" className="rounded-md border border-teal-700 px-3 py-1.5 text-xs text-teal-800">ไปที่ Topology</Link>
        </div>

        <div className="mt-4">
          {diagramsRes.data ? (
            <DiagramWorkspace initialDiagrams={diagramsRes.data.data} canWrite={permissions.includes("topology.write")} />
          ) : (
            <div className="card p-6 text-sm text-red-800">โหลด diagram ไม่ได้ (สถานะ {diagramsRes.status})</div>
          )}
        </div>
      </main>
    </div>
  );
}
