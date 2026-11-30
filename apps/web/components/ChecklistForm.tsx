"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChecklistItem, ChecklistRun } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const RESULT_TH: Record<string, string> = { normal: "ปกติ", abnormal: "ผิดปกติ", unknown: "ไม่ทราบ" };
const RESULT_CLASS: Record<string, string> = {
  normal: "border-green-200 bg-green-50 text-green-800",
  abnormal: "border-orange-200 bg-orange-50 text-orange-800",
  unknown: "border-gray-200 bg-gray-50 text-gray-600",
};

export function ChecklistForm({ run }: { run: ChecklistRun }) {
  const router = useRouter();
  const [items, setItems] = useState<ChecklistItem[]>(run.items);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const signed = Boolean(run.signedAt);
  const confirmed = items.filter((i) => i.confirmedAt && i.result !== "unknown").length;

  async function call(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { title?: string } | null;
        setError(p?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
        return null;
      }
      return (await res.json()) as Record<string, unknown>;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function confirmItem(item: ChecklistItem, result: "normal" | "abnormal") {
    const res = await call(`/api/v1/checklist/${run.id}/items/${item.no}/confirm`, { result, note: notes[item.no] || undefined });
    if (!res) return;
    const updated = res.data as ChecklistItem;
    setItems((prev) => prev.map((i) => (i.no === item.no ? updated : i)));
    setOk(`ยืนยันข้อ ${item.no} แล้ว`);
  }

  async function sign() {
    const res = await call(`/api/v1/checklist/${run.id}/sign`);
    if (!res) return;
    setOk("ลงนามเรียบร้อย");
    router.refresh();
  }

  if (signed) {
    return (
      <div className="card p-4">
        <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          รายการตรวจวันที่นี้ลงนามแล้ว — ไม่สามารถแก้ไขได้
        </div>
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
              <th className="px-3 py-2">ข้อ</th>
              <th className="px-3 py-2">รายการ</th>
              <th className="px-3 py-2">ผล</th>
              <th className="px-3 py-2">หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-2">{i.no}</td>
                <td className="px-3 py-2 text-xs">{i.label}</td>
                <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-[11px] ${RESULT_CLASS[i.result]}`}>{RESULT_TH[i.result]}</span></td>
                <td className="px-3 py-2 text-xs text-gray-600">{i.note ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm">
            ยืนยันแล้ว <b>{confirmed}/9</b> ข้อ
            <span className="ml-2 text-xs text-gray-500">ต้องยืนยันครบและไม่เป็น "ไม่ทราบ" ก่อนลงนาม</span>
          </div>
          <div className="flex gap-2">
            <button className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" onClick={() => window.print()}>พิมพ์</button>
            <button
              className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              disabled={busy || confirmed !== 9}
              onClick={sign}
            >
              ลงนามปิดรอบ
            </button>
          </div>
        </div>
        {ok ? <div className="mt-2 text-xs text-green-800">{ok}</div> : null}
        {error ? <div className="mt-2 text-xs text-red-800">{error}</div> : null}
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="card p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{item.no}. {item.label}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] ${RESULT_CLASS[item.result]}`}>{RESULT_TH[item.result]}</span>
                  {item.confirmedAt ? <span className="text-[11px] text-green-700">ยืนยันแล้ว</span> : null}
                </div>
                {item.autoValue?.reason ? <div className="mt-1 text-[11px] text-gray-500">ระบบ: {item.autoValue.reason}</div> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="w-48 rounded-md border border-gray-300 px-2 py-1 text-xs"
                  placeholder="หมายเหตุ"
                  value={notes[item.no] ?? item.note ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [item.no]: e.target.value }))}
                />
                <button
                  disabled={busy || Boolean(item.confirmedAt)}
                  className="rounded-md border border-green-600 px-2.5 py-1 text-xs font-semibold text-green-700 disabled:opacity-40"
                  onClick={() => confirmItem(item, "normal")}
                >
                  ปกติ
                </button>
                <button
                  disabled={busy || Boolean(item.confirmedAt)}
                  className="rounded-md border border-orange-600 px-2.5 py-1 text-xs font-semibold text-orange-700 disabled:opacity-40"
                  onClick={() => confirmItem(item, "abnormal")}
                >
                  ผิดปกติ
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
