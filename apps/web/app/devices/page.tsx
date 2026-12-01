import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DeviceList, type Me } from "@/lib/api";
import { Origin } from "@/components/badges";
import { LogoutButton } from "@/components/LogoutButton";
import { DeviceEditButton } from "@/components/DeviceEditButton";

export const dynamic = "force-dynamic";

const TYPE_TH: Record<string, string> = {
  router: "เราเตอร์",
  firewall: "ไฟร์วอลล์",
  core_switch: "สวิตช์หลัก",
  distribution_switch: "สวิตช์กระจาย",
  access_switch: "สวิตช์ปลายทาง",
  wireless_controller: "ตัวควบคุมไร้สาย",
  access_point: "AP",
  server: "เครื่องแม่ข่าย",
  appliance: "อุปกรณ์เครือข่าย",
};

const STATUS_TH: Record<string, string> = {
  discovered: "ค้นพบ",
  manual: "ป้อนเอง",
  verified: "ยืนยันแล้ว",
  retired: "ปลดระวาง",
};

export default async function DevicesPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const list = await apiFetch<DeviceList>("/api/v1/devices?pageSize=100");
  const canWrite = Boolean(me.data?.user.permissions?.includes("inventory.write"));

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ทะเบียนอุปกรณ์</span>
          <Link href="/inventory" className="rounded-md border border-teal-700 px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50">
            Equipment Inventory
          </Link>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <div className="mb-4">
          <h1 className="text-2xl font-bold">ทะเบียนอุปกรณ์</h1>
          <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.2 ข้อ 1, 4.2.3 · ทั้งหมด {list.data?.meta.total ?? 0} รายการ</p>
        </div>

        {!list.data ? (
          <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {list.status})</div>
        ) : (
          <>
            {/* จอใหญ่: ตาราง (เลื่อนแนวนอนได้ในการ์ด) */}
            <div className="card hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-3 py-2">ชื่ออุปกรณ์</th>
                    <th className="px-3 py-2">ประเภท</th>
                    <th className="px-3 py-2">IP</th>
                    <th className="px-3 py-2">สถานะ</th>
                    <th className="px-3 py-2">แหล่งข้อมูล</th>
                    <th className="px-3 py-2">ตำแหน่ง</th>
                    <th className="px-3 py-2">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.data.map((d) => (
                    <tr key={d.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 font-medium">
                        <span className="mono">{d.name}</span>
                        <Origin value={d.origin} />
                      </td>
                      <td className="px-3 py-2">{TYPE_TH[d.type] ?? d.type}</td>
                      <td className="mono px-3 py-2">{d.mgmtIp}</td>
                      <td className="px-3 py-2">{STATUS_TH[d.status] ?? d.status}</td>
                      <td className="px-3 py-2 text-xs text-gray-600">{d.origin === "real" ? "จริง" : d.origin === "simulated" ? "จำลอง" : "ทดสอบ"}</td>
                      <td className="px-3 py-2 text-xs text-gray-600">{d.locationText ?? "—"}</td>
                      <td className="px-3 py-2">{canWrite ? <DeviceEditButton device={d} /> : <span className="text-xs text-gray-400">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* จอเล็ก: การ์ดรายรายการ (ไม่ต้องเลื่อนแนวนอน) */}
            <div className="space-y-2 md:hidden">
              {list.data.data.map((d) => (
                <div key={d.id} className="card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono text-sm font-semibold">{d.name}</span>
                    <Origin value={d.origin} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-gray-500">ประเภท</dt>
                    <dd>{TYPE_TH[d.type] ?? d.type}</dd>
                    <dt className="text-gray-500">IP</dt>
                    <dd className="mono break-all">{d.mgmtIp}</dd>
                    <dt className="text-gray-500">สถานะ</dt>
                    <dd>{STATUS_TH[d.status] ?? d.status}</dd>
                    <dt className="text-gray-500">ตำแหน่ง</dt>
                    <dd className="break-words">{d.locationText ?? "—"}</dd>
                  </dl>
                  {canWrite ? (
                    <div className="mt-2 flex justify-end">
                      <DeviceEditButton device={d} />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          แก้ไขได้เฉพาะชื่อ ตำแหน่ง และเฟิร์มแวร์ — IP/ประเภทแก้ผ่านทะเบียนหรือ Discovery
        </p>
      </main>
    </div>
  );
}
