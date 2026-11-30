import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Change, type DeviceList, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { ChangesPanel } from "@/components/ChangesPanel";

export const dynamic = "force-dynamic";

export default async function ChangesPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [changes, devices] = await Promise.all([
    apiFetch<{ data: Change[] }>("/api/v1/changes?limit=50"),
    apiFetch<DeviceList>("/api/v1/devices?pageSize=100"),
  ]);
  const canWrite = (me.data?.user.permissions ?? []).includes("change.write");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">เปลี่ยนแปลงระบบ</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">ขอเปลี่ยนแปลงระบบ (Change Management)</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 3.2.4 · ต้องมี Backup ก่อนเริ่ม, ผู้อนุมัติ ≠ ผู้ขอ, บันทึกผลทดสอบและทะเบียน</p>
        <div className="mt-4">
          {!changes.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {changes.status})</div>
          ) : (
            <ChangesPanel changes={changes.data.data} devices={devices.data?.data ?? []} canWrite={canWrite} />
          )}
        </div>
      </main>
    </div>
  );
}
