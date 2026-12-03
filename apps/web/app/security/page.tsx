import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me, type SecurityEvent, type SecurityPosture } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { SecurityPanel } from "@/components/SecurityPanel";

export const dynamic = "force-dynamic";

type Summary = { total: number; open: number; high: number; legal: number; pdpa: number; openVulns: number; authFailures24h: number };

export default async function SecurityPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [summary, events, posture, live] = await Promise.all([
    apiFetch<{ data: Summary }>("/api/v1/security/summary"),
    apiFetch<{ data: SecurityEvent[] }>("/api/v1/security/events"),
    apiFetch<{ data: SecurityPosture }>("/api/v1/security/posture"),
    apiFetch<{ provider: string; healthy: boolean }>("/api/v1/dashboard/live"),
  ]);
  const s = summary.data?.data;
  const p = posture.data?.data;
  const isPrometheus = live.data?.provider === "prometheus" && live.data?.healthy === true;

  return (
    <div className="min-h-screen">
      <div className={`px-4 py-1.5 text-center text-[11px] text-white ${isPrometheus ? "bg-teal-800" : "bg-violet-900"}`}>
        {isPrometheus ? "ข้อมูลจริง — Security Events / SNMP Posture · ยังไม่มีแหล่ง SIEM" : "สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง"}
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ความปลอดภัย</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold">ความปลอดภัย (Security)</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.5 · ทะเบียนเหตุการณ์ 7 ชั้น + ตรวจสถานะความปลอดภัยอุปกรณ์ (ไม่สร้าง SIEM ซ้ำ)</p>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/security/assets">
            ทะเบียนช่องโหว่ / Firewall review
          </Link>
        </div>

        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          ตัวเลข <b>0</b> ในหน้านี้หมายถึงยังไม่มีระเบียนในฐานข้อมูล NMS/ยังไม่เชื่อมแหล่ง SIEM — ไม่ได้ยืนยันว่าองค์กรไม่มีเหตุการณ์
          · Posture ตรวจเฉพาะข้อมูล SNMP ของอุปกรณ์ในทะเบียน
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-6">
          {[
            ["เหตุการณ์ทั้งหมด", s?.total ?? "—"],
            ["เปิดอยู่", s?.open ?? "—"],
            ["ระดับสูง/วิกฤต", s?.high ?? "—"],
            ["เข้าข่ายกฎหมาย", s?.legal ?? "—"],
            ["PDPA", s?.pdpa ?? "—"],
            ["Auth ผิดพลาด 24 ชม.", s?.authFailures24h ?? "—"],
          ].map(([label, value]) => (
            <div key={String(label)} className="card p-3">
              <div className="text-[11px] text-gray-500">{label}</div>
              <div className="mt-1 text-2xl font-bold">{value}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            {!events.data ? (
              <div className="card p-4 text-sm text-red-800">โหลดเหตุการณ์ไม่ได้ (สถานะ {events.status})</div>
            ) : (
              <SecurityPanel events={events.data.data} />
            )}
            {events.data && events.data.data.length === 0 ? (
              <div className="mt-2 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
                ยังไม่มีเหตุการณ์ความปลอดภัยในฐานข้อมูล — ต้องเชื่อม SIEM หรือบันทึกเหตุการณ์ก่อน
              </div>
            ) : null}
          </div>
          <div className="card p-4">
            <h2 className="text-sm font-semibold">สถานะความปลอดภัยอุปกรณ์</h2>
            <p className="mt-1 text-[11px] text-gray-500">
              ตรวจ SNMP version / community ค่าเริ่มต้น / การเข้าถึงจากนอก Management VLAN
              {p ? ` · ตรวจ ${p.devicesChecked} อุปกรณ์` : ""}
            </p>
            {!p ? (
              <div className="mt-2 text-sm text-red-800">โหลดไม่ได้ (สถานะ {posture.status})</div>
            ) : p.findings.length === 0 ? (
              <div className="mt-2 text-sm text-green-800">ไม่พบความเสี่ยงจากข้อมูลทะเบียน</div>
            ) : (
              <ul className="mt-2 max-h-96 space-y-1 overflow-auto text-xs">
                {p.findings.map((f, index) => (
                  <li key={index} className="border-b border-gray-100 py-1 last:border-0">
                    <span className="mono">{f.device}</span>
                    <span className={`ml-2 rounded-full border px-1.5 py-0.5 text-[10px] ${f.severity === "critical" ? "border-red-200 bg-red-50 text-red-800" : "border-orange-200 bg-orange-50 text-orange-800"}`}>{f.severity}</span>
                    <div className="text-gray-600">{f.issue}</div>
                  </li>
                ))}
              </ul>
            )}
            {s ? <div className="mt-2 text-[11px] text-gray-500">ช่องโหว่เปิด: {s.openVulns} รายการ</div> : null}
          </div>
        </div>
      </main>
    </div>
  );
}
