"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Device } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

type DeviceDetail = Device & {
  version?: number;
  firmwareVersion?: string | null;
  parentId?: string | null;
};

export function DeviceEditButton({ device }: { device: Device }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DeviceDetail | null>(null);
  const [name, setName] = useState(device.name);
  const [location, setLocation] = useState(device.locationText ?? "");
  const [firmware, setFirmware] = useState("");

  async function startEdit() {
    setOpen(true);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/devices/${device.id}`);
      const body = (await res.json().catch(() => null)) as { data?: DeviceDetail; title?: string } | null;
      if (!res.ok || !body?.data) {
        setError(body?.title ?? `โหลดข้อมูลไม่สำเร็จ (${res.status})`);
        return;
      }
      setDetail(body.data);
      setName(body.data.name);
      setLocation(body.data.locationText ?? "");
      setFirmware(body.data.firmwareVersion ?? "");
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/devices/${device.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": getCookie("nms_csrf") },
        body: JSON.stringify({
          version: detail.version,
          name,
          locationText: location,
          firmwareVersion: firmware,
        }),
      });
      const body = (await res.json().catch(() => null)) as { title?: string } | null;
      if (!res.ok) {
        setError(body?.title ?? `บันทึกไม่สำเร็จ (${res.status})`);
        return;
      }
      setOpen(false);
      setDetail(null);
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="rounded-md border border-teal-700 px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
        onClick={() => void startEdit()}
        disabled={busy}
      >
        แก้ไข
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="แก้ไขอุปกรณ์">
          <form onSubmit={save} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">แก้ไขอุปกรณ์</h2>
              <button type="button" className="text-xs text-gray-500" onClick={() => setOpen(false)} disabled={busy}>
                ปิด
              </button>
            </div>
            <p className="mt-1 text-[11px] text-gray-500">
              แก้ได้เฉพาะชื่อ ตำแหน่ง และเฟิร์มแวร์ — IP/ประเภทแก้ผ่านทะเบียนหรือ Discovery
            </p>

            {busy && !detail ? <div className="mt-4 text-sm text-gray-600">กำลังโหลด…</div> : null}
            {error ? <div className="mt-3 rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</div> : null}

            {detail ? (
              <div className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-gray-700">
                  ชื่ออุปกรณ์
                  <input
                    className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={200}
                  />
                </label>
                <label className="block text-xs font-medium text-gray-700">
                  ตำแหน่ง
                  <input
                    className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-medium text-gray-700">
                  เฟิร์มแวร์
                  <input
                    className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                    value={firmware}
                    onChange={(e) => setFirmware(e.target.value)}
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" onClick={() => setOpen(false)} disabled={busy}>
                    ยกเลิก
                  </button>
                  <button type="submit" className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" disabled={busy || !name.trim()}>
                    บันทึก
                  </button>
                </div>
              </div>
            ) : null}
          </form>
        </div>
      ) : null}
    </>
  );
}
