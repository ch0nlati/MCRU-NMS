"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { EmailOutboxRow, SchedulerStatus } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const STATUS_CLASS: Record<string, string> = {
  queued: "border-yellow-200 bg-yellow-50 text-yellow-800",
  sent: "border-green-200 bg-green-50 text-green-800",
  failed: "border-red-200 bg-red-50 text-red-800",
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

export function EmailAdminPanel({
  rows,
  counts,
  scheduler,
}: {
  rows: EmailOutboxRow[];
  counts: { queued: number; sent: number; failed: number };
  scheduler: SchedulerStatus;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function processNow() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/v1/admin/email/process", {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf") },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError((body as { title?: string } | null)?.title ?? "ประมวลผลไม่สำเร็จ");
        return;
      }
      const d = (body as { data: { processed: number; sent: number; failed: number; logged: number } }).data;
      setMessage(`ประมวลผล ${d.processed} · ส่ง ${d.sent} · ล้มเหลว ${d.failed} · log ${d.logged}`);
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">Scheduler / Email</div>
            <div className="text-[11px] text-gray-500">
              started {scheduler.started ? "yes" : "no"} · email mode {scheduler.emailMode} · git remote {scheduler.gitRemote ?? "—"}
            </div>
          </div>
          <button disabled={busy || counts.queued === 0} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={processNow}>
            ประมวลผล outbox เดี๋ยวนี้
          </button>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-md border border-gray-200 p-2"><div className="text-lg font-bold">{counts.queued}</div><div className="text-gray-500">รอส่ง</div></div>
          <div className="rounded-md border border-gray-200 p-2"><div className="text-lg font-bold">{counts.sent}</div><div className="text-gray-500">ส่งแล้ว</div></div>
          <div className="rounded-md border border-gray-200 p-2"><div className="text-lg font-bold">{counts.failed}</div><div className="text-gray-500">ล้มเหลว</div></div>
        </div>
        <div className="mt-2 text-[11px] text-gray-500">
          email รอบล่าสุด {formatTime(scheduler.lastEmailAt)} · retention {formatTime(scheduler.lastRetentionAt)} · SIEM {formatTime(scheduler.lastSiemAt ?? null)} · Topology {formatTime(scheduler.lastTopologyAt ?? null)}
        </div>
        {message ? <div className="mt-2 text-xs text-green-800">{message}</div> : null}
        {error ? <div className="mt-2 text-xs text-red-800">{error}</div> : null}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
              <th className="px-3 py-2">ถึง</th>
              <th className="px-3 py-2">เรื่อง</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2">ครั้ง</th>
              <th className="px-3 py-2">เวลา</th>
              <th className="px-3 py-2">หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-gray-400">ยังไม่มีอีเมลใน outbox</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-3 py-2 text-xs">{r.toEmail}</td>
                  <td className="px-3 py-2 text-xs">{r.subject}</td>
                  <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-[10px] ${STATUS_CLASS[r.status] ?? ""}`}>{r.status}</span></td>
                  <td className="px-3 py-2 text-xs">{r.attempts}</td>
                  <td className="px-3 py-2 text-[11px] text-gray-600">{formatTime(r.sentAt ?? r.createdAt)}</td>
                  <td className="max-w-64 truncate px-3 py-2 text-[11px] text-gray-500" title={r.error ?? ""}>{r.error ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
