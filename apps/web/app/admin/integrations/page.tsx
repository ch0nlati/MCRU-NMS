import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Integration, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { IntegrationPanel } from "@/components/IntegrationPanel";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const allowed = (me.data?.user.permissions ?? []).includes("audit.read");
  if (!allowed) {
    return (
      <div className="min-h-screen p-8">
        <h1 className="text-xl font-bold">ไม่มีสิทธิ์เข้าถึง</h1>
        <Link className="mt-4 inline-block text-sm text-teal-800 underline" href="/">กลับ Dashboard</Link>
      </div>
    );
  }
  const list = await apiFetch<{ data: Integration[] }>("/api/v1/integrations");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผู้ดูแล · Integration</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">Integration (SIEM/Wazuh)</h1>
        <p className="text-xs text-gray-500">อ่านแจ้งเตือนเท่านั้น — ไม่สร้าง SIEM ซ้ำ · API key เข้ารหัสด้วย MASTER_KEY</p>
        <div className="mt-4">
          {!list.data ? <div className="card p-6 text-sm text-red-800">โหลดไม่ได้ (สถานะ {list.status})</div> : <IntegrationPanel integrations={list.data.data} />}
        </div>
      </main>
    </div>
  );
}
