"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

type Props = { id: string; status: string; severity: string; hasRca: boolean };

export function IncidentActions({ id, status, severity, hasRca }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [assessSeverity, setAssessSeverity] = useState(severity);
  const [impact, setImpact] = useState("");
  const [note, setNote] = useState("");
  const [cause, setCause] = useState("");
  const [resolution, setResolution] = useState("");
  const [downtime, setDowntime] = useState("30");
  const [rootCause, setRootCause] = useState("");
  const [actions, setActions] = useState("");

  async function call(path: string, body?: unknown, success = "บันทึกแล้ว") {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(`/api/v1/incidents/${id}${path}`, {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const problem = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(problem?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
        return;
      }
      setOk(success);
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="mb-2 text-xs font-semibold text-gray-700">การดำเนินการ (ตามขั้นตอน)</div>

      {status === "new" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-[11px] text-gray-500">ระดับความรุนแรง</label>
            <select className="mt-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={assessSeverity} onChange={(e) => setAssessSeverity(e.target.value)}>
              <option value="critical">วิกฤต</option>
              <option value="high">สูง</option>
              <option value="medium">ปานกลาง</option>
              <option value="low">ต่ำ</option>
            </select>
          </div>
          <div className="min-w-48 flex-1">
            <label className="block text-[11px] text-gray-500">ขอบเขตผลกระทบ</label>
            <input className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={impact} onChange={(e) => setImpact(e.target.value)} placeholder="เช่น ทั้งอาคาร ICT ประมาณ 40 คน" />
          </div>
          <button
            disabled={busy}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => call("/assess", { severity: assessSeverity, impactScope: impact || undefined }, "ประเมินผลกระทบแล้ว")}
          >
            ประเมินผลกระทบ
          </button>
        </div>
      ) : null}

      {status === "assessed" || status === "investigating" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <label className="block text-[11px] text-gray-500">ผลการตรวจหา (หมายเหตุ)</label>
            <input className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="พบจุดขัดข้องที่..." />
          </div>
          <button
            disabled={busy}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => call("/investigation/complete", { note: note || undefined }, "จบขั้นตรวจหา")}
          >
            จบขั้นตรวจหา
          </button>
        </div>
      ) : null}

      {status === "resolving" ? (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={cause} onChange={(e) => setCause(e.target.value)} placeholder="สาเหตุที่พบ *" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="วิธีการแก้ไข *" />
          </div>
          <button
            disabled={busy || !cause.trim() || !resolution.trim()}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => call("/resolution/complete", { cause, resolution }, "จบขั้นแก้ไข")}
          >
            จบขั้นแก้ไข
          </button>
        </div>
      ) : null}

      {status === "verifying" ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <input className="min-w-48 flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ผลทดสอบ/ผู้ยืนยัน" />
            <button
              disabled={busy}
              className="rounded-md border border-teal-700 px-3 py-1.5 text-sm font-semibold text-teal-800 disabled:opacity-50"
              onClick={() => call("/verification/complete", { note: note || undefined }, "จบขั้นทดสอบ")}
            >
              จบขั้นทดสอบ
            </button>
          </div>
          <div className="rounded-md border border-yellow-200 bg-yellow-50 p-2">
            <div className="mb-1 text-[11px] text-yellow-900">ปิดงาน (ต้องมีสาเหตุ วิธีแก้ไข และระยะหยุด) — บังคับที่เซิร์ฟเวอร์</div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={cause} onChange={(e) => setCause(e.target.value)} placeholder="สาเหตุ *" />
              <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="วิธีแก้ไข *" />
              <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="number" min={0} value={downtime} onChange={(e) => setDowntime(e.target.value)} placeholder="ระยะหยุด (นาที)" />
            </div>
            <button
              disabled={busy || !cause.trim() || !resolution.trim()}
              className="mt-2 rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => call("/close", { cause, resolution, downtimeMinutes: Number(downtime) }, "ปิดงานแล้ว")}
            >
              ปิดงาน
            </button>
          </div>
        </div>
      ) : null}

      {status === "closed" && !hasRca ? (
        <div className="space-y-2">
          <div className="text-[11px] text-gray-600">เหตุวิกฤต/เกิดซ้ำต้องมี RCA ภายใน 7 วัน</div>
          <textarea className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" rows={2} value={rootCause} onChange={(e) => setRootCause(e.target.value)} placeholder="สาเหตุที่แท้จริง (5 Whys / ไล่ชั้น OSI) *" />
          <input className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={actions} onChange={(e) => setActions(e.target.value)} placeholder="มาตรการป้องกัน (คั่นด้วย ,)" />
          <button
            disabled={busy || !rootCause.trim()}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => call("/rca", { rootCause, method: "5whys", actions: actions ? actions.split(",").map((s) => s.trim()).filter(Boolean) : undefined }, "บันทึก RCA แล้ว")}
          >
            บันทึก RCA
          </button>
        </div>
      ) : null}

      {status === "closed" && hasRca ? <div className="text-xs text-green-800">บันทึก RCA แล้ว</div> : null}

      {ok ? <div className="mt-2 rounded-md border border-green-200 bg-green-50 px-2 py-1 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-800">{error}</div> : null}
    </div>
  );
}
