"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function RuleApprove({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/v1/rules/${id}/approve`, {
      method: "POST",
      headers: { "x-csrf-token": getCookie("nms_csrf") },
    });
    setBusy(false);
    if (!res.ok) {
      const p = (await res.json().catch(() => null)) as { title?: string } | null;
      setError(p?.title ?? "อนุมัติไม่สำเร็จ");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button onClick={approve} disabled={busy} className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50">
        {busy ? "กำลังอนุมัติ…" : "อนุมัติ"}
      </button>
      {error ? <span className="text-[11px] text-red-700">{error}</span> : null}
    </div>
  );
}
