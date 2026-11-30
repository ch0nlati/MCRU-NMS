"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Device, FirewallReview, Vulnerability } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const SEV_TH: Record<string, string> = { critical: "วิกฤต", high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };
const VULN_STATUS: Record<string, string> = { open: "เปิด", mitigated: "บรรเทา", accepted: "ยอมรับ", closed: "ปิด" };

export function AssetsPanel({
  vulnerabilities,
  reviews,
  devices,
  canWrite,
}: {
  vulnerabilities: Vulnerability[];
  reviews: FirewallReview[];
  devices: Device[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("high");
  const [cveId, setCveId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [dueAt, setDueAt] = useState("");

  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [fwDevice, setFwDevice] = useState("");
  const [totalRules, setTotalRules] = useState("100");
  const [unusedRules, setUnusedRules] = useState("0");
  const [findings, setFindings] = useState("");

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

  async function createVuln(e: React.FormEvent) {
    e.preventDefault();
    if (!(await call("/api/v1/security/vulnerabilities", "POST", { title, severity, cveId: cveId || undefined, deviceId: deviceId || undefined, dueAt: dueAt ? new Date(dueAt).toISOString() : undefined }))) return;
    setTitle("");
    setCveId("");
    setOk("บันทึกช่องโหว่แล้ว");
    router.refresh();
  }

  async function closeVuln(id: string) {
    if (!(await call(`/api/v1/security/vulnerabilities/${id}`, "PATCH", { status: "closed" }))) return;
    setOk("ปิดช่องโหว่แล้ว");
    router.refresh();
  }

  async function createReview(e: React.FormEvent) {
    e.preventDefault();
    if (!(await call("/api/v1/security/firewall-reviews", "POST", { period, deviceId: fwDevice || undefined, totalRules: Number(totalRules), unusedRules: Number(unusedRules), findings: findings || undefined }))) return;
    setFindings("");
    setOk("สร้างรีวิว Firewall แล้ว");
    router.refresh();
  }

  async function submitReview(id: string) {
    if (!(await call(`/api/v1/security/firewall-reviews/${id}/submit`, "POST"))) return;
    setOk("ส่งรีวิวแล้ว (แก้ไม่ได้)");
    router.refresh();
  }

  async function importHits(id: string) {
    const raw = window.prompt("วางข้อมูลกฎ: ruleId,action,hits (บรรทัดละกฎ)");
    if (!raw) return;
    const rules = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [ruleId, action, hits] = line.split(",").map((p) => p.trim());
        return { id: ruleId, action: action || undefined, hits: Number(hits) };
      })
      .filter((r) => r.id && Number.isFinite(r.hits));
    if (rules.length === 0) {
      setError("รูปแบบไม่ถูกต้อง — ใช้ ruleId,action,hits");
      return;
    }
    if (!(await call(`/api/v1/security/firewall-reviews/${id}/rules`, "POST", { rules }))) return;
    setOk(`นำเข้า ${rules.length} กฎแล้ว`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <div className="card p-4">
        <h2 className="text-sm font-semibold">ทะเบียนช่องโหว่/เฟิร์มแวร์ (SM-08)</h2>
        {canWrite ? (
          <form onSubmit={createVuln} className="mt-2 grid gap-2 sm:grid-cols-6">
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:col-span-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ชื่อช่องโหว่/ปัญหา" />
            <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="critical">วิกฤต</option><option value="high">สูง</option><option value="medium">ปานกลาง</option><option value="low">ต่ำ</option>
            </select>
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={cveId} onChange={(e) => setCveId(e.target.value)} placeholder="CVE (ถ้ามี)" />
            <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
              <option value="">— อุปกรณ์ —</option>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input type="date" className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            <button disabled={busy || !title.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-6">บันทึกช่องโหว่</button>
          </form>
        ) : null}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">ช่องโหว่</th><th className="py-1.5">ระดับ</th><th className="py-1.5">อุปกรณ์</th><th className="py-1.5">สถานะ</th><th className="py-1.5"></th></tr></thead>
            <tbody>
              {vulnerabilities.length === 0 ? <tr><td colSpan={5} className="py-4 text-center text-xs text-gray-400">ยังไม่มีรายการ</td></tr> : vulnerabilities.map((v) => (
                <tr key={v.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-1.5 text-xs"><div className="font-medium">{v.title}</div><div className="text-gray-500">{v.cveId ?? "—"} {v.fixedVersion ? `· แก้ ${v.fixedVersion}` : ""}</div></td>
                  <td className="py-1.5 text-xs">{SEV_TH[v.severity] ?? v.severity}</td>
                  <td className="mono py-1.5 text-xs">{v.device?.name ?? "—"}</td>
                  <td className="py-1.5 text-xs">{VULN_STATUS[v.status] ?? v.status}</td>
                  <td className="py-1.5 text-right">{v.status !== "closed" && canWrite ? <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => closeVuln(v.id)}>ปิด</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-4">
        <h2 className="text-sm font-semibold">ทบทวนกฎ Firewall รายเดือน (SM-07)</h2>
        {canWrite ? (
          <form onSubmit={createReview} className="mt-2 grid gap-2 sm:grid-cols-6">
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="YYYY-MM" />
            <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={fwDevice} onChange={(e) => setFwDevice(e.target.value)}>
              <option value="">— อุปกรณ์ —</option>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="number" value={totalRules} onChange={(e) => setTotalRules(e.target.value)} placeholder="กฎทั้งหมด" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="number" value={unusedRules} onChange={(e) => setUnusedRules(e.target.value)} placeholder="กฎไม่ได้ใช้" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:col-span-2" value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="ข้อค้นพบ" />
            <button disabled={busy} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-6">สร้างรีวิว</button>
          </form>
        ) : null}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="py-1.5">เดือน</th><th className="py-1.5">อุปกรณ์</th><th className="py-1.5">กฎ/ไม่ได้ใช้</th><th className="py-1.5">สถานะ</th><th className="py-1.5"></th></tr></thead>
            <tbody>
              {reviews.length === 0 ? <tr><td colSpan={5} className="py-4 text-center text-xs text-gray-400">ยังไม่มีรีวิว</td></tr> : reviews.map((r) => (
                <tr key={r.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-1.5 text-xs">{r.period}</td>
                  <td className="mono py-1.5 text-xs">{r.device?.name ?? "—"}</td>
                  <td className="py-1.5 text-xs">{r.totalRules} / {r.unusedRules}</td>
                  <td className="py-1.5 text-xs">{r.status === "submitted" ? "ส่งแล้ว" : "ร่าง"}</td>
                  <td className="py-1.5 text-right">
                    {r.status !== "submitted" && canWrite ? (
                      <div className="flex justify-end gap-1">
                        <button disabled={busy} className="rounded-md border border-gray-300 px-2 py-1 text-[11px]" onClick={() => importHits(r.id)}>Hit Count</button>
                        <button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => submitReview(r.id)}>ส่ง</button>
                      </div>
                    ) : null}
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
