"use client";

import { useState } from "react";

type Diff = {
  summary: { nodesAdded: number; nodesRemoved: number; linksAdded: number; linksRemoved: number };
  nodes: { added: Array<{ id: string; label: string | null }>; removed: Array<{ id: string; label: string | null }> };
  links: { added: Array<{ id: string; sourceDeviceId: string | null; targetDeviceId: string | null }>; removed: Array<{ id: string; sourceDeviceId: string | null; targetDeviceId: string | null }> };
};

export function SnapshotDiffDialog({ snapshotId, againstId }: { snapshotId: string; againstId: string | null }) {
  const [open, setOpen] = useState(false);
  const [diff, setDiff] = useState<Diff | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function show() {
    if (!againstId) return;
    setOpen(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/topology/snapshots/${snapshotId}/diff?against=${againstId}`);
      const body = (await res.json().catch(() => null)) as { data?: Diff; title?: string } | null;
      if (!res.ok) {
        setError(body?.title ?? "โหลด diff ไม่สำเร็จ");
        return;
      }
      setDiff(body?.data ?? null);
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    }
  }

  return (
    <>
      <button
        disabled={!againstId}
        onClick={show}
        className="rounded border border-teal-300 px-1.5 py-0.5 text-[10px] text-teal-800 disabled:opacity-40"
      >
        ดู diff
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Snapshot Diff</h2>
              <button onClick={() => setOpen(false)} className="text-xs text-gray-500">ปิด</button>
            </div>
            {error ? <div className="mt-2 text-xs text-red-800">{error}</div> : null}
            {!diff && !error ? <div className="mt-3 text-xs text-gray-500">กำลังโหลด…</div> : null}
            {diff ? (
              <div className="mt-3 space-y-2 text-[11px]">
                <div className="grid grid-cols-2 gap-1">
                  <div>Nodes เพิ่ม: <b>{diff.summary.nodesAdded}</b></div>
                  <div>Nodes ลบ: <b>{diff.summary.nodesRemoved}</b></div>
                  <div>Links เพิ่ม: <b>{diff.summary.linksAdded}</b></div>
                  <div>Links ลบ: <b>{diff.summary.linksRemoved}</b></div>
                </div>
                {[...diff.nodes.added.map((n) => `+ ${n.label ?? n.id}`), ...diff.nodes.removed.map((n) => `− ${n.label ?? n.id}`)].length > 0 ? (
                  <div>
                    <div className="font-semibold text-gray-600">Nodes</div>
                    <ul className="max-h-28 overflow-y-auto">
                      {diff.nodes.added.map((n) => <li key={n.id} className="text-green-700">+ {n.label ?? n.id}</li>)}
                      {diff.nodes.removed.map((n) => <li key={n.id} className="text-red-700">− {n.label ?? n.id}</li>)}
                    </ul>
                  </div>
                ) : null}
                {diff.summary.linksAdded + diff.summary.linksRemoved > 0 ? (
                  <div>
                    <div className="font-semibold text-gray-600">Links</div>
                    <ul className="max-h-24 overflow-y-auto text-gray-700">
                      {diff.links.added.map((l) => <li key={l.id} className="text-green-700">+ {l.sourceDeviceId?.slice(0, 8)} → {l.targetDeviceId?.slice(0, 8)}</li>)}
                      {diff.links.removed.map((l) => <li key={l.id} className="text-red-700">− {l.sourceDeviceId?.slice(0, 8)} → {l.targetDeviceId?.slice(0, 8)}</li>)}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
