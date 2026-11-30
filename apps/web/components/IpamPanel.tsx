"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Device, IpSubnet, IpSubnetDetail } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function capacity(cidr: string): number {
  const prefix = Number(cidr.split("/")[1]);
  if (!Number.isFinite(prefix)) return 0;
  if (prefix >= 31) return prefix === 32 ? 1 : 2;
  return 2 ** (32 - prefix) - 2;
}

const STATUS_TH: Record<string, string> = { free: "ว่าง", used: "ใช้งาน", reserved: "สงวน" };
const STATUS_CLASS: Record<string, string> = {
  free: "border-gray-200 bg-gray-50 text-gray-600",
  used: "border-green-200 bg-green-50 text-green-800",
  reserved: "border-yellow-200 bg-yellow-50 text-yellow-800",
};

export function IpamPanel({ subnets, devices, canWrite }: { subnets: IpSubnet[]; devices: Device[]; canWrite: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState(subnets[0]?.id ?? "");
  const [detail, setDetail] = useState<IpSubnetDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [cidr, setCidr] = useState("192.168.60.0/24");
  const [name, setName] = useState("");
  const [vlanId, setVlanId] = useState("");
  const [gateway, setGateway] = useState("");
  const [purpose, setPurpose] = useState("");

  const [ip, setIp] = useState("");
  const [ipStatus, setIpStatus] = useState("used");
  const [deviceId, setDeviceId] = useState("");
  const [note, setNote] = useState("");
  const [csv, setCsv] = useState("");
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);

  async function loadDetail(id: string) {
    if (!id) {
      setDetail(null);
      return;
    }
    const res = await fetch(`/api/v1/ipam/subnets/${id}`);
    const body = res.ok ? await res.json() : null;
    setDetail((body as { data: IpSubnetDetail } | null)?.data ?? null);
  }

  useEffect(() => {
    void loadDetail(selected);
  }, [selected]);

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
        setError(p?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
        return null;
      }
      return (await res.json().catch(() => ({}))) as Record<string, unknown>;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createSubnet(e: React.FormEvent) {
    e.preventDefault();
    const res = await call("/api/v1/ipam/subnets", "POST", {
      cidr,
      name,
      vlanId: vlanId ? Number(vlanId) : undefined,
      gateway: gateway || undefined,
      purpose: purpose || undefined,
    });
    if (!res) return;
    const created = res.data as IpSubnet;
    setOk("สร้าง Subnet แล้ว");
    setName("");
    setVlanId("");
    setGateway("");
    setPurpose("");
    router.refresh();
    setSelected(created.id);
  }

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const res = await call(`/api/v1/ipam/subnets/${selected}/addresses`, "POST", {
      ip,
      status: ipStatus,
      deviceId: deviceId || undefined,
      note: note || undefined,
    });
    if (!res) return;
    setIp("");
    setNote("");
    setOk("เพิ่ม IP แล้ว");
    await loadDetail(selected);
    router.refresh();
  }

  async function removeAddress(id: string) {
    if (!confirm("ลบ IP นี้?")) return;
    if (!(await call(`/api/v1/ipam/addresses/${id}`, "DELETE"))) return;
    setOk("ลบแล้ว");
    await loadDetail(selected);
    router.refresh();
  }

  async function importCsv() {
    if (!csv.trim()) return;
    const res = await call("/api/v1/ipam/import", "POST", { csv });
    if (!res) return;
    const d = res.data as { subnetsCreated: number; addressesUpserted: number; errors: Array<{ line: number; message: string }> };
    setImportSummary(`สร้าง Subnet ${d.subnetsCreated} · นำเข้า/อัปเดต IP ${d.addressesUpserted} · ผิดพลาด ${d.errors.length}`);
    if (d.errors.length > 0) setError(d.errors.slice(0, 5).map((e) => `บรรทัด ${e.line}: ${e.message}`).join(" · "));
    setCsv("");
    router.refresh();
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setCsv(await file.text());
  }

  async function scanConflicts() {
    const res = await call("/api/v1/ipam/scan", "POST");
    if (!res) return;
    const d = res.data as {
      devicesChecked: number;
      outside: unknown[];
      created: unknown[];
      mismatch: unknown[];
      duplicates: unknown[];
    };
    setScanSummary(
      `ตรวจ ${d.devicesChecked} อุปกรณ์ · นอก Subnet ${d.outside.length} · สร้าง IP ${d.created.length} · ผูกผิด ${d.mismatch.length} · ซ้ำ ${d.duplicates.length}`,
    );
    await loadDetail(selected);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <form onSubmit={createSubnet} className="card p-4">
          <h2 className="text-sm font-semibold">สร้าง Subnet / VLAN</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-5">
            <input className="mono rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="CIDR" aria-label="CIDR" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อ เช่น VLAN USERS" aria-label="ชื่อ Subnet" />
            <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={vlanId} onChange={(e) => setVlanId(e.target.value)} placeholder="VLAN ID" aria-label="VLAN ID" />
            <input className="mono rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={gateway} onChange={(e) => setGateway(e.target.value)} placeholder="Gateway" aria-label="Gateway" />
            <button disabled={busy || !name.trim() || !cidr.trim()} className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">สร้าง</button>
          </div>
          <input className="mt-2 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="วัตถุประสงค์ (ไม่บังคับ)" aria-label="วัตถุประสงค์" />
        </form>
      ) : null}

      {canWrite ? (
        <div className="card p-4">
          <h2 className="text-sm font-semibold">นำเข้า / ส่งออก CSV / ตรวจสอบ</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button disabled={busy} className="rounded-md border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-800 disabled:opacity-50" onClick={scanConflicts}>
              ตรวจความขัดแย้ง
            </button>
            <a className="rounded-md border border-gray-300 px-3 py-1.5 text-xs hover:bg-gray-50" href="/api/v1/ipam/export">
              ส่งออก CSV
            </a>
          </div>
          <p className="mt-1 text-[11px] text-gray-500">
            รูปแบบ: <span className="mono">type,cidr,name,vlanId,gateway,ip,status,deviceName,note</span> — type = subnet/address
          </p>
          <input type="file" accept=".csv,text/csv" className="mt-2 text-xs" onChange={(e) => void readFile(e.target.files?.[0])} />
          <textarea className="mono mt-2 w-full rounded-md border border-gray-300 px-2 py-1.5 text-xs" rows={3} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="วาง CSV ที่นี่" />
          <button disabled={busy || !csv.trim()} className="mt-2 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" onClick={importCsv}>
            นำเข้า
          </button>
          {importSummary ? <div className="mt-2 text-[11px] text-gray-700">{importSummary}</div> : null}
          {scanSummary ? <div className="mt-1 text-[11px] text-gray-700">{scanSummary}</div> : null}
        </div>
      ) : null}

      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="space-y-2">
          {subnets.length === 0 ? <div className="card p-4 text-sm text-gray-500">ยังไม่มี Subnet</div> : null}
          {subnets.map((s) => {
            const cap = capacity(s.cidr);
            const pct = cap > 0 ? Math.min(100, Math.round((s.usedAddresses / cap) * 100)) : 0;
            return (
              <button
                key={s.id}
                onClick={() => setSelected(s.id)}
                className={`card w-full p-3 text-left ${selected === s.id ? "ring-2 ring-teal-600" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-sm font-semibold">{s.cidr}</span>
                  <span className="text-[10px] text-gray-500">VLAN {s.vlanId ?? "—"}</span>
                </div>
                <div className="text-xs text-gray-600">{s.name}</div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-gray-100">
                  <div className="h-1.5 rounded-full bg-teal-600" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1 text-[10px] text-gray-500">ใช้ {s.usedAddresses}/{cap} · {pct}%</div>
              </button>
            );
          })}
        </div>

        <div className="card p-4 lg:col-span-2">
          {!detail ? (
            <div className="text-sm text-gray-500">เลือก Subnet เพื่อดูรายการ IP</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="mono text-sm font-semibold">{detail.cidr}</div>
                  <div className="text-[11px] text-gray-500">
                    {detail.name} · Gateway {detail.gateway ?? "—"} · {detail.purpose ?? "ไม่มีวัตถุประสงค์"}
                  </div>
                </div>
                <span className="text-[11px] text-gray-500">IP ที่บันทึก {detail.addresses.length} รายการ</span>
              </div>

              {canWrite ? (
                <form onSubmit={addAddress} className="mt-3 flex flex-wrap items-end gap-2">
                  <input className="mono w-36 rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="IP" aria-label="IP" />
                  <select className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={ipStatus} onChange={(e) => setIpStatus(e.target.value)} aria-label="สถานะ IP">
                    <option value="used">ใช้งาน</option>
                    <option value="reserved">สงวน</option>
                    <option value="free">ว่าง</option>
                  </select>
                  <select className="max-w-44 rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={deviceId} onChange={(e) => setDeviceId(e.target.value)} aria-label="อุปกรณ์">
                    <option value="">— ไม่ผูกอุปกรณ์ —</option>
                    {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <input className="min-w-32 flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ" aria-label="หมายเหตุ" />
                  <button disabled={busy || !ip.trim()} className="rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">เพิ่ม IP</button>
                </form>
              ) : null}

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500">
                      <th className="px-2 py-1.5">IP</th>
                      <th className="px-2 py-1.5">สถานะ</th>
                      <th className="px-2 py-1.5">อุปกรณ์</th>
                      <th className="px-2 py-1.5">หมายเหตุ</th>
                      <th className="px-2 py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.addresses.length === 0 ? (
                      <tr><td colSpan={5} className="px-2 py-4 text-center text-xs text-gray-400">ยังไม่มี IP</td></tr>
                    ) : (
                      detail.addresses.map((a) => (
                        <tr key={a.id} className="border-b border-gray-100 last:border-0">
                          <td className="mono px-2 py-1.5 text-xs">{a.ip}</td>
                          <td className="px-2 py-1.5"><span className={`rounded-full border px-2 py-0.5 text-[10px] ${STATUS_CLASS[a.status] ?? ""}`}>{STATUS_TH[a.status] ?? a.status}</span></td>
                          <td className="px-2 py-1.5 text-xs">{a.device?.name ?? "—"}</td>
                          <td className="px-2 py-1.5 text-xs text-gray-600">{a.note ?? "—"}</td>
                          <td className="px-2 py-1.5 text-right">
                            {canWrite ? <button disabled={busy} className="text-[11px] text-red-700 disabled:opacity-50" onClick={() => removeAddress(a.id)}>ลบ</button> : null}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
