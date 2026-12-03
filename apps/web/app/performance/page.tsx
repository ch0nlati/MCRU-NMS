import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type LinksData, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { Sparkline } from "@/components/Sparkline";

export const dynamic = "force-dynamic";

type AvailabilityResponse = {
  data: { availabilityPct: number; downMinutes: number; totalMinutes: number; targetPct: number; simulated?: boolean } | null;
  note?: string;
};

function utilClass(value: number | null): string {
  if (value === null) return "border-gray-200 bg-gray-50 text-gray-600";
  if (value >= 80) return "border-red-200 bg-red-50 text-red-800";
  if (value >= 70) return "border-orange-200 bg-orange-50 text-orange-800";
  return "border-green-200 bg-green-50 text-green-800";
}

export default async function PerformancePage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const month = new Date().toISOString().slice(0, 7);
  const [links, availability] = await Promise.all([
    apiFetch<LinksData>("/api/v1/performance/links"),
    apiFetch<AvailabilityResponse>(`/api/v1/kpi/availability?month=${month}`),
  ]);
  const data = links.data;
  const isPrometheus = data?.provider === "prometheus";

  return (
    <div className="min-h-screen">
      <div className={`px-4 py-1.5 text-center text-[11px] text-white ${isPrometheus ? "bg-teal-800" : "bg-violet-900"}`}>
        {isPrometheus ? "สภาพแวดล้อม: ข้อมูลจริง — Prometheus / SNMP Exporter" : "สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง"}
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ประสิทธิภาพ</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="mb-4">
          <h1 className="text-2xl font-bold">ประสิทธิภาพเครือข่าย</h1>
          <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.2, 3.2.2 · Utilization, 95th Percentile และ Availability จากข้อมูลจริง</p>
        </div>

        <div className="mb-4 rounded-lg border border-teal-200 bg-teal-50 p-4 text-xs text-teal-950">
          <div className="font-semibold">วิธีอ่านค่าหน้านี้</div>
          <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
            <li><b>Utilization</b> = ค่าเฉลี่ย 5 นาทีของ <span className="mono">rate(ifHCInOctets + ifHCOutOctets)</span> เทียบกับความเร็ว Interface — ไม่ใช่ค่าสะสม</li>
            <li><b>95th 24 ชม.</b> และ <b>95th 30 วัน</b> = ค่าเปอร์เซ็นไทล์ที่ 95 ของ Utilization ในช่วงนั้น ต้องมีประวัติ scrape ต่อเนื่อง</li>
            <li><b>Throughput</b> = ค่าล่าสุดที่คำนวณได้ (Gbps) · <b>—</b> หมายถึงยังไม่มี metric/ข้อมูลเพียงพอ</li>
            <li>สี: เขียว &lt; 70% · ส้ม 70–79% · แดง ≥ 80% · <b>Down</b> หมายถึง operStatus ไม่ใช่ up</li>
          </ul>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <div className="text-xs text-gray-500">Availability เดือน {month}</div>
            <div className="mt-1 text-3xl font-bold">
              {availability.data?.data ? `${availability.data.data.availabilityPct}%` : "—"}
            </div>
            <div className="text-[11px] text-gray-500">
              {availability.data?.data
                ? `เป้า ≥ ${availability.data.data.targetPct}% · down ${availability.data.data.downMinutes} นาที`
                : isPrometheus
                  ? "ยังไม่มี metric Availability/WAN ใน Prometheus"
                  : availability.data?.note ?? "รอ Collector"}
            </div>
            {isPrometheus && availability.data?.data ? (
              <div className="mt-1 text-[10px] text-amber-700">ค่าเฉลี่ย up ของทุก target ใน Prometheus — ยังไม่ใช่ SLA ต่อลิงก์</div>
            ) : null}
          </div>
          <div className="card p-4">
            <div className="text-xs text-gray-500">แหล่งข้อมูล</div>
            <div className="mt-1 text-lg font-semibold">{data?.provider ?? "—"}</div>
            <div className="text-[11px] text-gray-500">
              {isPrometheus ? "Prometheus · snmp_exporter (SNMP poll ทุก 120 วินาที)" : data?.note ?? "—"}
            </div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-gray-500">ลิงก์ที่ติดตาม</div>
            <div className="mt-1 text-3xl font-bold">{data?.links.length ?? 0}</div>
            <div className="text-[11px] text-gray-500">Core / Distribution interfaces · ความเร็ว &gt; 0</div>
          </div>
        </div>

        {!data ? (
          <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {links.status})</div>
        ) : data.links.length === 0 ? (
          <div className="card p-6 text-sm text-gray-500">ยังไม่มี Interface ที่ติดตาม — เพิ่มอุปกรณ์และ Interface ก่อน</div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data.links.map((link) => (
              <div key={link.interfaceId} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="mono text-sm font-semibold">{link.device} · {link.ifName}</div>
                    <div className="text-[11px] text-gray-500">
                      {link.alias ?? "—"} · {link.layer} · {link.speedMbps.toLocaleString()} Mbps · {link.operStatus ?? "unknown"}
                    </div>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${utilClass(link.currentUtilPct)}`}>
                    {link.operStatus !== "up" ? "Down" : link.currentUtilPct === null ? "ไม่มีข้อมูล" : `${link.currentUtilPct}%`}
                  </span>
                </div>

                {link.note ? <div className="mt-2 text-[11px] text-orange-700">{link.note}</div> : null}

                <div className="mt-3">
                  <Sparkline points={link.series} />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div><div className="text-gray-500">95th 24 ชม.</div><div className="font-semibold">{link.p95_24h === null ? "—" : `${link.p95_24h}%`}</div></div>
                  <div><div className="text-gray-500">95th 30 วัน</div><div className="font-semibold">{link.p95_30d === null ? "—" : `${link.p95_30d}%`}</div></div>
                  <div><div className="text-gray-500">Throughput</div><div className="font-semibold">{link.currentBps === null ? "—" : `${(link.currentBps / 1e9).toFixed(2)} Gbps`}</div></div>
                  <div><div className="text-gray-500">เป้า 95th</div><div className="font-semibold">≤ 70%</div></div>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          {isPrometheus
            ? "ข้อมูลจริงจาก Prometheus / snmp_exporter · ค่า Utilization คำนวณจาก rate 5 นาที · กราฟ 24 ชม. และ 95th 30 วันจะสมบูรณ์เมื่อมีประวัติ scrape ต่อเนื่อง · ค่า “—” คือยังไม่มีข้อมูล"
            : "ค่าในโหมด simulated เป็นข้อมูลจำลองสำหรับพัฒนา — เมื่อตั้ง PROMETHEUS_URL และ METRICS_PROVIDER=prometheus ระบบจะอ่านค่าจริง"}
        </p>
      </main>
    </div>
  );
}
