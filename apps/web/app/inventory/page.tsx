import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { InventoryPanel } from "@/components/InventoryPanel";

export const dynamic = "force-dynamic";

type Lookup = { id: string; code: string; nameTh: string };
type Location = { id: string; name: string };
type ListResponse = {
  data: Array<{
    id: string;
    deviceName: string;
    deviceType: string;
    deviceTypeName: string;
    ipAddress: string;
    status: string;
    statusName: string;
    source: string;
    sourceName: string;
    location: string | null;
    latitude: number | null;
    longitude: number | null;
    description: string | null;
    model: string | null;
    serialNumber: string | null;
    firmwareVersion: string | null;
    vlanId: number | null;
    portInfo: string | null;
    version: number;
    updatedAt: string;
    isDemo: boolean;
  }>;
  meta: { total: number; page: number; pageSize: number; totalPages: number };
};
type Stats = {
  total: number;
  switches: number;
  firewalls: number;
  accessPoints: number;
  servers: number;
  verified: number;
  pending: number;
  simulated: number;
};

const NAV = [
  ["/", "ภาพรวม"],
  ["/devices", "ทะเบียนอุปกรณ์เดิม"],
  ["/inventory", "Equipment Inventory"],
  ["/discovery", "ค้นหาอุปกรณ์"],
  ["/ipam", "IPAM / VLAN"],
  ["/topology", "Topology"],
] as const;

export default async function InventoryPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const [list, stats, types, statuses, sources, locations] = await Promise.all([
    apiFetch<ListResponse>("/api/equipment?page=1&pageSize=20&sortBy=updatedAt&sortDir=desc"),
    apiFetch<{ data: Stats }>("/api/equipment/statistics"),
    apiFetch<{ data: Lookup[] }>("/api/equipment/types"),
    apiFetch<{ data: Lookup[] }>("/api/equipment/statuses"),
    apiFetch<{ data: Lookup[] }>("/api/equipment/sources"),
    apiFetch<{ data: Location[] }>("/api/equipment/locations"),
  ]);

  if (!list.data) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <div className="card p-6 text-sm text-red-800">โหลดโมดูล Equipment Inventory ไม่ได้ (สถานะ {list.status})</div>
      </div>
    );
  }

  const permissions = me.data?.user.permissions ?? [];
  const roles = me.data?.user.roles.map((r) => r.code) ?? [];
  const canWrite = permissions.includes("inventory.write");
  const canDelete = roles.includes("super_admin");

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">
        สภาพแวดล้อม: {process.env.NODE_ENV === "production" ? "Production" : "พัฒนา"} — ข้อมูลจำลองต้องมีป้าย Demo
      </div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">Equipment Inventory</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1500px] gap-5 px-4 py-5">
        <aside className="hidden w-56 shrink-0 lg:block">
          <nav className="card sticky top-4 p-2">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={`block rounded-md px-3 py-2 text-xs ${href === "/inventory" ? "bg-teal-50 font-semibold text-teal-800" : "text-gray-700 hover:bg-gray-50"}`}>
                {label}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">ทะเบียนอุปกรณ์เครือข่าย</h1>
              <p className="text-xs text-gray-500">
                อ้างอิงคู่มือ 4.2.2 ข้อ 1 และ 4.2.3 · Equipment Inventory แยกจาก devices เดิม · ทั้งหมด {stats.data?.data.total ?? list.data.meta.total} รายการ
              </p>
            </div>
            <Link href="/inventory/map" className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100">
              แผนที่ GPS →
            </Link>
          </div>
          <InventoryPanel
            initial={list.data}
            initialStats={stats.data?.data ?? { total: 0, switches: 0, firewalls: 0, accessPoints: 0, servers: 0, verified: 0, pending: 0, simulated: 0 }}
            types={types.data?.data ?? []}
            statuses={statuses.data?.data ?? []}
            sources={sources.data?.data ?? []}
            locations={locations.data?.data ?? []}
            canWrite={canWrite}
            canDelete={canDelete}
          />
        </main>
      </div>
    </div>
  );
}
