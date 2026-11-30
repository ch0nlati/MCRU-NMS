import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { apiFetch, type IncidentDetail, type Me } from "@/lib/api";
import { Severity, Status } from "@/components/badges";
import { LogoutButton } from "@/components/LogoutButton";
import { IncidentActions } from "@/components/IncidentActions";

export const dynamic = "force-dynamic";

const STEP_TH = ["รับแจ้งเหตุ", "ประเมินผลกระทบ", "ตรวจหาจุดขัดข้อง", "แก้ไขปัญหา", "ทดสอบและยืนยัน", "บันทึกและปิดงาน", "วิเคราะห์และป้องกัน"];

function thaiTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const detail = await apiFetch<{ data: IncidentDetail }>(`/api/v1/incidents/${id}`);
  if (detail.status === 404) notFound();
  if (!detail.data) {
    return <div className="p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {detail.status})</div>;
  }
  const inc = detail.data.data;

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/incidents" className="text-sm hover:underline">เหตุขัดข้อง</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="mono text-sm">{inc.no}</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">เหตุขัดข้อง {inc.no}</h1>
          <Severity value={inc.severity} />
          <Status value={inc.status} />
          <span className="text-xs text-gray-500">อ้างอิงคู่มือ: ภาพที่ 4.1, ตารางที่ 4.1, ภาคผนวก ก</span>
          {inc.responseMinutes !== null ? (
            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${inc.responseMinutes <= 15 ? "border-green-200 bg-green-50 text-green-800" : "border-orange-200 bg-orange-50 text-orange-800"}`}>
              ตอบสนอง {inc.responseMinutes} นาที (เป้า ≤ 15 นาที ในเวลาราชการ)
            </span>
          ) : null}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-4 lg:col-span-1">
            <h2 className="mb-3 text-sm font-semibold">แบบบันทึกเหตุขัดข้อง (ภาคผนวก ก)</h2>
            <dl className="space-y-2 text-sm">
              {[
                ["ช่องทางรับแจ้ง", inc.channel === "nms" ? "NMS (อัตโนมัติ)" : inc.channel],
                ["ตรวจพบโดย NMS ก่อน", inc.detectedByNms ? "ใช่" : "ไม่ใช่"],
                ["จุดที่เกิดเหตุ", inc.locationText ?? "—"],
                ["อาการที่พบ", inc.symptom ?? "—"],
                ["ขอบเขตผลกระทบ", inc.impactScope ?? "—"],
                ["สาเหตุที่พบ", inc.cause ?? "— (ยังไม่ระบุ)"],
                ["วิธีการแก้ไข", inc.resolution ?? "—"],
                ["ระยะเวลาหยุดให้บริการ", inc.downtimeMinutes === null ? "—" : `${inc.downtimeMinutes} นาที`],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_1fr] gap-2">
                  <dt className="text-xs text-gray-500">{k}</dt>
                  <dd className="text-xs text-gray-800">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 rounded-md border border-yellow-200 bg-yellow-50 px-3 py-2 text-[11px] text-yellow-900">
              ปิดงานไม่ได้จนกว่าช่องบังคับจะครบ (สาเหตุ วิธีแก้ไข เวลาแก้เสร็จ ระยะหยุด) — ระบบตรวจที่ API
            </div>
          </div>

          <div className="card p-4 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold">ขั้นตอนตามตารางที่ 4.1</h2>
            <ol className="space-y-2">
              {STEP_TH.map((label, idx) => {
                const step = inc.steps.find((s) => s.stepNo === idx + 1);
                const done = Boolean(step?.endedAt);
                const active = Boolean(step?.startedAt) && !done;
                return (
                  <li key={label} className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                        done ? "bg-green-600 text-white" : active ? "bg-teal-700 text-white" : "border border-gray-300 bg-gray-50 text-gray-500"
                      }`}
                    >
                      {done ? "✓" : idx + 1}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{idx + 1}. {label}</div>
                      <div className="text-[11px] text-gray-500">
                        เริ่ม {thaiTime(step?.startedAt ?? null)} · จบ {thaiTime(step?.endedAt ?? null)}
                        {step?.note ? ` · ${step.note}` : ""}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <IncidentActions id={inc.id} status={inc.status} severity={inc.severity} hasRca={Boolean(inc.rca)} />

            {inc.rca ? (
              <div className="mt-3 rounded-md border border-teal-200 bg-teal-50 p-3 text-xs">
                <div className="font-semibold text-teal-900">RCA (ครบกำหนด {thaiTime(inc.rca.dueAt)})</div>
                <div className="mt-1 text-teal-900">สาเหตุที่แท้จริง: {inc.rca.rootCause}</div>
                <div className="text-teal-800">วิธีวิเคราะห์: {inc.rca.method === "osi" ? "ไล่ชั้น OSI" : "5 Whys"}</div>
              </div>
            ) : null}

            <p className="mt-4 text-[11px] text-gray-500">
              ทุกการดำเนินการถูกบันทึกใน Audit Log และตรวจสิทธิ์ที่เซิร์ฟเวอร์ — ปิดงานไม่ได้ถ้าช่องบังคับไม่ครบ
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
