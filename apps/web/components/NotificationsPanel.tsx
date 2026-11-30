"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Notification } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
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

export function NotificationsPanel({ items, unreadCount }: { items: Notification[]; unreadCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(path: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, { method: "POST", headers: { "x-csrf-token": getCookie("nms_csrf") } });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? "ดำเนินการไม่สำเร็จ");
        return;
      }
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-600">ยังไม่อ่าน {unreadCount} รายการ</div>
        <button disabled={busy || unreadCount === 0} className="rounded-md border border-gray-300 px-3 py-1.5 text-xs disabled:opacity-50" onClick={() => call("/api/v1/notifications/read-all")}>
          ทำเครื่องหมายอ่านทั้งหมด
        </button>
      </div>
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}
      {items.length === 0 ? (
        <div className="card p-6 text-sm text-gray-500">ไม่มีการแจ้งเตือน</div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div key={n.id} className={`card p-3 ${n.readAt ? "" : "border-l-4 border-l-teal-600"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{n.title}</div>
                  {n.body ? <div className="text-xs text-gray-600">{n.body}</div> : null}
                  <div className="mt-1 text-[11px] text-gray-500">{formatTime(n.createdAt)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {n.link ? <Link className="text-xs text-teal-800 hover:underline" href={n.link}>เปิด</Link> : null}
                  {!n.readAt ? (
                    <button disabled={busy} className="text-[11px] text-gray-600 disabled:opacity-50" onClick={() => call(`/api/v1/notifications/${n.id}/read`)}>
                      อ่านแล้ว
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
