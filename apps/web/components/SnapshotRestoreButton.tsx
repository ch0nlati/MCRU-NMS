"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function SnapshotRestoreButton({ snapshotId }: { snapshotId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore(mode: "merge" | "replace") {
    const message = mode === "replace"
      ? "Full restore: ลบ node/link ที่ไม่อยู่ใน snapshot และสร้างของเดิมกลับ? การกระทำนี้ย้อนกลับยาก"
      : "Restore: คืน layout และสร้าง node/link ที่ขาด (ไม่ลบของปัจจุบัน)?";
    if (!confirm(message)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/topology/snapshots/${snapshotId}/restore`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": getCookie("nms_csrf") },
        body: JSON.stringify({ mode }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(body?.title ?? "restore ไม่สำเร็จ");
        return;
      }
      router.push("/topology");
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button disabled={busy} onClick={() => restore("merge")} className="rounded border border-orange-300 px-1.5 py-0.5 text-[10px] text-orange-800 disabled:opacity-50">
        Restore
      </button>
      <button disabled={busy} onClick={() => restore("replace")} className="rounded border border-red-300 px-1.5 py-0.5 text-[10px] text-red-700 disabled:opacity-50">
        Full
      </button>
      {error ? <span className="text-[10px] text-red-700">{error}</span> : null}
    </span>
  );
}
