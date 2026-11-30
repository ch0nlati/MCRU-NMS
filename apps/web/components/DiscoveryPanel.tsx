"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DiscoveryScope } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const STATUS_TH: Record<string, string> = { pending: "รออนุมัติ", approved: "อนุมัติแล้ว", disabled: "ปิดใช้" };
const STATUS_CLASS: Record<string, string> = {
  pending: "border-yellow-200 bg-yellow-50 text-yellow-800",
  approved: "border-green-200 bg-green-50 text-green-800",
  disabled: "border-gray-200 bg-gray-50 text-gray-600",
};

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function DiscoveryPanel({ scopes, canWrite, currentUserId }: { scopes: DiscoveryScope[]; canWrite: boolean; currentUserId: string }) {
  const router = useRouter();
  const [cidr, setCidr] = useState("192.168.10.0/28");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function call(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
        return null;
      }
      return (await res.json()) as Record<string, unknown>;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createScope(e: React.FormEvent) {
    e.preventDefault();
    const res = await call("/api/v1/discovery/scopes", { cidr, purpose });
    if (!res) return;
    setOk("สร้างช่วง IP แล้ว — รอผู้อนุมัติ (ต้องไม่ใช่ผู้สร้าง)");
    setPurpose("");
    router.refresh();
  }

  async function approve(scope: DiscoveryScope) {
    const res = await call(`/api/v1/discovery/scopes/${scope.id}/approve`);
    if (!res) return;
    setOk(`อนุมัติ ${scope.cidr} แล้ว`);
    router.refresh();
  }

  async function scan(scope: DiscoveryScope) {
    const res = await call(`/api/v1/discovery/scopes/${scope.id}/scan`, { ports: [22, 80, 443] });
    if (!res) return;
    setOk(`สแกน ${scope.cidr} แล้ว — พบ ${String(res.hits ?? 0)} รายการ`);
    router.refresh();
  }

  async function importCandidate(id: string) {
    const res = await call(`/api/v1/discovery/candidates/${id}/import`);
    if (!res) return;
    setOk("นำเข้าอุปกรณ์แล้ว (สถานะค้นพบ — ต้องยืนยันในทะเบียน)");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <form onSubmit={createScope} className="card p-4">
          <h2 className="text-sm font-semibold">ขออนุมัติช่วง IP สำหรับค้นหาอุปกรณ์</h2>
          <p className="mt-1 text-[11px] text-gray-500">
            อนุญาตเฉพาะ Private / Loopback / TEST-NET (RFC 5737) และไม่เกิน 1,024 hosts — การสแกนต้องได้รับอนุมัติจากผู้ใช้คนอื่น (SoD)
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] text-gray-500" htmlFor="cidr">ช่วง IP (CIDR)</label>
              <input id="cidr" className="mono mt-1 w-48 rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={cidr} onChange={(e) => setCidr(e.target.value)} />
            </div>
            <div className="min-w-48 flex-1">
              <label className="block text-[11px] text-gray-500" htmlFor="purpose">วัตถุประสงค์</label>
              <input id="purpose" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="เช่น สำรวจอุปกรณ์อาคาร ICT" />
            </div>
            <button disabled={busy || !purpose.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
              ขออนุมัติ
            </button>
          </div>
        </form>
      ) : null}

      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      {scopes.length === 0 ? (
        <div className="card p-6 text-sm text-gray-500">ยังไม่มีช่วง IP ที่ขออนุมัติ</div>
      ) : (
        scopes.map((scope) => {
          const isOwn = scope.createdById === currentUserId;
          return (
            <div key={scope.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono text-sm font-semibold">{scope.cidr}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATUS_CLASS[scope.status]}`}>{STATUS_TH[scope.status]}</span>
                    {isOwn ? <span className="text-[10px] text-gray-500">คุณเป็นผู้ขอ</span> : null}
                  </div>
                  <div className="mt-1 text-xs text-gray-600">{scope.purpose}</div>
                  <div className="mt-1 text-[11px] text-gray-500">
                    อนุมัติเมื่อ {formatTime(scope.approvedAt)} · สแกนล่าสุด {formatTime(scope.lastScanAt)} · ผู้สมัคร {scope.candidates.length}
                  </div>
                </div>
                <div className="flex gap-2">
                  {scope.status === "pending" && canWrite ? (
                    <button disabled={busy || isOwn} title={isOwn ? "ผู้ขออนุมัติเองไม่ได้" : ""} className="rounded-md border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-800 disabled:opacity-40" onClick={() => approve(scope)}>
                      อนุมัติ
                    </button>
                  ) : null}
                  {scope.status === "approved" && canWrite ? (
                    <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={() => scan(scope)}>
                      สแกน 22/80/443
                    </button>
                  ) : null}
                </div>
              </div>

              {scope.candidates.length > 0 ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                        <th className="px-2 py-1.5">IP</th>
                        <th className="px-2 py-1.5">พอร์ตที่เปิด</th>
                        <th className="px-2 py-1.5">เห็นล่าสุด</th>
                        <th className="px-2 py-1.5">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scope.candidates.map((c) => (
                        <tr key={c.id} className="border-b border-gray-100 last:border-0">
                          <td className="mono px-2 py-1.5 text-xs">{c.ip}</td>
                          <td className="px-2 py-1.5 text-xs">{c.openPorts.join(", ")}</td>
                          <td className="px-2 py-1.5 text-xs text-gray-600">{formatTime(c.lastSeen)}</td>
                          <td className="px-2 py-1.5">
                            {c.importedDeviceId ? (
                              <span className="text-xs text-green-700">นำเข้าแล้ว</span>
                            ) : canWrite ? (
                              <button disabled={busy} className="rounded-md border border-gray-300 px-2 py-1 text-xs disabled:opacity-50" onClick={() => importCandidate(c.id)}>
                                นำเข้าเป็นอุปกรณ์
                              </button>
                            ) : (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-2 text-[11px] text-gray-500">ยังไม่มีผลการสแกน</div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
