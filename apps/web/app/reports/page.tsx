import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type MonthlyReport } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { ReportPanel } from "@/components/ReportPanel";

export const dynamic = "force-dynamic";

function passBadge(pass: boolean | null) {
  if (pass === null) return <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] text-gray-600">ไม่ประเมิน</span>;
  return pass ? (
    <span className="rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] text-green-800">ผ่าน</span>
  ) : (
    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] text-red-800">ไม่ผ่าน</span>
  );
}

export default async function ReportsPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const month = new Date().toISOString().slice(0, 7);
  const report = await apiFetch<{ data: MonthlyReport }>(`/api/v1/reports/monthly?month=${month}`);
  const data = report.data?.data;
  const content = data?.content;
  const sections = (content?.sections ?? {}) as Record<string, Record<string, unknown>>;
  const kpis = content?.kpis ?? [];

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white print:hidden">รายงานจากฐานข้อมูล NMS — ตัวชี้วัดที่ยังไม่มีแหล่งข้อมูลจะแสดง “—”</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">รายงานประจำเดือน</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">รายงานประจำเดือน {month}</h1>
            <p className="text-xs text-gray-500">
              ภาคผนวก ค (8 หัวข้อ) + ตัวชี้วัด 7 ตัว (ตาราง 4.7) ·{" "}
              {data ? (data.status === "submitted" ? `ส่งแล้ว ${data.submittedAt ?? ""}` : "ฉบับร่าง") : "—"}
            </p>
          </div>
          <div className="text-[11px] text-gray-500">
            {data?.hash ? <div className="mono">hash {data.hash.slice(0, 16)}…</div> : null}
            <Link className="mt-1 inline-block rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50" href="/reports/weekly">
              รายงานรายสัปดาห์ →
            </Link>
            <Link className="mt-1 ml-1 inline-block rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50" href="/reports/annual">
              รายปี
            </Link>
          </div>
        </div>

        {!data ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดรายงานไม่ได้ (สถานะ {report.status})</div>
        ) : (
          <>
            {Array.isArray(content?.notes) && content.notes.length > 0 ? (
              <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {content.notes.join(" · ")}
              </div>
            ) : null}
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-3 py-2">ตัวชี้วัด</th>
                    <th className="px-3 py-2">ค่า</th>
                    <th className="px-3 py-2">เป้าหมาย</th>
                    <th className="px-3 py-2">สถานะ</th>
                    <th className="px-3 py-2">แหล่ง</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.map((k) => (
                    <tr key={k.code} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 text-xs">{k.label}</td>
                      <td className="px-3 py-2 text-sm font-semibold">{k.value === null ? "—" : `${k.value} ${k.unit}`}</td>
                      <td className="px-3 py-2 text-xs">{k.target}</td>
                      <td className="px-3 py-2">{passBadge(k.pass)}</td>
                      <td className="px-3 py-2 text-[11px] text-gray-500">{k.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="card p-4">
                <h2 className="text-sm font-semibold">1. สรุปภาพรวม</h2>
                <p className="mt-1 text-xs text-gray-700">{String(sections.overview?.summary ?? "—")}</p>
                <div className="mt-2 text-xs text-gray-600">
                  Availability {String(sections.overview?.availabilityPct ?? "—")}% · เหตุวิกฤต/สูง {String(sections.overview?.criticalHigh ?? "—")} รายการ
                </div>
              </div>
              <div className="card p-4">
                <h2 className="text-sm font-semibold">4. เหตุขัดข้อง</h2>
                <div className="mt-1 text-xs text-gray-700">
                  ทั้งหมด {String(sections.incidents?.total ?? "—")} · ปิด {String(sections.incidents?.closed ?? "—")} · MTTR {String(sections.incidents?.mttrHours ?? "—")} ชม. · NMS ตรวจพบ {String(sections.incidents?.detectedPct ?? "—")}%
                </div>
              </div>
              <div className="card p-4">
                <h2 className="text-sm font-semibold">5. การเปลี่ยนแปลง</h2>
                <div className="mt-1 text-xs text-gray-700">
                  ทั้งหมด {String(sections.changes?.total ?? "—")} · เสร็จ {String(sections.changes?.completed ?? "—")} · ย้อนคืน {String(sections.changes?.rolledBack ?? "—")} · รออนุมัติ {String(sections.changes?.pendingApproval ?? "—")}
                </div>
              </div>
              <div className="card p-4">
                <h2 className="text-sm font-semibold">6. ความปลอดภัย</h2>
                <div className="mt-1 text-xs text-gray-700">
                  เหตุการณ์ {String(sections.security?.total ?? "—")} · สูง/วิกฤต {String(sections.security?.high ?? "—")} · กฎหมาย {String(sections.security?.legal ?? "—")} · PDPA {String(sections.security?.pdpa ?? "—")}
                </div>
              </div>
              <div className="card p-4">
                <h2 className="text-sm font-semibold">7. บัญชีจราจร</h2>
                <div className="mt-1 text-xs text-gray-700">
                  ความครบถ้วน {String(sections.accounting?.completenessPct ?? "—")}% · ขาด {String(sections.accounting?.missingDays ?? "—")} วัน-ลิงก์
                </div>
              </div>
              <div className="card p-4">
                <h2 className="text-sm font-semibold">3. ประสิทธิภาพ</h2>
                <div className="mt-1 text-xs text-gray-700">
                  Top 95th: {Array.isArray(sections.performance?.topLinks) && (sections.performance.topLinks as Array<{ device: string; ifName: string; p95: number | null }>).slice(0, 2).map((l) => `${l.device}/${l.ifName} ${l.p95 ?? "—"}%`).join(" · ")}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <ReportPanel
                month={month}
                status={data.status}
                recommendations={String(content?.recommendations ?? "")}
                satisfactionScore={content?.satisfactionScore ?? null}
                official={(content as { official?: { letterNo?: string; signerName?: string; position?: string } })?.official}
              />
            </div>

            <p className="mt-3 text-[11px] text-gray-500">
              รายงานที่ส่งแล้วจะถูกล็อกด้วย hash — ฉบับพิมพ์/PDF ใช้ปุ่มพิมพ์ของเบราว์เซอร์ (รูปแบบราชการจะปรับใน Phase 6)
            </p>
          </>
        )}
      </main>
    </div>
  );
}
