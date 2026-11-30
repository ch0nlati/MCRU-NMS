"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Change, Device } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function toLocalInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
  in_progress: "กำลังดำเนินการ",
  completed: "เสร็จสิ้น",
  rolled_back: "Rollback",
};

const STATUS_CLASS: Record<string, string> = {
  draft: "border-gray-200 bg-gray-50 text-gray-700",
  pending_approval: "border-yellow-200 bg-yellow-50 text-yellow-800",
  approved: "border-green-200 bg-green-50 text-green-800",
  rejected: "border-red-200 bg-red-50 text-red-800",
  in_progress: "border-blue-200 bg-blue-50 text-blue-800",
  completed: "border-teal-200 bg-teal-50 text-teal-800",
  rolled_back: "border-orange-200 bg-orange-50 text-orange-800",
};

export function ChangesPanel({ changes, devices, canWrite }: { changes: Change[]; devices: Device[]; canWrite: boolean }) {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [impact, setImpact] = useState("");
  const [risk, setRisk] = useState("medium");
  const [windowStart, setWindowStart] = useState(toLocalInput(new Date(Date.now() + 86_400_000)));
  const [windowEnd, setWindowEnd] = useState(toLocalInput(new Date(Date.now() + 90_000_000)));
  const [rollbackPlan, setRollbackPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/v1/changes", {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf"), "content-type": "application/json" },
        body: JSON.stringify({
          deviceId,
          title,
          reason,
          impact,
          risk,
          rollbackPlan,
          windowStart: new Date(windowStart).toISOString(),
          windowEnd: new Date(windowEnd).toISOString(),
        }),
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? `สร้างไม่สำเร็จ (${res.status})`);
        return;
      }
      setTitle("");
      setReason("");
      setImpact("");
      setRollbackPlan("");
      setOk("สร้าง Change (ร่าง) แล้ว — เปิดรายละเอียดเพื่อส่งอนุมัติ");
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <form onSubmit={create} className="card p-4">
          <h2 className="text-sm font-semibold">ขอเปลี่ยนแปลง (Change Request)</h2>
          <p className="mt-1 text-[11px] text-gray-500">ต้องมีเหตุผล ผลกระทบ แผนย้อนกลับ และช่วงเวลา — ผู้อนุมัติต้องไม่ใช่ผู้ขอ (SoD)</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-device">อุปกรณ์</label>
              <select id="chg-device" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-risk">ความเสี่ยง</label>
              <select id="chg-risk" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={risk} onChange={(e) => setRisk(e.target.value)}>
                <option value="low">ต่ำ</option>
                <option value="medium">ปานกลาง</option>
                <option value="high">สูง</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-gray-500" htmlFor="chg-title">ชื่อรายการ</label>
              <input id="chg-title" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น เพิ่ม VLAN 40 สำหรับอาคารใหม่" />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-reason">เหตุผล</label>
              <input id="chg-reason" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-impact">ผลกระทบ</label>
              <input id="chg-impact" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={impact} onChange={(e) => setImpact(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-start">เริ่ม</label>
              <input id="chg-start" type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="chg-end">สิ้นสุด</label>
              <input id="chg-end" type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-gray-500" htmlFor="chg-rollback">แผนย้อนกลับ</label>
              <input id="chg-rollback" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={rollbackPlan} onChange={(e) => setRollbackPlan(e.target.value)} placeholder="เช่น restore จาก config backup" />
            </div>
          </div>
          <button disabled={busy || !title.trim() || !rollbackPlan.trim()} className="mt-3 rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            สร้างร่าง
          </button>
        </form>
      ) : null}

      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      {changes.length === 0 ? (
        <div className="card p-6 text-sm text-gray-500">ยังไม่มีรายการ Change</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                <th className="px-3 py-2">เลขที่</th>
                <th className="px-3 py-2">เรื่อง</th>
                <th className="px-3 py-2">อุปกรณ์</th>
                <th className="px-3 py-2">ความเสี่ยง</th>
                <th className="px-3 py-2">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-3 py-2"><Link className="mono text-teal-800 hover:underline" href={`/changes/${c.id}`}>{c.no}</Link></td>
                  <td className="px-3 py-2 text-xs">{c.title}</td>
                  <td className="mono px-3 py-2 text-xs">{c.device.name}</td>
                  <td className="px-3 py-2 text-xs">{c.risk === "high" ? "สูง" : c.risk === "low" ? "ต่ำ" : "ปานกลาง"}</td>
                  <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATUS_CLASS[c.status] ?? ""}`}>{STATUS_TH[c.status] ?? c.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
