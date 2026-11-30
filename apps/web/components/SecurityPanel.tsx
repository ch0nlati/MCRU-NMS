"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SecurityEvent } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const STAGE_TH = ["—", "เฝ้าระวัง", "คัดกรอง", "ควบคุม", "กำจัด/กู้คืน", "รายงาน", "ทบทวนบทเรียน", "ปิด"];
const SEVERITY_TH: Record<string, string> = { critical: "วิกฤต", high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export function SecurityPanel({ events }: { events: SecurityEvent[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [legal, setLegal] = useState(false);
  const [pdpa, setPdpa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function call(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, {
        method,
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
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

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!(await call("/api/v1/security/events", "POST", { title, severity, flagsLegal: legal, flagsPdpa: pdpa }))) return;
    setTitle("");
    setOk("บันทึกเหตุการณ์แล้ว");
    router.refresh();
  }

  async function advance(id: string) {
    if (!(await call(`/api/v1/security/events/${id}/advance`, "POST"))) return;
    setOk("เลื่อนขั้นแล้ว");
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <form onSubmit={create} className="card p-4">
        <h2 className="text-sm font-semibold">บันทึกเหตุการณ์ความปลอดภัย</h2>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <input className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="สรุปเหตุการณ์" />
          <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="critical">วิกฤต</option>
            <option value="high">สูง</option>
            <option value="medium">ปานกลาง</option>
            <option value="low">ต่ำ</option>
          </select>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={legal} onChange={(e) => setLegal(e.target.checked)} /> เข้าข่ายกฎหมาย</label>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={pdpa} onChange={(e) => setPdpa(e.target.checked)} /> ข้อมูลส่วนบุคคล</label>
          <button disabled={busy || !title.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">บันทึก</button>
        </div>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
              <th className="px-3 py-2">เหตุการณ์</th>
              <th className="px-3 py-2">ระดับ</th>
              <th className="px-3 py-2">ขั้น</th>
              <th className="px-3 py-2">ธง</th>
              <th className="px-3 py-2">กำหนด</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-gray-400">ยังไม่มีเหตุการณ์</td></tr>
            ) : (
              events.map((e) => (
                <tr key={e.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-3 py-2 text-xs">
                    <div className="font-medium">{e.title}</div>
                    <div className="text-[11px] text-gray-500">{e.device?.name ?? "—"} · {e.source}</div>
                  </td>
                  <td className="px-3 py-2 text-xs">{SEVERITY_TH[e.severity] ?? e.severity}</td>
                  <td className="px-3 py-2 text-xs">{e.status === "closed" ? "ปิด" : `${e.stage}. ${STAGE_TH[e.stage] ?? ""}`}</td>
                  <td className="px-3 py-2 text-[11px]">
                    {e.flagsLegal ? <span className="mr-1 rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-red-800">กฎหมาย</span> : null}
                    {e.flagsPdpa ? <span className="rounded-full border border-yellow-200 bg-yellow-50 px-1.5 py-0.5 text-yellow-800">PDPA</span> : null}
                    {!e.flagsLegal && !e.flagsPdpa ? "—" : null}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-gray-600">{formatTime(e.lessonDueAt)}</td>
                  <td className="px-3 py-2 text-right">
                    {e.status !== "closed" ? (
                      <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => advance(e.id)}>
                        เลื่อนขั้น
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-400">ปิด</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
