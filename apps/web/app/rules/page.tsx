import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { Severity } from "@/components/badges";
import { LogoutButton } from "@/components/LogoutButton";
import { RuleApprove } from "@/components/RuleApprove";
import { RuleCreateForm } from "@/components/RuleCreateForm";

export const dynamic = "force-dynamic";

type Rule = {
  id: string;
  name: string;
  metric: string;
  operator: string;
  threshold: number;
  durationSec: number;
  severity: string;
  status: string;
  approvedAt: string | null;
};

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
};

export default async function RulesPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const list = await apiFetch<{ data: Rule[]; meta: { total: number } }>("/api/v1/rules?pageSize=100");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">เกณฑ์แจ้งเตือน</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <h1 className="text-2xl font-bold">เกณฑ์แจ้งเตือน</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 1.6 ข้อ 2, 3.2.3 · ผู้เสนอ ≠ ผู้อนุมัติ (SoD)</p>

        <RuleCreateForm />

        {!list.data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {list.status})</div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                  <th className="px-3 py-2">ชื่อเกณฑ์</th>
                  <th className="px-3 py-2">ตัวชี้วัด</th>
                  <th className="px-3 py-2">เงื่อนไข</th>
                  <th className="px-3 py-2">ระดับ</th>
                  <th className="px-3 py-2">สถานะ</th>
                  <th className="px-3 py-2">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-3 py-2 font-medium">{r.name}</td>
                    <td className="mono px-3 py-2 text-xs">{r.metric}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.operator} {r.threshold}
                      {r.durationSec > 0 ? ` ต่อเนื่อง ${Math.round(r.durationSec / 60)} นาที` : ""}
                    </td>
                    <td className="px-3 py-2"><Severity value={r.severity} /></td>
                    <td className="px-3 py-2 text-xs">{STATUS_TH[r.status] ?? r.status}</td>
                    <td className="px-3 py-2">{r.status === "pending_approval" ? <RuleApprove id={r.id} /> : <span className="text-xs text-gray-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          การอนุมัติต้องเป็นผู้อนุมัติที่ไม่ใช่ผู้เสนอ — API ตรวจ SoD และบันทึก Audit ทุกครั้ง; การสร้าง/แก้เกณฑ์ผ่าน API (หน้าจอสร้างจะเพิ่มใน P4c)
        </p>
      </main>
    </div>
  );
}
