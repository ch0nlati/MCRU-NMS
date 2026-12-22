import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { EquipmentMap, type GpsPoint } from "@/components/EquipmentMap";

export const dynamic = "force-dynamic";

type GpsResponse = { data: GpsPoint[]; meta: { count: number } };

export default async function EquipmentMapPage() {
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const res = await apiFetch<GpsResponse>("/api/equipment/gps");
  const points = res.data?.data ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/inventory" className="text-sm hover:underline">Equipment Inventory</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">แผนที่ GPS</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] px-4 py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">แผนที่อุปกรณ์จากพิกัด GPS</h1>
            <p className="text-xs text-gray-500">
              ใช้พิกัด latitude/longitude ที่ระบุใน Equipment Inventory · แสดง {points.length} อุปกรณ์ · ฐานแผนที่ OpenStreetMap
            </p>
          </div>
          <Link href="/inventory" className="rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">← กลับ Equipment Inventory</Link>
        </div>

        {res.status !== 200 ? (
          <div className="card mt-4 p-6 text-sm text-red-800">โหลดพิกัด GPS ไม่ได้ (สถานะ {res.status})</div>
        ) : points.length === 0 ? (
          <div className="card mt-4 p-8 text-center text-sm text-gray-600">
            ยังไม่มีอุปกรณ์ที่มีพิกัด GPS — กลับไปที่ Equipment Inventory แล้วคลิก “ระบุตำแหน่ง GPS”
          </div>
        ) : (
          <div className="mt-4">
            <EquipmentMap points={points} />
          </div>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          คลิก marker หรือรายการด้านซ้ายเพื่อดูอุปกรณ์ · ปุ่ม “เปิดใน Google Maps” จะเปิดพิกัดนั้นใน Google Maps · แผนที่นี้ไม่ต้องใช้ Google Maps API key
        </p>
      </main>
    </div>
  );
}
