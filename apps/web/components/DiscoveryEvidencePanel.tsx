"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DiscoveryEvidence, ProposedLink } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export function DiscoveryEvidencePanel({
  evidence,
  proposed,
  canWrite,
}: {
  evidence: DiscoveryEvidence[];
  proposed: ProposedLink[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function call(path: string, method: string) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, { method, headers: { "x-csrf-token": getCookie("nms_csrf") } });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? "ดำเนินการไม่สำเร็จ");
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

  async function verify(id: string) {
    if (!(await call(`/api/v1/discovery/proposed/${id}/verify`, "POST"))) return;
    setOk("ยืนยันลิงก์แล้ว — topology ใช้งานได้");
    router.refresh();
  }

  async function reject(id: string) {
    if (!(await call(`/api/v1/discovery/proposed/${id}/reject`, "POST"))) return;
    setOk("ปฏิเสธข้อเสนอแล้ว");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <div className="card p-4">
        <h2 className="text-sm font-semibold">Proposed Links จาก LLDP/CDP ({proposed.length})</h2>
        <p className="mt-1 text-[11px] text-gray-500">ต้องยืนยันก่อนใช้งาน — ข้อมูลจาก collector (ไม่ใช่การเดา)</p>
        {proposed.length === 0 ? (
          <div className="py-4 text-center text-xs text-gray-400">ยังไม่มีข้อเสนอ</div>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">อุปกรณ์ต้นทาง</th><th className="py-1.5">อุปกรณ์ปลายทาง</th><th className="py-1.5">Interfaces</th><th className="py-1.5">Confidence</th><th className="py-1.5"></th></tr></thead>
              <tbody>
                {proposed.map((p) => (
                  <tr key={p.id} className="border-b border-gray-100 last:border-0">
                    <td className="mono py-1.5 text-xs">{p.sourceDevice.name}{p.sourceInterface ? ` · ${p.sourceInterface.ifName}` : ""}</td>
                    <td className="mono py-1.5 text-xs">{p.targetDevice.name}{p.targetInterface ? ` · ${p.targetInterface.ifName}` : ""}</td>
                    <td className="py-1.5 text-xs">{p.media}/{p.kind}</td>
                    <td className="py-1.5 text-xs">{p.confidence ?? "—"}</td>
                    <td className="py-1.5 text-right">
                      {canWrite ? (
                        <div className="flex justify-end gap-1">
                          <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => verify(p.id)}>ยืนยัน</button>
                          <button disabled={busy} className="rounded-md border border-red-300 px-2 py-1 text-[11px] text-red-700 disabled:opacity-50" onClick={() => reject(p.id)}>ปฏิเสธ</button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card p-4">
        <h2 className="text-sm font-semibold">Discovery Evidence ล่าสุด ({evidence.length})</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">Source</th><th className="py-1.5">อุปกรณ์/IP</th><th className="py-1.5">Confidence</th><th className="py-1.5">เวลา</th></tr></thead>
            <tbody>
              {evidence.length === 0 ? <tr><td colSpan={4} className="py-4 text-center text-xs text-gray-400">ยังไม่มี evidence — collector ยังไม่ส่งข้อมูล</td></tr> : evidence.map((e) => (
                <tr key={e.id} className="border-b border-gray-100 last:border-0">
                  <td className="mono py-1.5 text-xs">{e.source}</td>
                  <td className="mono py-1.5 text-xs">{e.device?.name ?? e.ip ?? "—"}</td>
                  <td className="py-1.5 text-xs">{e.confidence ?? "—"}</td>
                  <td className="py-1.5 text-[11px]">{formatTime(e.collectedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
