"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function RuleCreateForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [metric, setMetric] = useState("interface_utilization");
  const [operator, setOperator] = useState(">");
  const [threshold, setThreshold] = useState("80");
  const [durationSec, setDurationSec] = useState("900");
  const [severity, setSeverity] = useState("high");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/v1/rules", {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf"), "content-type": "application/json" },
        body: JSON.stringify({
          name,
          metric,
          operator,
          threshold: Number(threshold),
          durationSec: Number(durationSec),
          severity,
        }),
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? "สร้างเกณฑ์ไม่สำเร็จ");
        return;
      }
      setName("");
      setOk("สร้างเกณฑ์ (รออนุมัติ) แล้ว");
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mt-3 p-4">
      <h2 className="text-sm font-semibold">สร้างเกณฑ์ใหม่ (ผู้เสนอ ≠ ผู้อนุมัติ)</h2>
      <div className="mt-2 grid gap-2 sm:grid-cols-6">
        <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:col-span-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อเกณฑ์" />
        <input className="mono rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={metric} onChange={(e) => setMetric(e.target.value)} placeholder="metric" />
        <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={operator} onChange={(e) => setOperator(e.target.value)}>
          <option value=">">มากกว่า</option>
          <option value=">=">มากกว่าหรือเท่ากับ</option>
          <option value="<">น้อยกว่า</option>
          <option value="<=">น้อยกว่าหรือเท่ากับ</option>
        </select>
        <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="ค่าเกณฑ์" />
        <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
          <option value="critical">วิกฤต</option>
          <option value="high">สูง</option>
          <option value="medium">ปานกลาง</option>
          <option value="low">ต่ำ</option>
        </select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-xs text-gray-600">ต่อเนื่อง (วินาที)</label>
        <input className="w-24 rounded-md border border-gray-300 px-2 py-1 text-xs" type="number" value={durationSec} onChange={(e) => setDurationSec(e.target.value)} />
        <button disabled={busy || !name.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">สร้างเกณฑ์</button>
        {ok ? <span className="text-xs text-green-800">{ok}</span> : null}
        {error ? <span className="text-xs text-red-800">{error}</span> : null}
      </div>
    </form>
  );
}
