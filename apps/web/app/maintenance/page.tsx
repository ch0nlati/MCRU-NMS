import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DeviceList, type MaintenanceWindow, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { MaintenancePanel } from "@/components/MaintenancePanel";

export const dynamic = "force-dynamic";

export default async function MaintenancePage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [windows, devices] = await Promise.all([
    apiFetch<{ data: MaintenanceWindow[]; now: string }>("/api/v1/maintenance-windows"),
    apiFetch<DeviceList>("/api/v1/devices?pageSize=100"),
  ]);
  const canManage = (me.data?.user.permissions ?? []).includes("settings.manage");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">Maintenance Window</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">ช่วง Maintenance</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 1.6 ข้อ 3, 3.2.3 · ระงับการแจ้งเตือนระหว่างทำงานตามแผน และบันทึก Audit</p>

        <div className="mt-4">
          {!windows.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {windows.status})</div>
          ) : (
            <MaintenancePanel
              windows={windows.data.data}
              devices={devices.data?.data ?? []}
              canManage={canManage}
              now={windows.data.now}
            />
          )}
        </div>
      </main>
    </div>
  );
}
