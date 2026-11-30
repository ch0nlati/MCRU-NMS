"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function PeriodSubmit({
  kind,
  period,
  status,
  hash,
  submittedAt,
}: {
  kind: "weekly" | "annual";
  period: string;
  status?: string;
  hash?: string | null;
  submittedAt?: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitted = status === "submitted";

  async function submit() {
    if (!confirm("ยืนยันส่งรายงาน? หลังส่งจะแก้ไขไม่ได้")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/reports/${kind}/${period}/submit`, {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf") },
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? "ส่งรายงานไม่สำเร็จ");
        return;
      }
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-[11px] text-green-800">
        ส่งรายงานแล้ว {submittedAt ? new Date(submittedAt).toLocaleString("th-TH") : ""} · hash {hash?.slice(0, 16) ?? "—"}…
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={submit}>
        ส่งรายงาน (ล็อก)
      </button>
      {error ? <span className="text-xs text-red-800">{error}</span> : null}
    </div>
  );
}
