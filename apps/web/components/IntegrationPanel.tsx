"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Integration } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export function IntegrationPanel({ integrations }: { integrations: Integration[] }) {
  const router = useRouter();
  const [name, setName] = useState("Wazuh");
  const [type, setType] = useState("wazuh");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:55000/security/events");
  const [apiKey, setApiKey] = useState("");
  const [authMode, setAuthMode] = useState("bearer");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await call("/api/v1/integrations", "POST", {
      name,
      type,
      baseUrl,
      apiKey: apiKey || undefined,
      authMode,
      username: username || undefined,
      password: password || undefined,
      enabled: true,
    });
    if (!res) return;
    setApiKey("");
    setPassword("");
    setOk("บันทึก Integration แล้ว");
    router.refresh();
  }

  async function sync(id: string) {
    const res = await call(`/api/v1/integrations/${id}/sync`, "POST");
    if (!res) return;
    const d = res.data as { created: number; updated: number; total: number };
    setOk(`ซิงก์แล้ว: ใหม่ ${d.created} · อัปเดต ${d.updated} · ทั้งหมด ${d.total}`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <form onSubmit={save} className="card p-4">
        <h2 className="text-sm font-semibold">เชื่อม SIEM/Wazuh (อ่านอย่างเดียว)</h2>
        <p className="mt-1 text-[11px] text-gray-500">ระบบจะดึงแจ้งเตือนจาก baseUrl (JSON: alerts[] หรือ data.affected_items[]) และไม่สร้าง SIEM ซ้ำ</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-5">
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อ" />
          <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="wazuh">Wazuh</option>
            <option value="siem">SIEM</option>
          </select>
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:col-span-2" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://siem/api/alerts" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API key (ถ้ามี)" />
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          <select className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={authMode} onChange={(e) => setAuthMode(e.target.value)}>
            <option value="bearer">Bearer API key</option>
            <option value="basic">Basic</option>
            <option value="wazuh">Wazuh JWT (Basic → Bearer)</option>
          </select>
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username (basic/wazuh)" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="password (basic/wazuh)" />
        </div>
        <button disabled={busy || !name.trim() || !baseUrl.trim()} className="mt-2 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">บันทึก</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">ชื่อ</th><th className="px-3 py-2">ประเภท</th><th className="px-3 py-2">Base URL</th><th className="px-3 py-2">สถานะ</th><th className="px-3 py-2">ล่าสุด</th><th className="px-3 py-2"></th></tr></thead>
          <tbody>
            {integrations.length === 0 ? <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-gray-400">ยังไม่มี Integration</td></tr> : integrations.map((i) => (
              <tr key={i.id} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-2 text-xs">{i.name}</td>
                <td className="px-3 py-2 text-xs">{i.type} · {i.authMode}{i.username ? ` · ${i.username}` : ""}</td>
                <td className="mono max-w-72 truncate px-3 py-2 text-[11px]" title={i.baseUrl}>{i.baseUrl}</td>
                <td className="px-3 py-2 text-xs">{i.enabled ? "เปิด" : "ปิด"} · {i.lastStatus ?? "—"}</td>
                <td className="px-3 py-2 text-[11px] text-gray-600">{formatTime(i.lastSyncAt)}</td>
                <td className="px-3 py-2 text-right"><button disabled={busy} className="rounded-md border border-teal-700 px-2 py-1 text-[11px] text-teal-800 disabled:opacity-50" onClick={() => sync(i.id)}>ซิงก์</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
