"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DisclosureRequest, LegalHold } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function toLocalInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

const HOLD_STATUS: Record<string, string> = { pending: "รออนุมัติ", active: "มีผล", released: "ปล่อยแล้ว", expired: "หมดอายุ" };
const DISC_STATUS: Record<string, string> = { pending: "รออนุมัติ", approved: "อนุมัติแล้ว", delivered: "ส่งมอบแล้ว", rejected: "ไม่อนุมัติ" };

export function LegalPanel({ holds, disclosures }: { holds: LegalHold[]; disclosures: DisclosureRequest[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const now = new Date();
  const [caseNo, setCaseNo] = useState("");
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(toLocalInput(new Date(now.getTime() - 10 * 86_400_000)));
  const [end, setEnd] = useState(toLocalInput(now));

  const [dCaseNo, setDCaseNo] = useState("");
  const [agency, setAgency] = useState("");
  const [requester, setRequester] = useState("");
  const [letterRef, setLetterRef] = useState("");
  const [holdId, setHoldId] = useState(holds.find((h) => h.status === "active")?.id ?? "");
  const [recipient, setRecipient] = useState("เจ้าหน้าที่รับข้อมูล");
  const [dataTypes, setDataTypes] = useState<string[]>(["traffic"]);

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
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setError((payload as { title?: string } | null)?.title ?? "ดำเนินการไม่สำเร็จ");
        return null;
      }
      return payload as Record<string, unknown>;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createHold(e: React.FormEvent) {
    e.preventDefault();
    const res = await call("/api/v1/legal/holds", "POST", {
      caseNo,
      title,
      scopeStart: new Date(start).toISOString(),
      scopeEnd: new Date(end).toISOString(),
      dataTypes: ["traffic"],
    });
    if (!res) return;
    setOk("สร้าง Legal Hold แล้ว — รอผู้มีอำนาจอนุมัติ");
    setCaseNo("");
    setTitle("");
    router.refresh();
  }

  async function approveHold(id: string) {
    if (!(await call(`/api/v1/legal/holds/${id}/approve`, "POST"))) return;
    setOk("อนุมัติ Legal Hold แล้ว");
    router.refresh();
  }

  async function createDisclosure(e: React.FormEvent) {
    e.preventDefault();
    const res = await call("/api/v1/legal/disclosures", "POST", {
      caseNo: dCaseNo,
      agency,
      requesterName: requester,
      letterRef,
      holdId: holdId || undefined,
      scopeStart: new Date(start).toISOString(),
      scopeEnd: new Date(end).toISOString(),
      dataTypes,
    });
    if (!res) return;
    setOk("สร้างคำขอเปิดเผยข้อมูลแล้ว");
    setDCaseNo("");
    setAgency("");
    setRequester("");
    setLetterRef("");
    router.refresh();
  }

  async function approveDisclosure(id: string) {
    if (!(await call(`/api/v1/legal/disclosures/${id}/approve`, "POST"))) return;
    setOk("อนุมัติคำขอแล้ว");
    router.refresh();
  }

  async function deliver(id: string) {
    if (!(await call(`/api/v1/legal/disclosures/${id}/deliver`, "POST", { recipientName: recipient }))) return;
    setOk("ส่งมอบแล้ว — ดาวน์โหลดไฟล์ได้จากรายการ");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <div className="card p-4">
        <h2 className="text-sm font-semibold">คำสั่งเก็บข้อมูล (Legal Hold)</h2>
        <form onSubmit={createHold} className="mt-2 grid gap-2 sm:grid-cols-4">
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={caseNo} onChange={(e) => setCaseNo(e.target.value)} placeholder="เลขคดี" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:col-span-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เรื่อง/คำสั่ง" />
          <button disabled={busy || !caseNo.trim() || !title.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">ขอ Hold</button>
          <label className="text-[11px] text-gray-500">เริ่ม<input type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-xs" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="text-[11px] text-gray-500">สิ้นสุด<input type="datetime-local" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-xs" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </form>
        <p className="mt-1 text-[11px] text-gray-500">ครั้งละ ≤ 6 เดือน · รวมต่อคดี ≤ 2 ปี · ข้อมูลช่วงนี้จะไม่ถูกลบโดย retention</p>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">เลขคดี</th><th className="py-1.5">ช่วง</th><th className="py-1.5">สถานะ</th><th className="py-1.5"></th></tr></thead>
            <tbody>
              {holds.length === 0 ? <tr><td colSpan={4} className="py-4 text-center text-xs text-gray-400">ยังไม่มี Hold</td></tr> : holds.map((h) => (
                <tr key={h.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-1.5 text-xs"><div className="font-medium">{h.caseNo}</div><div className="text-gray-500">{h.title}</div></td>
                  <td className="py-1.5 text-[11px]">{formatTime(h.scopeStart)} → {formatTime(h.scopeEnd)}</td>
                  <td className="py-1.5 text-xs">{HOLD_STATUS[h.status] ?? h.status}</td>
                  <td className="py-1.5 text-right">{h.status === "pending" ? <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => approveHold(h.id)}>อนุมัติ</button> : <span className="text-[11px] text-gray-400">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-4">
        <h2 className="text-sm font-semibold">คำขอเปิดเผยข้อมูลตามกฎหมาย (Disclosure)</h2>
        <form onSubmit={createDisclosure} className="mt-2 grid gap-2 sm:grid-cols-4">
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={dCaseNo} onChange={(e) => setDCaseNo(e.target.value)} placeholder="เลขคดี" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={agency} onChange={(e) => setAgency(e.target.value)} placeholder="หน่วยงานผู้ขอ" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={requester} onChange={(e) => setRequester(e.target.value)} placeholder="ชื่อผู้ขอ" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={letterRef} onChange={(e) => setLetterRef(e.target.value)} placeholder="เลขหนังสือ" />
          <select className="rounded-md border border-gray-300 px-2 py-1.5 text-xs sm:col-span-2" value={holdId} onChange={(e) => setHoldId(e.target.value)}>
            <option value="">— ผูก Legal Hold —</option>
            {holds.filter((h) => h.status === "active").map((h) => <option key={h.id} value={h.id}>{h.caseNo}</option>)}
          </select>
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="ผู้รับข้อมูล" />
          <button disabled={busy || !dCaseNo.trim() || !agency.trim() || !requester.trim() || dataTypes.length === 0} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">ขอเปิดเผย</button>
        </form>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
          {[
            ["traffic", "ข้อมูลจราจร"],
            ["incidents", "เหตุขัดข้อง"],
            ["security", "เหตุการณ์ความปลอดภัย"],
            ["audit", "Audit Log"],
          ].map(([value, label]) => (
            <label key={value} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={dataTypes.includes(value)}
                onChange={(e) => setDataTypes((prev) => (e.target.checked ? [...prev, value] : prev.filter((v) => v !== value)))}
              />
              {label}
            </label>
          ))}
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">คดี</th><th className="py-1.5">ผู้ขอ</th><th className="py-1.5">สถานะ</th><th className="py-1.5">Hash</th><th className="py-1.5"></th></tr></thead>
            <tbody>
              {disclosures.length === 0 ? <tr><td colSpan={5} className="py-4 text-center text-xs text-gray-400">ยังไม่มีคำขอ</td></tr> : disclosures.map((d) => (
                <tr key={d.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-1.5 text-xs"><div className="font-medium">{d.caseNo}</div><div className="text-gray-500">{d.agency}</div></td>
                  <td className="py-1.5 text-xs">{d.requesterName}</td>
                  <td className="py-1.5 text-xs">{DISC_STATUS[d.status] ?? d.status}</td>
                  <td className="mono py-1.5 text-[10px]">{d.fileHash ? `${d.fileHash.slice(0, 12)}…` : "—"}</td>
                  <td className="py-1.5 text-right">
                    <div className="flex justify-end gap-1">
                      {d.status === "pending" ? <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => approveDisclosure(d.id)}>อนุมัติ</button> : null}
                      {d.status === "approved" ? <button disabled={busy} className="rounded-md bg-teal-700 px-2 py-1 text-[11px] text-white disabled:opacity-50" onClick={() => deliver(d.id)}>ส่งมอบ</button> : null}
                      {d.status === "delivered" ? <a className="rounded-md border border-gray-300 px-2 py-1 text-[11px]" href={`/api/v1/legal/disclosures/${d.id}/export`}>ดาวน์โหลด</a> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
