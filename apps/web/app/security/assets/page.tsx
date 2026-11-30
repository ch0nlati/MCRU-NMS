import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DeviceList, type FirewallReview, type Me, type Vulnerability } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { AssetsPanel } from "@/components/AssetsPanel";

export const dynamic = "force-dynamic";

export default async function SecurityAssetsPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [vulns, reviews, devices] = await Promise.all([
    apiFetch<{ data: Vulnerability[] }>("/api/v1/security/vulnerabilities"),
    apiFetch<{ data: FirewallReview[] }>("/api/v1/security/firewall-reviews"),
    apiFetch<DeviceList>("/api/v1/devices?pageSize=100"),
  ]);
  const canWrite = (me.data?.user.permissions ?? []).includes("security.write");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/security" className="text-sm hover:underline">ความปลอดภัย</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ช่องโหว่ / Firewall</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">ทะเบียนช่องโหว่ และทบทวน Firewall</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 3.2.1 ข้อ 5, 4.2.5 ข้อ 1 · SM-07/08 · บันทึกผลและ Audit ทุกครั้ง</p>
        <div className="mt-4">
          {!vulns.data || !reviews.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (vulns {vulns.status}, reviews {reviews.status})</div>
          ) : (
            <AssetsPanel vulnerabilities={vulns.data.data} reviews={reviews.data.data} devices={devices.data?.data ?? []} canWrite={canWrite} />
          )}
        </div>
      </main>
    </div>
  );
}
