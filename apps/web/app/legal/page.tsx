import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DisclosureRequest, type LegalHold, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { LegalPanel } from "@/components/LegalPanel";

export const dynamic = "force-dynamic";

export default async function LegalPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const allowed = (me.data?.user.permissions ?? []).includes("legal.manage");
  if (!allowed) {
    return (
      <div className="min-h-screen p-8">
        <h1 className="text-xl font-bold">ไม่มีสิทธิ์เข้าถึง</h1>
        <p className="mt-2 text-sm text-gray-600">หน้านี้ต้องมีสิทธิ์ legal.manage (ผู้ดูแลความปลอดภัย/ผู้มีอำนาจ)</p>
        <Link className="mt-4 inline-block text-sm text-teal-800 underline" href="/">กลับ Dashboard</Link>
      </div>
    );
  }
  const [holds, disclosures] = await Promise.all([
    apiFetch<{ data: LegalHold[] }>("/api/v1/legal/holds"),
    apiFetch<{ data: DisclosureRequest[] }>("/api/v1/legal/disclosures"),
  ]);

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">กฎหมาย/เปิดเผยข้อมูล</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">Legal Hold / Disclosure</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 3.1.1 ข้อ 2, 4.2.4 ข้อ 7 · เก็บต่อ ≤ 6 เดือน/ครั้ง, รวม ≤ 2 ปี · ส่งมอบพร้อม Hash</p>
        <div className="mt-4">
          {!holds.data || !disclosures.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (holds {holds.status}, disclosures {disclosures.status})</div>
          ) : (
            <LegalPanel holds={holds.data.data} disclosures={disclosures.data.data} />
          )}
        </div>
      </main>
    </div>
  );
}
