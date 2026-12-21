import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type LiveData, type Me, type Summary } from "@/lib/api";
import { Severity, Status } from "@/components/badges";
import { LogoutButton } from "@/components/LogoutButton";
import { Sparkline } from "@/components/Sparkline";
import { Realtime } from "@/components/Realtime";

export const dynamic = "force-dynamic";

function thaiTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint ? <span className="text-[11px] text-gray-500">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return <div className="rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-xs text-gray-500">{text}</div>;
}

export default async function DashboardPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");

  const [summary, live, notes] = await Promise.all([
    apiFetch<Summary>("/api/v1/dashboard/summary"),
    apiFetch<LiveData>("/api/v1/dashboard/live"),
    apiFetch<{ data: unknown[]; unreadCount: number }>("/api/v1/notifications"),
  ]);
  if (summary.status === 401) redirect("/login");

  const data = summary.data;
  const liveData = live.data;
  const prometheusConnected = liveData?.provider === "prometheus" && liveData.healthy === true;
  const isSimulated = liveData ? liveData.provider === "simulated" : data?.dataOrigins !== "production";
  const interfaceCount = liveData?.interfaces?.count ?? 0;
  const trafficWaiting = prometheusConnected
    ? interfaceCount === 0
      ? "เชื่อม Prometheus แล้ว แต่ยังไม่มี Interface ในทะเบียน (0) — เพิ่มอุปกรณ์/Interface ก่อน"
      : "เชื่อม Prometheus แล้ว แต่ยังไม่มี time-series จาก Interface"
    : "รอเชื่อม Collector (Prometheus + blackbox_exporter)";

  return (
    <div className="min-h-screen">
      {isSimulated ? (
        <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">
          สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง (sim-*) · ไม่ใช่ระบบจริง
        </div>
      ) : prometheusConnected ? (
        <div className="bg-teal-800 px-4 py-1.5 text-center text-[11px] text-white">
          ข้อมูลจริง — Prometheus / SNMP Exporter · บางตัวชี้วัดยังไม่มีแหล่งข้อมูล
        </div>
      ) : null}

      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-teal-700 text-sm font-bold text-white">N</div>
            <div>
              <div className="text-sm font-bold text-teal-800">MCRU-NMS</div>
              <div className="text-[11px] text-gray-500">ระบบบริหารจัดการเครือข่าย</div>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-gray-600">
            <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/notifications">
              แจ้งเตือน {notes.data?.unreadCount ?? 0}
            </Link>
            {(me.data?.user.permissions ?? []).includes("audit.read") ? (
              <>
                <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/admin/email">
                  อีเมลออก
                </Link>
                <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/admin/integrations">
                  SIEM
                </Link>
                <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/admin/audit">
                  Audit
                </Link>
              </>
            ) : null}
            {(me.data?.user.permissions ?? []).includes("user.manage") ? (
              <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/admin/users">
                ผู้ใช้
              </Link>
            ) : null}
            {(me.data?.user.permissions ?? []).includes("legal.manage") ? (
              <Link className="rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-50" href="/legal">
                กฎหมาย
              </Link>
            ) : null}
            <span className="hidden sm:inline">{me.data?.user.fullName}</span>
            <span className="hidden rounded-full border border-gray-200 px-2 py-0.5 sm:inline">{me.data?.user.roles.map((r) => r.nameTh).join(" · ")}</span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">ภาพรวมเครือข่าย</h1>
            <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.1 (Fault), 4.2.2 (Performance) · {data ? thaiTime(data.generatedAt) : "—"}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/devices">
              ทะเบียนอุปกรณ์
            </Link>
            <Link className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-100" href="/inventory">
              Equipment Inventory
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/topology">
              ผังเครือข่าย
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/performance">
              ประสิทธิภาพ
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/accounting">
              บัญชีจราจร
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/security">
              ความปลอดภัย
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/reports">
              รายงาน
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/ipam">
              IPAM/VLAN
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/changes">
              เปลี่ยนระบบ
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/maintenance">
              Maintenance
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/checklist">
              ตรวจประจำวัน
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/discovery">
              ค้นหาอุปกรณ์
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/rules">
              เกณฑ์แจ้งเตือน
            </Link>
            <Link className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50" href="/account/mfa">
              MFA
            </Link>
            <Link className="rounded-md bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800" href="/incidents">
              ทะเบียนเหตุขัดข้อง
            </Link>
          </div>
        </div>

        {!data ? (
          <div className="card p-6 text-sm text-red-800">
            โหลดข้อมูลไม่ได้ (สถานะ {summary.status}) — ตรวจสอบว่า API ทำงานที่พอร์ต 4000
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "อุปกรณ์ทั้งหมด", value: liveData?.devices.total ?? data.devices.total, sub: `ยืนยันแล้ว ${data.devices.verified}`, href: "/devices" },
                { label: "ออนไลน์", value: liveData?.devices.online ?? "—", sub: liveData ? liveData.provider : "รอ Collector", href: "/devices/status?state=online" },
                { label: "ออฟไลน์", value: liveData?.devices.offline ?? "—", sub: "จาก Collector", href: "/devices/status?state=offline" },
                { label: "แจ้งเตือน (Warning)", value: liveData?.devices.warning ?? "—", sub: "จาก Collector", href: "/devices/status?state=warning" },
                { label: "เหตุขัดข้องเปิดอยู่", value: data.incidents.open, sub: "ทะเบียน Incident", href: "/incidents" },
                { label: "แจ้งเตือนค้าง", value: data.alerts.open, sub: `วิกฤต ${data.alerts.critical} · สูง ${data.alerts.high}`, href: "/rules" },
              ].map((s) => (
                <Link key={s.label} href={s.href} className="card block p-3 transition hover:border-teal-400 hover:bg-teal-50/40">
                  <div className="text-[11px] text-gray-500">{s.label}</div>
                  <div className="mt-1 text-2xl font-bold">{s.value}</div>
                  <div className="truncate text-[10px] text-gray-500" title={s.sub}>{s.sub}</div>
                </Link>
              ))}
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              <Card title="สถานะลิงก์อินเทอร์เน็ต" hint="4.2.1">
                {liveData?.traffic ? (
                  <div>
                    <div className="text-2xl font-bold">{liveData.traffic.currentUtilPct}%</div>
                    <div className="text-xs text-gray-700">{liveData.traffic.label}</div>
                    <div className="mt-1 text-[11px] text-gray-500">
                      {liveData.traffic.speedMbps.toLocaleString()} Mbps ·{" "}
                      {liveData.provider === "simulated" ? "ค่าจำลอง (ยังไม่เชื่อม Prometheus)" : "จาก Prometheus"}
                    </div>
                  </div>
                ) : (
                  <Waiting text={trafficWaiting} />
                )}
              </Card>
              <Card title="Core Switch" hint="2.1.3">
                <div className="text-sm">
                  อุปกรณ์ระดับ Core:{" "}
                  <b>{data.devices.byType.find((t) => t.type === "core_switch")?.count ?? 0}</b> ตัว
                </div>
                <div className="mt-2 text-[11px] text-gray-500">
                  {prometheusConnected
                    ? "SNMP/Prometheus เชื่อมแล้ว — ยังไม่มี metric CPU/RAM/อุณหภูมิ (ต้องเพิ่ม OID/collector)"
                    : "สถานะ CPU/RAM/อุณหภูมิ จะแสดงเมื่อเชื่อม SNMP"}
                </div>
              </Card>
              <Card title="ปริมาณการใช้ 24 ชม." hint="4.2.2">
                {liveData?.traffic ? (
                  <div>
                    <div className="mb-1 flex items-baseline justify-between">
                      <span className="text-xs text-gray-600">{liveData.traffic.label}</span>
                      <span className="text-lg font-semibold">{liveData.traffic.currentUtilPct}%</span>
                    </div>
                    <Sparkline points={liveData.traffic.series} />
                    <div className="mt-1 text-[10px] text-gray-500">
                      {liveData.traffic.speedMbps.toLocaleString()} Mbps · {liveData.provider === "simulated" ? "ข้อมูลจำลอง" : "Prometheus"}
                    </div>
                    <Link href={`/devices/${liveData.traffic.deviceId}/interfaces`} className="mt-2 inline-block text-[11px] font-semibold text-teal-800 hover:underline">
                      ดูรายละเอียด Interface ทั้งหมด →
                    </Link>
                  </div>
                ) : (
                  <Waiting text={trafficWaiting} />
                )}
              </Card>
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              <Card title="Access Point / ผู้ใช้" hint="TBD-DEV-03">
                {liveData?.ap ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div><Link href="/wlc/aps?state=online" className="text-xl font-bold hover:underline">{liveData.ap.online}/{liveData.ap.total}</Link><div className="text-[10px] text-gray-500">AP ออนไลน์</div></div>
                      <div><Link href="/wlc/stations" className="text-xl font-bold text-teal-800 hover:underline" title="ดูรายชื่อผู้ใช้ที่เชื่อมต่อ">{liveData.ap.clients.toLocaleString()}</Link><div className="text-[10px] text-gray-500">ผู้ใช้เชื่อมต่อ</div></div>
                      <div><Link href="/wlc/aps?state=offline" className="text-xl font-bold hover:underline">{liveData.ap.total - liveData.ap.online}</Link><div className="text-[10px] text-gray-500">AP หลุด</div></div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-gray-500">
                      <span>WLC ACC1 · อัปเดตทุก 5 นาที</span>
                      <Link href="/wlc/aps?state=all" className="font-semibold text-teal-800 hover:underline">ดูรายละเอียด AP →</Link>
                    </div>
                  </>
                ) : (
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
                    <div className="font-medium">ยังไม่มีแหล่งข้อมูล Wireless Controller</div>
                    <div className="mt-1 text-[11px] text-gray-500">
                      ยังไม่มี AP/WLC ในทะเบียนหรือ integration — จึงไม่สามารถแสดงจำนวน AP/ผู้ใช้ได้
                    </div>
                    <Link href="/equipment" className="mt-2 inline-block text-[11px] font-semibold text-teal-800 hover:underline">
                      ตรวจสอบ Equipment Inventory →
                    </Link>
                  </div>
                )}
              </Card>
              <Card title="เหตุขัดข้องล่าสุด">
                {data.incidents.latest.length === 0 ? (
                  <div className="text-xs text-gray-500">ไม่มีเหตุที่เปิดอยู่</div>
                ) : (
                  <ul className="divide-y divide-gray-100 text-sm">
                    {data.incidents.latest.map((i) => (
                      <li key={i.id} className="py-2">
                        <Link href={`/incidents/${i.id}`} className="font-medium text-teal-800 hover:underline">
                          {i.no}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
                          <Severity value={i.severity} />
                          <Status value={i.status} />
                          <span className="truncate">{i.symptom}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="แจ้งเตือนล่าสุด">
                {data.alerts.latest.length === 0 ? (
                  <div className="text-xs text-gray-500">ไม่มีการแจ้งเตือนค้าง</div>
                ) : (
                  <ul className="divide-y divide-gray-100 text-sm">
                    {data.alerts.latest.map((a) => (
                      <li key={a.id} className="py-2">
                        <div className="flex items-center gap-2">
                          <Severity value={a.severity} />
                          <span className="text-xs text-gray-500">{thaiTime(a.startedAt)}</span>
                        </div>
                        <div className="mt-1 text-xs text-gray-700">{a.message}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <Card title="ตัวชี้วัดเดือนนี้" hint="ตาราง 3.1 / 4.7">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-gray-500">Availability</div>
                    <Link href="/kpi/availability" className="text-lg font-semibold text-teal-800 hover:underline">
                      {liveData?.availability ? `${liveData.availability.availabilityPct}%` : "—"}
                    </Link>
                    <div className="text-[11px] text-gray-500">
                      {liveData?.availability
                        ? `เป้า ≥ ${liveData.availability.targetPct}% · down ${liveData.availability.downMinutes} นาที · ${liveData.availability.source === "prometheus-up-30d" ? "Prometheus up 30 วัน" : "ข้อมูลจำลอง"}`
                        : prometheusConnected
                          ? "ยังไม่มี metric Availability/WAN ใน Prometheus"
                          : "รอคำนวณจาก Polling"}
                    </div>
                    <Link href="/kpi/availability" className="mt-1 inline-block text-[11px] font-semibold text-teal-800 hover:underline">
                      ดูรายละเอียด target →
                    </Link>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">MTTR</div>
                    <div className="text-lg font-semibold">{data.mttrMinutes === null ? "—" : `${data.mttrMinutes} นาที`}</div>
                    <div className="text-[11px] text-gray-500">จะคำนวณเมื่อมี Incident ปิดครบ</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">NMS ตรวจพบก่อน</div>
                    <div className="text-lg font-semibold">{data.detectedByNmsPct === null ? "—" : `${data.detectedByNmsPct}%`}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">ข้อมูลพื้นฐาน</div>
                    <div className="text-lg font-semibold">{data.devices.total} อุปกรณ์</div>
                  </div>
                </div>
              </Card>
              <Card title="สถานะการเชื่อมต่อระบบ">
                <ul className="space-y-1 text-sm">
                  <li className="flex items-center justify-between border-b border-gray-100 py-1.5">
                    <span>Prometheus / Collector</span>
                    <span className={liveData?.healthy ? "text-green-700" : "text-gray-500"}>
                      {liveData ? (liveData.healthy ? `เชื่อมแล้ว (${liveData.provider})` : "ยังไม่พร้อม") : "—"}
                    </span>
                  </li>
                  {[
                    ["SIEM / Wazuh", data.integrations.siem],
                    ["ระบบพิสูจน์ตัวตน", data.integrations.auth],
                    ["Wireless Controller", data.integrations.wlc || Boolean(liveData?.ap)],
                  ].map(([label, ok]) => (
                    <li key={String(label)} className="flex items-center justify-between border-b border-gray-100 py-1.5 last:border-0">
                      <span>{label}</span>
                      <span className={ok ? "text-green-700" : "text-gray-500"}>{ok ? "เชื่อมแล้ว" : "ยังไม่เชื่อม"}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-gray-500">{liveData?.note ?? data.devices.note}</p>
              </Card>
            </div>
          </div>
        )}
        <Realtime />
      </main>
    </div>
  );
}
