import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type DeviceList, type DiscoveryEvidence, type DiscoveryScope, type Me, type ProposedLink } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { DiscoveryPanel } from "@/components/DiscoveryPanel";
import { DiscoveryEvidencePanel } from "@/components/DiscoveryEvidencePanel";
import { SnmpCredentialPanel } from "@/components/SnmpCredentialPanel";

export const dynamic = "force-dynamic";

export default async function DiscoveryPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const scopes = await apiFetch<{ data: DiscoveryScope[] }>("/api/v1/discovery/scopes");
  const [evidence, proposed] = await Promise.all([
    apiFetch<{ data: DiscoveryEvidence[] }>("/api/v1/discovery/evidence?limit=50"),
    apiFetch<{ data: ProposedLink[] }>("/api/v1/discovery/proposed"),
  ]);
  const devices = await apiFetch<DeviceList>("/api/v1/devices?pageSize=200");
  const permissions = me.data?.user.permissions ?? [];
  const canWrite = permissions.includes("inventory.write");

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ค้นหาอุปกรณ์</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">ค้นหาอุปกรณ์ (Discovery)</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.2.2 ข้อ 1 · หลักการ: สแกนเฉพาะช่วง IP ที่ได้อนุมัติและบันทึกผู้อนุมัติ</p>

        <div className="mt-3 rounded-md border border-yellow-200 bg-yellow-50 px-3 py-2 text-xs text-yellow-900">
          ระบบนี้ <b>ไม่สแกนอัตโนมัติ</b> และไม่อ่านค่าอุปกรณ์ — เป็นเพียง TCP probe หาพอร์ตที่เปิด (22/80/443) เพื่อเสนอรายการให้ผู้ดูแลยืนยัน
          ห้ามใช้กับ Production ก่อนกำหนดช่วง IP และได้รับอนุญาต
        </div>

        <div className="mt-4">
          {!scopes.data ? (
            <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {scopes.status})</div>
          ) : (
            <DiscoveryPanel scopes={scopes.data.data} canWrite={canWrite} currentUserId={me.data?.user.id ?? ""} />
          )}
        </div>

        <div className="mt-4">
          <SnmpCredentialPanel devices={devices.data?.data ?? []} canWrite={canWrite} />
        </div>

        <div className="mt-4">
          {evidence.data && proposed.data ? (
            <DiscoveryEvidencePanel evidence={evidence.data.data} proposed={proposed.data.data} canWrite={permissions.includes("topology.write")} />
          ) : (
            <div className="card p-4 text-xs text-gray-500">ยังโหลด evidence/proposed ไม่ได้</div>
          )}
        </div>

        <p className="mt-3 text-[11px] text-gray-500">
          SNMP collect ใช้ credential ที่ตั้งค่าในหน้านี้ (เข้ารหัส) · LLDP/CDP รับผ่าน evidence API/SNMP walk · อุปกรณ์ที่นำเข้าจะอยู่ในสถานะ "ค้นพบ" และต้องยืนยันในทะเบียน (INV-08)
        </p>
      </main>
    </div>
  );
}
