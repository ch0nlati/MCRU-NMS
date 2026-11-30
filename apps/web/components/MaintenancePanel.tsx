"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Device, MaintenanceWindow } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function toLocalInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function MaintenancePanel({
  windows,
  devices,
  canManage,
  now,
}: {
  windows: MaintenanceWindow[];
  devices: Device[];
  canManage: boolean;
  now: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [scopeType, setScopeType] = useState("global");
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(new Date()));
  const [endsAt, setEndsAt] = useState(toLocalInput(new Date(Date.now() + 2 * 3600_000)));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function call(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, {
        method,
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
        return false;
      }
      return true;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const created = await call("/api/v1/maintenance-windows", "POST", {
      title,
      scopeType,
      deviceId: scopeType === "device" ? deviceId : undefined,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      reason: reason || undefined,
    });
    if (!created) return;
    setTitle("");
    setReason("");
    setOk("สร้าง Maintenance Window แล้ว — แจ้งเตือนในช่วงนี้จะถูกระงับ");
    router.refresh();
  }

  async function remove(id: string) {
    if (!confirm("ลบ Maintenance Window นี้?")) return;
    if (!(await call(`/api/v1/maintenance-windows/${id}`, "DELETE"))) return;
    setOk("ลบแล้ว");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canManage ? (
        <form onSubmit={create} className="card p-4">
          <h2 className="text-sm font-semibold">สร้างช่วง Maintenance</h2>
          <p className="mt-1 text-[11px] text-gray-500">แจ้งเตือนที่เข้าเงื่อนไขจะถูกระงับและบันทึกเหตุผล — ต้องมีเหตุผลและช่วงเวลาชัดเจน</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-gray-500" htmlFor="mw-title">ชื่อช่วง</label>
              <input id="mw-title" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น ปรับ firmware Core Switch" />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="mw-scope">ขอบเขต</label>
              <select id="mw-scope" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={scopeType} onChange={(e) => setScopeType(e.target.value)}>
                <option value="global">ทั้งระบบ</option>
                <option value="device">อุปกรณ์เดียว</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="mw-device">อุปกรณ์</label>
              <select id="mw-device" disabled={scopeType !== "device"} className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm disabled:bg-gray-100" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="mw-start">เริ่ม</label>
              <input id="mw-start" type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="mw-end">สิ้นสุด</label>
              <input id="mw-end" type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-gray-500" htmlFor="mw-reason">เหตุผล</label>
              <input id="mw-reason" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น เปลี่ยนอุปกรณ์ตามแผน" />
            </div>
          </div>
          <button disabled={busy || !title.trim()} className="mt-3 rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            สร้างช่วง Maintenance
          </button>
        </form>
      ) : (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">บัญชีนี้ดูได้อย่างเดียว — การสร้าง/ลบต้องมีสิทธิ์จัดการระบบ</div>
      )}

      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      {windows.length === 0 ? (
        <div className="card p-6 text-sm text-gray-500">ยังไม่มี Maintenance Window</div>
      ) : (
        <div className="space-y-2">
          {windows.map((w) => {
            const active = new Date(w.startsAt) <= new Date(now) && new Date(w.endsAt) >= new Date(now);
            return (
              <div key={w.id} className="card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{w.title}</span>
                      {active ? <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] text-orange-800">กำลังใช้งาน</span> : null}
                    </div>
                    <div className="mt-1 text-[11px] text-gray-600">
                      {w.scopeType === "global" ? "ทั้งระบบ" : w.device?.name ?? "อุปกรณ์"} · {formatTime(w.startsAt)} → {formatTime(w.endsAt)}
                    </div>
                    {w.reason ? <div className="text-[11px] text-gray-500">เหตุผล: {w.reason}</div> : null}
                  </div>
                  {canManage ? (
                    <button disabled={busy} className="rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-700 disabled:opacity-50" onClick={() => remove(w.id)}>
                      ลบ
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
