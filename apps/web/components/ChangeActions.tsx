"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Change, ConfigBackupMeta } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function ChangeActions({
  change,
  backups,
  canWrite,
  canApprove,
  canConfigWrite,
  currentUserId,
}: {
  change: Change;
  backups: ConfigBackupMeta[];
  canWrite: boolean;
  canApprove: boolean;
  canConfigWrite: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const approvals = change.approvals ?? [];
  const approvedByMe = approvals.some((a) => a.approverId === currentUserId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [backupId, setBackupId] = useState(change.backupId ?? backups[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [registryUpdated, setRegistryUpdated] = useState(true);
  const [filename, setFilename] = useState(`manual-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`);
  const [content, setContent] = useState("");
  const [diffFrom, setDiffFrom] = useState(backups[1]?.id ?? backups[0]?.id ?? "");
  const [diffTo, setDiffTo] = useState(backups[0]?.id ?? "");
  const [diff, setDiff] = useState<string | null>(null);

  async function call(path: string, body?: unknown, method = "POST") {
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
        setError(p?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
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

  async function act(path: string, success: string, body?: unknown) {
    if (!(await call(path, body))) return;
    setOk(success);
    router.refresh();
  }

  async function uploadConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!(await call("/api/v1/configs", { deviceId: change.deviceId, filename, content }))) return;
    setContent("");
    setOk("อัปโหลด Config Backup แล้ว — เลือกเพื่อแนบกับ Change");
    router.refresh();
  }

  async function loadDiff() {
    if (!diffFrom || !diffTo) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/configs/diff?from=${diffFrom}&to=${diffTo}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError((body as { title?: string } | null)?.title ?? "diff ไม่สำเร็จ");
        return;
      }
      const d = (body as { data: { unified: string; truncated: boolean; added: number | null; removed: number | null } }).data;
      setDiff(d.truncated ? "ไฟล์ใหญ่เกินกว่าจะแสดง diff" : d.unified || "(ไม่มีความแตกต่าง)");
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">การดำเนินการ</h2>
          {change.status === "pending_approval" ? (
            <span className="text-[11px] text-gray-600">อนุมัติแล้ว {approvals.filter((a) => a.decision === "approved").length}/{change.requiredApprovals}</span>
          ) : null}
        </div>
        {approvals.length > 0 ? (
          <ul className="mt-2 space-y-1 text-[11px]">
            {approvals.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between border-b border-gray-100 py-1 last:border-0">
                <span>ระดับ {a.level}: {a.approverName}</span>
                <span className={a.decision === "approved" ? "text-green-700" : "text-red-700"}>{a.decision === "approved" ? "อนุมัติ" : "ไม่อนุมัติ"}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          {canWrite && change.status === "draft" ? (
            <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/submit`, "ส่งอนุมัติแล้ว")}>
              ส่งอนุมัติ
            </button>
          ) : null}
          {canApprove && change.status === "pending_approval" && change.requestorId !== currentUserId && !approvedByMe ? (
            <>
              <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/approve`, "อนุมัติแล้ว")}>
                อนุมัติ
              </button>
              <button disabled={busy} className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/reject`, "ไม่อนุมัติ")}>
                ไม่อนุมัติ
              </button>
            </>
          ) : null}
          {canWrite && change.status === "approved" ? (
            <button disabled={busy || !change.backupId} title={!change.backupId ? "ต้องแนบ Backup ก่อน" : ""} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/start`, "เริ่มดำเนินการแล้ว")}>
              เริ่มดำเนินการ
            </button>
          ) : null}
          {canWrite && change.status === "in_progress" ? (
            <div className="flex flex-wrap items-center gap-2">
              <input className="w-56 rounded-md border border-gray-300 px-2 py-1 text-xs" placeholder="หมายเหตุผลทดสอบ" value={note} onChange={(e) => setNote(e.target.value)} />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={registryUpdated} onChange={(e) => setRegistryUpdated(e.target.checked)} /> อัปเดตทะเบียนแล้ว</label>
              <button disabled={busy} className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/test`, "บันทึกผล: ผ่าน", { result: "pass", registryUpdated, note })}>
                ทดสอบผ่าน
              </button>
              <button disabled={busy} className="rounded-md border border-orange-400 px-2.5 py-1 text-xs font-semibold text-orange-700 disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/test`, "บันทึกผล: ไม่ผ่าน (Rollback)", { result: "fail", registryUpdated, note })}>
                ไม่ผ่าน
              </button>
            </div>
          ) : null}
          {canWrite && ["in_progress", "completed"].includes(change.status) ? (
            <button disabled={busy} className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/rollback`, "Rollback แล้ว", { note })}>
              Rollback
            </button>
          ) : null}
          {["draft", "pending_approval", "approved"].includes(change.status) && canWrite ? (
            <span className="self-center text-[11px] text-gray-500">แนบ Backup: </span>
          ) : null}
          {["draft", "pending_approval", "approved"].includes(change.status) && canWrite ? (
            <div className="flex items-center gap-1">
              <select className="max-w-64 rounded-md border border-gray-300 px-2 py-1 text-xs" value={backupId} onChange={(e) => setBackupId(e.target.value)}>
                {backups.length === 0 ? <option value="">— ยังไม่มี Backup —</option> : null}
                {backups.map((b) => <option key={b.id} value={b.id}>{b.filename} ({b.sha256.slice(0, 8)})</option>)}
              </select>
              <button disabled={busy || !backupId} className="rounded-md border border-gray-300 px-2 py-1 text-xs disabled:opacity-50" onClick={() => act(`/api/v1/changes/${change.id}/backup`, "แนบ Backup แล้ว", { backupId })}>
                แนบ
              </button>
            </div>
          ) : null}
        </div>
        {change.status === "pending_approval" && change.requestorId === currentUserId ? (
          <div className="mt-2 text-[11px] text-orange-700">คุณเป็นผู้ขอ — ต้องให้ผู้ใช้อื่นที่มีสิทธิ์อนุมัติเป็นผู้อนุมัติ</div>
        ) : null}
        {change.status === "pending_approval" && approvedByMe ? (
          <div className="mt-2 text-[11px] text-green-700">คุณอนุมัติแล้ว — ต้องการอีก {Math.max(0, change.requiredApprovals - approvals.filter((a) => a.decision === "approved").length)} คน</div>
        ) : null}
      </div>

      <div className="card p-4">
        <h2 className="text-sm font-semibold">Config Backup ของอุปกรณ์</h2>
        <p className="mt-1 text-[11px] text-gray-500">ต้องมี Backup ก่อนเริ่ม Change — อัปโหลดด้วยข้อความ (ต้นแบบสำหรับเชื่อม Oxidized ภายหลัง)</p>
        {canConfigWrite ? (
          <form onSubmit={uploadConfig} className="mt-2 space-y-2">
            <input className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={filename} onChange={(e) => setFilename(e.target.value)} placeholder="ชื่อไฟล์" />
            <textarea className="mono w-full rounded-md border border-gray-300 px-2 py-1.5 text-xs" rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="วางเนื้อหาคอนฟิก" />
            <button disabled={busy || !content.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">อัปโหลด Backup</button>
          </form>
        ) : null}

        {backups.length > 0 ? (
          <>
            <ul className="mt-3 space-y-1 text-xs">
              {backups.slice(0, 8).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 py-1 last:border-0">
                  <span className="mono">{b.filename}</span>
                  <span className="text-gray-500">{formatTime(b.capturedAt)} · {b.sha256.slice(0, 12)}…</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select className="max-w-56 rounded-md border border-gray-300 px-2 py-1 text-xs" value={diffFrom} onChange={(e) => setDiffFrom(e.target.value)}>
                {backups.map((b) => <option key={b.id} value={b.id}>จาก: {b.filename}</option>)}
              </select>
              <select className="max-w-56 rounded-md border border-gray-300 px-2 py-1 text-xs" value={diffTo} onChange={(e) => setDiffTo(e.target.value)}>
                {backups.map((b) => <option key={b.id} value={b.id}>ถึง: {b.filename}</option>)}
              </select>
              <button disabled={busy} className="rounded-md border border-gray-300 px-2 py-1 text-xs" onClick={loadDiff}>เทียบความต่าง</button>
            </div>
            {diff !== null ? <pre className="mono mt-2 max-h-72 overflow-auto rounded-md border border-gray-200 bg-gray-50 p-2 text-[11px]">{diff}</pre> : null}
          </>
        ) : (
          <div className="mt-2 text-xs text-gray-500">ยังไม่มี Backup — ต้องอัปโหลดก่อนเริ่ม Change</div>
        )}
      </div>
    </div>
  );
}
