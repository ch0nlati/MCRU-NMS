"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";

export type GpsPoint = {
  id: string;
  deviceName: string;
  deviceType: string;
  deviceTypeName: string;
  ipAddress: string;
  status: string;
  statusName: string;
  location: string | null;
  latitude: number;
  longitude: number;
  updatedAt: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function googleMapsUrl(point: GpsPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`;
}

export function EquipmentMap({ points }: { points: GpsPoint[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const markersRef = useRef<Map<string, Leaflet.Marker>>(new Map());
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(points[0]?.id ?? null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return points;
    return points.filter((p) =>
      [p.deviceName, p.ipAddress, p.deviceTypeName, p.location ?? "", p.statusName]
        .some((v) => v.toLowerCase().includes(q)),
    );
  }, [points, query]);

  const selected = points.find((p) => p.id === selectedId) ?? points[0] ?? null;

  useEffect(() => {
    let disposed = false;
    let map: Leaflet.Map | null = null;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !containerRef.current || mapRef.current) return;
      map = L.map(containerRef.current, { zoomControl: true, scrollWheelZoom: true });
      mapRef.current = map;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);
      if (points.length > 0) {
        map.fitBounds(L.latLngBounds(points.map((p) => [p.latitude, p.longitude] as [number, number])), {
          padding: [50, 50],
          maxZoom: 17,
        });
      } else {
        map.setView([13.7563, 100.5018], 12);
      }
      setReady(true);
    })();
    return () => {
      disposed = true;
      markersRef.current.clear();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    let cancelled = false;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !mapRef.current) return;
      const map = mapRef.current;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current.clear();
      const bounds: Leaflet.LatLngBounds = L.latLngBounds([]);
      for (const p of points) {
        const marker = L.marker([p.latitude, p.longitude]).addTo(map);
        bounds.extend(marker.getLatLng());
        const popup = document.createElement("div");
        popup.style.minWidth = "220px";
        popup.innerHTML = [
          `<div style="font-weight:700;font-size:13px">${escapeHtml(p.deviceName)}</div>`,
          `<div style="font-size:11px;color:#64748b">${escapeHtml(p.deviceTypeName)} · ${escapeHtml(p.statusName)}</div>`,
          `<div style="font-size:11px;margin-top:4px">IP: ${escapeHtml(p.ipAddress)}</div>`,
          p.location ? `<div style="font-size:11px;color:#64748b">สถานที่: ${escapeHtml(p.location)}</div>` : "",
          `<div style="font-size:11px;font-family:monospace;margin-top:4px">${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}</div>`,
          `<a href="${googleMapsUrl(p)}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#0f766e">เปิดใน Google Maps →</a>`,
        ].join("");
        marker.bindPopup(popup);
        marker.on("click", () => setSelectedId(p.id));
        markersRef.current.set(p.id, marker);
      }
      if (points.length > 0 && bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 17 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, points]);

  useEffect(() => {
    if (!ready || !selectedId || !mapRef.current) return;
    const marker = markersRef.current.get(selectedId);
    if (!marker) return;
    mapRef.current.flyTo(marker.getLatLng(), Math.max(mapRef.current.getZoom(), 16), { duration: 0.6 });
    marker.openPopup();
  }, [ready, selectedId]);

  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <aside className="card flex max-h-[620px] flex-col p-3">
        <div className="text-sm font-semibold">อุปกรณ์ที่มีพิกัด GPS</div>
        <div className="mt-1 text-[11px] text-gray-500">พบ {points.length} อุปกรณ์</div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาชื่ออุปกรณ์, IP, สถานที่"
          className="mt-3 w-full rounded-md border border-gray-300 px-2 py-1.5 text-xs"
        />
        <div className="mt-3 space-y-1 overflow-y-auto">
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`block w-full rounded-md border px-2.5 py-2 text-left ${selectedId === p.id ? "border-teal-600 bg-teal-50" : "border-gray-200 hover:bg-gray-50"}`}
            >
              <div className="mono text-xs font-semibold text-teal-900">{p.deviceName}</div>
              <div className="text-[11px] text-gray-600">{p.deviceTypeName} · {p.ipAddress}</div>
              <div className="mono text-[10px] text-gray-500">{p.latitude.toFixed(6)}, {p.longitude.toFixed(6)}</div>
              {p.location ? <div className="text-[10px] text-gray-400">{p.location}</div> : null}
            </button>
          ))}
          {filtered.length === 0 ? <div className="py-6 text-center text-xs text-gray-500">ไม่พบอุปกรณ์</div> : null}
        </div>
      </aside>

      <section className="min-w-0">
        <div className="card overflow-hidden p-0">
          <div ref={containerRef} className="h-[520px] w-full bg-slate-100" aria-label="แผนที่อุปกรณ์ GPS" />
        </div>
        {selected ? (
          <div className="card mt-3 flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
            <div>
              <div className="font-semibold text-teal-900">{selected.deviceName}</div>
              <div className="text-gray-600">{selected.deviceTypeName} · {selected.ipAddress} · {selected.statusName}</div>
              <div className="mt-1 text-gray-500">
                {selected.location ? `${selected.location} · ` : ""}
                <span className="mono">{selected.latitude.toFixed(6)}, {selected.longitude.toFixed(6)}</span>
              </div>
            </div>
            <a
              href={googleMapsUrl(selected)}
              target="_blank"
              rel="noreferrer"
              className="rounded-md bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900"
            >
              เปิดใน Google Maps →
            </a>
          </div>
        ) : null}
      </section>
    </div>
  );
}
