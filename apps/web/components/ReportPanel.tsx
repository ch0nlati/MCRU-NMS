"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function ReportPanel({
  month,
  status,
  recommendations,
  satisfactionScore,
  official,
}: {
  month: string;
  status: string;
  recommendations: string;
  satisfactionScore: number | null;
  official?: { letterNo?: string; signerName?: string; position?: string };
}) {
  const router = useRouter();
  const submitted = status === "submitted";
  const [text, setText] = useState(recommendations);
  const [score, setScore] = useState(satisfactionScore === null ? "" : String(satisfactionScore));
  const [letterNo, setLetterNo] = useState(official?.letterNo ?? "");
  const [signerName, setSignerName] = useState(official?.signerName ?? "");
  const [position, setPosition] = useState(official?.position ?? "");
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

  async function save() {
    if (!(await call(`/api/v1/reports/monthly/${month}`, "PATCH", { recommendations: text, satisfactionScore: score ? Number(score) : undefined, official: { letterNo, signerName, position } }))) return;
    setOk("บันทึกข้อเสนอแล้ว");
    router.refresh();
  }

  async function submit() {
    if (!(await call(`/api/v1/reports/monthly/${month}/submit`, "POST"))) return;
    setOk("ส่งรายงานแล้ว (แก้ไขไม่ได้)");
    router.refresh();
  }

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">ข้อเสนอแนะ/แผน (หัวข้อ 8)</h2>
        <div className="flex gap-2">
          <button className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" onClick={() => window.print()}>พิมพ์/PDF</button>
          <a className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" href={`/api/v1/reports/monthly/${month}/export.pdf`}>PDF</a>
          <a className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" href={`/api/v1/reports/monthly/${month}/export.xlsx`}>Excel</a>
          <a className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" href={`/api/v1/reports/monthly/${month}/export.csv`}>CSV</a>
        </div>
      </div>

      {submitted ? (
        <div className="mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          ส่งรายงานแล้ว — แก้ไขไม่ได้ (RPT-10)
        </div>
      ) : null}

      <textarea
        className="mt-3 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
        rows={4}
        value={text}
        disabled={submitted}
        onChange={(e) => setText(e.target.value)}
        placeholder="ข้อเสนอ/แผนพัฒนา และผู้รับผิดชอบ (บังคับก่อนส่ง)"
      />
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <input className="rounded-md border border-gray-300 px-2 py-1 text-xs" value={letterNo} disabled={submitted} onChange={(e) => setLetterNo(e.target.value)} placeholder="เลขที่หนังสือ" />
        <input className="rounded-md border border-gray-300 px-2 py-1 text-xs" value={signerName} disabled={submitted} onChange={(e) => setSignerName(e.target.value)} placeholder="ชื่อผู้ลงนาม" />
        <input className="rounded-md border border-gray-300 px-2 py-1 text-xs" value={position} disabled={submitted} onChange={(e) => setPosition(e.target.value)} placeholder="ตำแหน่ง" />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-xs text-gray-600">ความพึงพอใจ (0–5)</label>
        <input className="w-24 rounded-md border border-gray-300 px-2 py-1 text-xs" type="number" min={0} max={5} step={0.01} value={score} disabled={submitted} onChange={(e) => setScore(e.target.value)} />
        {!submitted ? (
          <>
            <button disabled={busy} className="rounded-md border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-800 disabled:opacity-50" onClick={save}>บันทึก</button>
            <button disabled={busy || !text.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={submit}>ส่งรายงาน (ล็อก)</button>
          </>
        ) : null}
      </div>
      {ok ? <div className="mt-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="mt-2 text-xs text-red-800">{error}</div> : null}
    </div>
  );
}
