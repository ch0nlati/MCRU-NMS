import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type Notification } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { NotificationsPanel } from "@/components/NotificationsPanel";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const list = await apiFetch<{ data: Notification[]; unreadCount: number }>("/api/v1/notifications");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">การแจ้งเตือน</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 py-6">
        <h1 className="text-2xl font-bold">การแจ้งเตือน</h1>
        <p className="text-xs text-gray-500">แจ้งเตือนในระบบ (Change รออนุมัติ/ผลอนุมัติ) — ยังไม่มีการส่งอีเมลในรุ่นนี้</p>
        <div className="mt-4">
          {!list.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {list.status})</div>
          ) : (
            <NotificationsPanel items={list.data.data} unreadCount={list.data.unreadCount} />
          )}
        </div>
      </main>
    </div>
  );
}
