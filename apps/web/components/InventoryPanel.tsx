"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Lookup = { id: string; code: string; nameTh: string };
type Location = { id: string; name: string };
type Equipment = {
  id: string;
  deviceName: string;
  deviceType: string;
  deviceTypeName: string;
  ipAddress: string;
  status: string;
  statusName: string;
  source: string;
  sourceName: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  model: string | null;
  serialNumber: string | null;
  firmwareVersion: string | null;
  vlanId: number | null;
  portInfo: string | null;
  version: number;
  updatedAt: string;
  isDemo: boolean;
};
type ListResponse = { data: Equipment[]; meta: { total: number; page: number; pageSize: number; totalPages: number } };
type Stats = {
  total: number;
  switches: number;
  firewalls: number;
  accessPoints: number;
  servers: number;
  verified: number;
  pending: number;
  simulated: number;
};

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

const emptyForm = {
  deviceName: "",
  deviceType: "core_switch",
  ipAddress: "",
  status: "manual",
  source: "manual",
  location: "",
  latitude: "",
  longitude: "",
  description: "",
  model: "",
  serialNumber: "",
  firmwareVersion: "",
  vlanId: "",
  portInfo: "",
};

export function InventoryPanel({
  initial,
  initialStats,
  types,
  statuses,
  sources,
  locations,
  canWrite,
  canDelete,
}: {
  initial: ListResponse;
  initialStats: Stats;
  types: Lookup[];
  statuses: Lookup[];
  sources: Lookup[];
  locations: Location[];
  canWrite: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initial.data);
  const [meta, setMeta] = useState(initial.meta);
  const [stats, setStats] = useState(initialStats);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [location, setLocation] = useState("");
  const [sortBy, setSortBy] = useState("updatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Equipment | null>(null);
  const [detail, setDetail] = useState<Equipment | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const query = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: "20", sortBy, sortDir });
    if (q.trim()) p.set("q", q.trim());
    if (type) p.set("type", type);
    if (status) p.set("status", status);
    if (source) p.set("source", source);
    if (location.trim()) p.set("location", location.trim());
    return p;
  }, [page, sortBy, sortDir, q, type, status, source, location]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/equipment?${query.toString()}`);
      if (!res.ok) {
        setError(`โหลดข้อมูลไม่สำเร็จ (${res.status})`);
        return;
      }
      const body = (await res.json()) as ListResponse;
      setRows(body.data);
      setMeta(body.meta);
      setSelected(new Set());
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  async function refreshStats() {
    const res = await fetch("/api/equipment/statistics");
    if (res.ok) setStats((await res.json()).data as Stats);
  }

  async function call(path: string, method: string, body?: unknown) {
    setError(null);
    setNotice(null);
    const res = await fetch(path, {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), "x-csrf-token": getCookie("nms_csrf") },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => null)) as { title?: string; data?: unknown; errors?: Array<{ row: number; message: string }> } | null;
    if (!res.ok) {
      setError(json?.title ?? `ดำเนินการไม่สำเร็จ (${res.status})`);
      return null;
    }
    return json;
  }

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setFormOpen(true);
  }

  async function openEdit(row: Equipment) {
    setError(null);
    const res = await fetch(`/api/equipment/${row.id}`);
    const body = (await res.json().catch(() => null)) as { data?: Equipment } | null;
    if (!res.ok || !body?.data) {
      setError("โหลดข้อมูลอุปกรณ์ไม่สำเร็จ");
      return;
    }
    const d = body.data;
    setEditing(d);
    setForm({
      deviceName: d.deviceName,
      deviceType: d.deviceType,
      ipAddress: d.ipAddress,
      status: d.status,
      source: d.source,
      location: d.location ?? "",
      latitude: d.latitude !== null ? String(d.latitude) : "",
      longitude: d.longitude !== null ? String(d.longitude) : "",
      description: d.description ?? "",
      model: d.model ?? "",
      serialNumber: d.serialNumber ?? "",
      firmwareVersion: d.firmwareVersion ?? "",
      vlanId: d.vlanId ? String(d.vlanId) : "",
      portInfo: d.portInfo ?? "",
    });
    setFormOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
      vlanId: form.vlanId ? Number(form.vlanId) : undefined,
      ...(editing ? { version: editing.version } : {}),
    };
    const result = editing
      ? await call(`/api/equipment/${editing.id}`, "PUT", payload)
      : await call("/api/equipment", "POST", payload);
    setSaving(false);
    if (!result) return;
    setFormOpen(false);
    setEditing(null);
    setNotice("บันทึกข้อมูลแล้ว");
    await refreshStats();
    await load();
    router.refresh();
  }

  async function remove(row: Equipment) {
    if (!confirm(`ลบอุปกรณ์ ${row.deviceName}? (Soft delete)`)) return;
    const res = await call(`/api/equipment/${row.id}`, "DELETE");
    if (!res) return;
    setNotice("ลบข้อมูลแล้ว");
    await refreshStats();
    await load();
    router.refresh();
  }

  async function bulkVerify() {
    if (selected.size === 0) return;
    if (!confirm(`ยืนยันอุปกรณ์ ${selected.size} รายการหรือไม่?`)) return;
    const result = await call("/api/equipment/bulk-verify", "POST", { ids: [...selected] });
    if (!result) return;
    const d = result.data as { verified: number };
    setNotice(`ยืนยันแล้ว ${d.verified} รายการ`);
    await refreshStats();
    await load();
    router.refresh();
  }

  function toggleAll() {
    if (selected.size === rows.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(rows.map((r) => r.id)));
    }
  }

  async function importFile(file: File | undefined) {    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("read failed"));
        reader.readAsDataURL(file);
      });
      const result = await call("/api/equipment/import", "POST", {
        filename: file.name,
        contentBase64: base64.split(",")[1] ?? "",
        csv: file.name.toLowerCase().endsWith(".csv") ? await file.text() : undefined,
      });
      if (!result) return;
      const d = result.data as { created: number; errors: Array<{ row: number; message: string }> };
      setNotice(`นำเข้า ${d.created} รายการ${d.errors.length ? ` · ผิดพลาด ${d.errors.length}` : ""}`);
      if (d.errors.length) setError(d.errors.slice(0, 5).map((x) => `แถว ${x.row}: ${x.message}`).join(" · "));
      await refreshStats();
      await load();
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง GPS");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setForm((prev) => ({ ...prev, latitude: pos.coords.latitude.toFixed(7), longitude: pos.coords.longitude.toFixed(7) })),
      () => setError("อ่านตำแหน่ง GPS ไม่ได้ — กรุณากรอก latitude/longitude ด้วยตนเอง"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const activeFilters = q || type || status || source || location;
  const cards: Array<[string, number, string]> = [
    ["อุปกรณ์ทั้งหมด", stats.total, "text-slate-900"],
    ["สวิตช์", stats.switches, "text-teal-700"],
    ["Firewall", stats.firewalls, "text-red-700"],
    ["Access Point", stats.accessPoints, "text-indigo-700"],
    ["Server", stats.servers, "text-sky-700"],
    ["ยืนยันแล้ว", stats.verified, "text-emerald-700"],
    ["รอตรวจสอบ", stats.pending, "text-amber-700"],
    ["ข้อมูลจำลอง", stats.simulated, "text-violet-700"],
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value, color]) => (
          <div key={label} className="card p-4">
            <div className="text-[11px] text-gray-500">{label}</div>
            <div className={`mt-1 text-2xl font-bold ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] text-gray-600">
            ค้นหา
            <input className="mt-1 block w-56 rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ชื่ออุปกรณ์ หรือ IP" />
          </label>
          <select aria-label="ประเภท" className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">ทุกประเภท</option>
            {types.map((t) => <option key={t.id} value={t.code}>{t.nameTh}</option>)}
          </select>
          <select aria-label="สถานะ" className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">ทุกสถานะ</option>
            {statuses.map((s) => <option key={s.id} value={s.code}>{s.nameTh}</option>)}
          </select>
          <select aria-label="แหล่งข้อมูล" className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}>
            <option value="">ทุกแหล่งข้อมูล</option>
            {sources.map((s) => <option key={s.id} value={s.code}>{s.nameTh}</option>)}
          </select>
          <input aria-label="ตำแหน่ง" className="w-44 rounded-md border border-gray-300 px-2 py-1.5 text-xs" value={location} onChange={(e) => { setLocation(e.target.value); setPage(1); }} placeholder="ตำแหน่ง" />
          {canWrite ? <button type="button" className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white" onClick={openCreate}>+ เพิ่มอุปกรณ์</button> : null}
          {canWrite ? (
            <button
              type="button"
              className="rounded-md border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:opacity-40"
              disabled={selected.size === 0 || loading}
              onClick={() => void bulkVerify()}
            >
              ยืนยันที่เลือก ({selected.size})
            </button>
          ) : null}
          <a className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" href={`/api/equipment/export?format=csv&${query.toString()}`}>CSV</a>
          <a className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" href={`/api/equipment/export?format=xlsx&${query.toString()}`}>Excel</a>
          <a className="rounded-md border border-gray-300 px-2 py-1.5 text-xs" href={`/api/equipment/export?format=pdf&${query.toString()}`}>PDF</a>
          {canWrite ? (
            <label className="cursor-pointer rounded-md border border-teal-700 px-2 py-1.5 text-xs font-semibold text-teal-800">
              นำเข้า
              <input type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => void importFile(e.target.files?.[0])} />
            </label>
          ) : null}
        </div>
        <div className="mt-2 text-[11px] text-gray-500">
          {loading ? "กำลังโหลด…" : `แสดง ${rows.length} จาก ${meta.total} รายการ`}
          {activeFilters ? <button type="button" className="ml-2 text-teal-700 underline" onClick={() => { setQ(""); setType(""); setStatus(""); setSource(""); setLocation(""); setPage(1); }}>ล้างตัวกรอง</button> : null}
        </div>
        {error ? <div className="mt-2 rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</div> : null}
        {notice ? <div className="mt-2 rounded-md bg-emerald-50 p-2 text-xs text-emerald-800">{notice}</div> : null}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] text-gray-500">
              <th className="px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="เลือกทั้งหมดในหน้านี้"
                  checked={rows.length > 0 && selected.size === rows.length}
                  onChange={toggleAll}
                />
              </th>
              <th className="px-3 py-2">#</th>
              {[["name", "ชื่ออุปกรณ์"], ["type", "ประเภท"], ["ip", "IP Address"], ["status", "สถานะ"], ["source", "แหล่งข้อมูล"], ["gps", "ตำแหน่ง GPS"], ["updatedAt", "ปรับปรุงล่าสุด"]].map(([key, label]) => (
                <th key={key} className="px-3 py-2">
                  <button type="button" className="hover:text-teal-700" onClick={() => { setSortBy(key); setSortDir(sortBy === key && sortDir === "asc" ? "desc" : "asc"); }}>
                    {label}{sortBy === key ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              ))}
              <th className="px-3 py-2">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={row.id} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={`เลือก ${row.deviceName}`}
                    checked={selected.has(row.id)}
                    onChange={() => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(row.id)) next.delete(row.id);
                        else next.add(row.id);
                        return next;
                      });
                    }}
                  />
                </td>
                <td className="px-3 py-2 text-xs text-gray-400">{(meta.page - 1) * meta.pageSize + idx + 1}</td>
                <td className="px-3 py-2 font-medium">
                  <span className="mono">{row.deviceName}</span>
                  {row.isDemo ? <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] text-violet-700">Demo</span> : null}
                </td>
                <td className="px-3 py-2 text-xs">{row.deviceTypeName}</td>
                <td className="mono px-3 py-2 text-xs">{row.ipAddress}</td>
                <td className="px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-[10px] ${row.status === "verified" ? "bg-emerald-100 text-emerald-800" : row.status === "pending" ? "bg-amber-100 text-amber-800" : row.status === "rejected" ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-700"}`}>{row.statusName}</span></td>
                <td className="px-3 py-2 text-xs">{row.sourceName}</td>
                <td className="px-3 py-2 text-xs">
                  {row.latitude !== null && row.longitude !== null ? (
                    <a
                      href={`https://www.google.com/maps?q=${row.latitude},${row.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono text-teal-800 hover:underline"
                      title="เปิดใน Google Maps"
                    >
                      {row.latitude.toFixed(6)}, {row.longitude.toFixed(6)}
                    </a>
                  ) : canWrite ? (
                    <button type="button" className="rounded border border-teal-300 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100" onClick={() => void openEdit(row)}>
                      ระบุตำแหน่ง GPS
                    </button>
                  ) : (
                    <span className="text-gray-400">ยังไม่ระบุ</span>
                  )}
                  {row.location ? <div className="mt-0.5 text-[10px] text-gray-400">{row.location}</div> : null}
                </td>
                <td className="px-3 py-2 text-xs text-gray-500">{new Date(row.updatedAt).toLocaleString("th-TH")}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    <button type="button" className="rounded border border-gray-300 px-2 py-0.5 text-[11px]" onClick={() => setDetail(row)}>ดู</button>
                    {canWrite ? <button type="button" className="rounded border border-teal-700 px-2 py-0.5 text-[11px] text-teal-800" onClick={() => void openEdit(row)}>แก้ไข</button> : null}
                    {canDelete ? <button type="button" className="rounded border border-red-300 px-2 py-0.5 text-[11px] text-red-700" onClick={() => void remove(row)}>ลบ</button> : null}
                  </div>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-sm text-gray-500">ไม่พบข้อมูลอุปกรณ์</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-gray-600">
        <span>หน้า {meta.page} / {Math.max(1, meta.totalPages)}</span>
        <div className="flex gap-2">
          <button type="button" className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40" disabled={meta.page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>ก่อนหน้า</button>
          <button type="button" className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40" disabled={meta.page >= meta.totalPages || loading} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
        </div>
      </div>

      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="ฟอร์มอุปกรณ์">
          <form onSubmit={save} className="mt-10 w-full max-w-2xl rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{editing ? "แก้ไขอุปกรณ์" : "เพิ่มอุปกรณ์"}</h2>
              <button type="button" className="text-xs text-gray-500" onClick={() => setFormOpen(false)}>ปิด</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-gray-700">ชื่ออุปกรณ์<input required maxLength={150} className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.deviceName} onChange={(e) => setForm({ ...form, deviceName: e.target.value })} /></label>
              <label className="text-xs text-gray-700">ประเภท<select className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.deviceType} onChange={(e) => setForm({ ...form, deviceType: e.target.value })}>{types.map((t) => <option key={t.id} value={t.code}>{t.nameTh}</option>)}</select></label>
              <label className="text-xs text-gray-700">IP Address (IPv4/IPv6)<input required className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} /></label>
              <label className="text-xs text-gray-700">สถานะ<select className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{statuses.map((s) => <option key={s.id} value={s.code}>{s.nameTh}</option>)}</select></label>
              <label className="text-xs text-gray-700">แหล่งข้อมูล<select className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>{sources.map((s) => <option key={s.id} value={s.code}>{s.nameTh}</option>)}</select></label>
              <label className="text-xs text-gray-700">ตำแหน่ง GPS — Latitude<input inputMode="decimal" className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} placeholder="เช่น 13.756331" /></label>
              <label className="text-xs text-gray-700">ตำแหน่ง GPS — Longitude<input inputMode="decimal" className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} placeholder="เช่น 100.501765" /></label>
              <div className="sm:col-span-2 -mt-1 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                <button type="button" className="rounded border border-teal-300 bg-teal-50 px-2 py-1 font-medium text-teal-800 hover:bg-teal-100" onClick={useCurrentLocation}>ใช้ตำแหน่งปัจจุบันจากเบราว์เซอร์</button>
                <span>หรือกรอกพิกัดเอง (WGS84) — ต้องระบุทั้ง latitude และ longitude</span>
              </div>
              <label className="text-xs text-gray-700 sm:col-span-2">สถานที่ / อาคาร (ไม่บังคับ)<input list="inventory-locations" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="เช่น อาคาร 1 ชั้น 2" /><datalist id="inventory-locations">{locations.map((l) => <option key={l.id} value={l.name} />)}</datalist></label>
              <label className="text-xs text-gray-700">รุ่น<input className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></label>
              <label className="text-xs text-gray-700">Serial<input className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></label>
              <label className="text-xs text-gray-700">Firmware<input className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.firmwareVersion} onChange={(e) => setForm({ ...form, firmwareVersion: e.target.value })} /></label>
              <label className="text-xs text-gray-700">VLAN ID<input type="number" min="1" max="4094" className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.vlanId} onChange={(e) => setForm({ ...form, vlanId: e.target.value })} /></label>
              <label className="text-xs text-gray-700 sm:col-span-2">รายละเอียด<textarea rows={2} className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              <label className="text-xs text-gray-700 sm:col-span-2">พอร์ตเชื่อมต่อสำคัญ<textarea rows={2} className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={form.portInfo} onChange={(e) => setForm({ ...form, portInfo: e.target.value })} /></label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-md border border-gray-300 px-3 py-1.5 text-xs" onClick={() => setFormOpen(false)} disabled={saving}>ยกเลิก</button>
              <button type="submit" className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" disabled={saving}>{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
            </div>
          </form>
        </div>
      ) : null}

      {detail ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="รายละเอียดอุปกรณ์">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="mono text-base font-semibold">{detail.deviceName}</h2>
                <p className="text-xs text-gray-500">{detail.deviceTypeName} · {detail.ipAddress}</p>
              </div>
              <button type="button" className="text-xs text-gray-500" onClick={() => setDetail(null)}>ปิด</button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <dt className="text-gray-500">สถานะ</dt><dd>{detail.statusName}</dd>
              <dt className="text-gray-500">แหล่งข้อมูล</dt><dd>{detail.sourceName}{detail.isDemo ? " (Demo)" : ""}</dd>
              <dt className="text-gray-500">ตำแหน่ง GPS</dt>
              <dd>
                {detail.latitude !== null && detail.longitude !== null ? (
                  <a className="mono text-teal-800 hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`}>
                    {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                  </a>
                ) : "ยังไม่ระบุ"}
              </dd>
              <dt className="text-gray-500">สถานที่ / อาคาร</dt><dd>{detail.location ?? "—"}</dd>
              <dt className="text-gray-500">รุ่น</dt><dd>{detail.model ?? "—"}</dd>
              <dt className="text-gray-500">Serial</dt><dd className="mono">{detail.serialNumber ?? "—"}</dd>
              <dt className="text-gray-500">Firmware</dt><dd>{detail.firmwareVersion ?? "—"}</dd>
              <dt className="text-gray-500">VLAN</dt><dd>{detail.vlanId ?? "—"}</dd>
              <dt className="text-gray-500">ปรับปรุงล่าสุด</dt><dd>{new Date(detail.updatedAt).toLocaleString("th-TH")}</dd>
              <dt className="col-span-2 text-gray-500">รายละเอียด</dt><dd className="col-span-2">{detail.description ?? "—"}</dd>
              <dt className="col-span-2 text-gray-500">พอร์ตเชื่อมต่อ</dt><dd className="col-span-2 whitespace-pre-wrap">{detail.portInfo ?? "—"}</dd>
            </dl>
          </div>
        </div>
      ) : null}
    </div>
  );
}
