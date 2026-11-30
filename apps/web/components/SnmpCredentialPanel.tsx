"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Device } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function SnmpCredentialPanel({ devices, canWrite }: { devices: Device[]; canWrite: boolean }) {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? "");
  const [version, setVersion] = useState("v2c");
  const [community, setCommunity] = useState("");
  const [username, setUsername] = useState("");
  const [authKey, setAuthKey] = useState("");
  const [privKey, setPrivKey] = useState("");
  const [securityLevel, setSecurityLevel] = useState("authPriv");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ seq: string; action: string; actorName: string | null; createdAt: string }>>([]);

  async function loadHistory(id: string) {
    if (!id) return;
    try {
      const res = await fetch(`/api/v1/devices/${id}/credential-history`);
      const body = (await res.json().catch(() => null)) as { data?: typeof history } | null;
      setHistory(body?.data ?? []);
    } catch {
      setHistory([]);
    }
  }

  useEffect(() => {
    void loadHistory(deviceId);
  }, [deviceId]);

  const selected = devices.find((d) => d.id === deviceId);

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

  function credentialBody() {
    return version === "v2c"
      ? { version, community, port: selected?.snmpPort ?? 161 }
      : { version, username, authKey: authKey || undefined, privKey: privKey || undefined, securityLevel, port: selected?.snmpPort ?? 161 };
  }

  async function persist(rotate = false) {
    if (!(await call(`/api/v1/devices/${deviceId}/snmp-credential`, "PUT", credentialBody()))) return;
    setCommunity("");
    setAuthKey("");
    setPrivKey("");
    setOk(rotate ? "Rotate SNMP credential แล้ว (เขียนทับค่าเดิม)" : "บันทึก SNMP credential แล้ว (เข้ารหัส)");
    void loadHistory(deviceId);
    router.refresh();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await persist(false);
  }

  async function rotate() {
    if (!selected?.snmpConfigured || !confirm("เขียนทับ credential เดิมของอุปกรณ์นี้?")) return;
    await persist(true);
  }

  async function collect() {
    const res = await call(`/api/v1/topology/devices/${deviceId}/collect`, "POST");
    if (!res) return;
    const info = (res.data as { info?: { sysName?: string; ifNumber?: number } } | undefined)?.info;
    setOk(`SNMP สำเร็จ: ${info?.sysName ?? "—"} · interfaces ${info?.ifNumber ?? "—"}`);
    router.refresh();
  }

  async function remove() {
    if (!confirm("ลบ SNMP credential ของอุปกรณ์นี้?")) return;
    if (!(await call(`/api/v1/devices/${deviceId}/snmp-credential`, "DELETE"))) return;
    setOk("ลบ credential แล้ว");
    void loadHistory(deviceId);
    router.refresh();
  }

  if (!canWrite) {
    return <div className="card p-4 text-xs text-gray-500">ต้องมีสิทธิ์ inventory.write เพื่อตั้ง SNMP credential</div>;
  }

  return (
    <form onSubmit={save} className="card p-4">
      <h2 className="text-sm font-semibold">SNMP Credential (เข้ารหัส AES-256-GCM)</h2>
      <p className="mt-1 text-[11px] text-gray-500">ใช้สำหรับ SNMP collect — ไม่ส่ง credential กลับใน API/UI</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        <select className="w-full min-w-0 rounded-md border border-gray-300 px-2 py-1.5 text-xs sm:col-span-2" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>{d.name} · {d.mgmtIp} {d.snmpConfigured ? "· ตั้งค่าแล้ว" : ""}</option>
          ))}
        </select>
        <select className="min-w-0 rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={version} onChange={(e) => setVersion(e.target.value)}>
          <option value="v2c">SNMP v2c</option>
          <option value="v3">SNMP v3</option>
        </select>
        <div className="flex min-w-0 flex-wrap gap-1 sm:col-span-2">
          <button disabled={busy || !selected} className="rounded-md border border-teal-700 px-2 py-1.5 text-[11px] text-teal-800 disabled:opacity-50">บันทึก</button>
          <button type="button" disabled={busy || !selected?.snmpConfigured} onClick={rotate} className="rounded-md border border-amber-400 px-2 py-1.5 text-[11px] text-amber-800 disabled:opacity-50">Rotate</button>
          <button type="button" disabled={busy || !selected?.snmpConfigured} onClick={collect} className="rounded-md bg-teal-700 px-2 py-1.5 text-[11px] text-white disabled:opacity-50">Collect</button>
          <button type="button" disabled={busy || !selected?.snmpConfigured} onClick={remove} className="rounded-md border border-red-300 px-2 py-1.5 text-[11px] text-red-700 disabled:opacity-50">ลบ</button>
        </div>
        {version === "v2c" ? (
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs sm:col-span-2" value={community} onChange={(e) => setCommunity(e.target.value)} placeholder="community" type="password" />
        ) : (
          <>
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={authKey} onChange={(e) => setAuthKey(e.target.value)} placeholder="auth key" type="password" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={privKey} onChange={(e) => setPrivKey(e.target.value)} placeholder="priv key" type="password" />
            <select className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={securityLevel} onChange={(e) => setSecurityLevel(e.target.value)}>
              <option value="authPriv">authPriv</option>
              <option value="authNoPriv">authNoPriv</option>
              <option value="noAuthNoPriv">noAuthNoPriv</option>
            </select>
          </>
        )}
      </div>
      {ok ? <div className="mt-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="mt-2 text-xs text-red-800">{error}</div> : null}
      {history.length > 0 ? (
        <div className="mt-2 border-t border-gray-100 pt-2">
          <div className="text-[10px] font-semibold text-gray-500">ประวัติ credential (ไม่แสดง secret)</div>
          <ul className="mt-1 space-y-0.5 text-[10px] text-gray-600">
            {history.slice(0, 5).map((h) => (
              <li key={h.seq}>
                {h.action.replace("device.snmp_credential.", "")} · {h.actorName ?? "—"} · {new Date(h.createdAt).toLocaleString("th-TH")}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
