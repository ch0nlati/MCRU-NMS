import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type ChecklistRun, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { ChecklistForm } from "@/components/ChecklistForm";

export const dynamic = "force-dynamic";

function thaiDate(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

export default async function ChecklistPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const today = await apiFetch<{ data: ChecklistRun; date: string }>("/api/v1/checklist/today");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ตรวจประจำวัน</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <div className="mb-4">
          <h1 className="text-2xl font-bold">ตรวจสอบประจำวัน (Daily Checklist)</h1>
          <p className="text-xs text-gray-500">
            อ้างอิงคู่มือ: ภาคผนวก ง · {today.data ? thaiDate(today.data.data.runDate) : "—"} · ผู้ตรวจ {me.data?.user.fullName}
          </p>
        </div>

        {!today.data ? (
          <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {today.status})</div>
        ) : (
          <>
            <div className="mb-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              ระบบเติมผลล่วงหน้าเท่าที่วัดได้ (ข้อ 2 และ 4 จากข้อมูลในระบบ) — ข้อที่ยังไม่มีแหล่งข้อมูลจะแสดง "ไม่ทราบ"
              และผู้ตรวจต้องยืนยันเป็น ปกติ/ผิดปกติ ด้วยตนเอง
            </div>
            <ChecklistForm run={today.data.data} />
          </>
        )}
      </main>
    </div>
  );
}
