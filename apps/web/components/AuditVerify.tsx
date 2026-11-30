"use client";

import { useState } from "react";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function AuditVerify() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const res = await fetch("/api/v1/admin/audit/verify", { method: "POST", headers: { "x-csrf-token": getCookie("nms_csrf") } });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError((body as { title?: string } | null)?.title ?? "ตรวจสอบไม่สำเร็จ");
        return;
      }
      const d = body as { valid?: boolean; checked?: number; brokenAt?: string | null };
      setResult(d.valid ? `Chain ถูกต้อง (ตรวจ ${d.checked ?? "—"} รายการ)` : `Chain แตกที่ ${d.brokenAt ?? "—"}`);
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={verify}>
        ตรวจสอบ Audit Chain
      </button>
      {result ? <span className="text-xs text-green-800">{result}</span> : null}
      {error ? <span className="text-xs text-red-800">{error}</span> : null}
    </div>
  );
}
