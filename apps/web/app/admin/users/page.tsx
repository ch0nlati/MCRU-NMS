import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type AdminUser, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { UsersPanel } from "@/components/UsersPanel";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  if (!(me.data?.user.permissions ?? []).includes("user.manage")) {
    return <div className="p-8"><h1 className="text-xl font-bold">ไม่มีสิทธิ์เข้าถึง</h1><Link className="mt-4 inline-block text-teal-800 underline" href="/">กลับ Dashboard</Link></div>;
  }
  const [users, roles] = await Promise.all([
    apiFetch<{ data: AdminUser[] }>("/api/v1/users"),
    apiFetch<{ data: Array<{ code: string; nameTh: string }> }>("/api/v1/roles"),
  ]);

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ผู้ดูแล · ผู้ใช้</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">จัดการผู้ใช้</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.4 ข้อ 1 · RBAC + Least Privilege · การรีเซ็ต MFA/รหัสผ่านถูกบันทึก Audit</p>
        <div className="mt-4">
          {!users.data || !roles.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (users {users.status}, roles {roles.status})</div>
          ) : (
            <UsersPanel users={users.data.data} roles={roles.data.data} currentUserId={me.data?.user.id ?? ""} />
          )}
        </div>
      </main>
    </div>
  );
}
