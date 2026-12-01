"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  NodeResizer,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import type { DiagramGraph, DiagramSummary } from "@/lib/api";
import dagre from "@dagrejs/dagre";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

type FlowNodeData = {
  label: string;
  kind: string;
  width: number;
  height: number;
  deviceId?: string;
  deviceIp?: string;
};
type FlowNode = Node<FlowNodeData, "diagram" | "group">;
type EquipmentOption = {
  id: string;
  deviceName: string;
  ipAddress: string;
  deviceType: string;
  deviceTypeName: string;
};

const KIND_COLOR: Record<string, string> = {
  router: "#0e7490",
  switch: "#0f766e",
  firewall: "#b91c1c",
  server: "#4338ca",
  cloud: "#0369a1",
  internet: "#7c3aed",
  user: "#475569",
  storage: "#a16207",
  other: "#64748b",
};

const KIND_LABEL: Record<string, string> = {
  router: "Router",
  switch: "Switch",
  firewall: "Firewall",
  server: "Server",
  cloud: "Cloud",
  internet: "Internet",
  user: "User",
  storage: "Storage",
  group: "Group",
  other: "Other",
};

function kindFromEquipment(type: string): string {
  if (type.includes("switch")) return "switch";
  if (type === "firewall") return "firewall";
  if (type === "router") return "router";
  if (type === "internet_gateway") return "internet";
  if (type === "server" || type === "load_balancer") return "server";
  if (type === "access_point" || type === "wireless_controller") return "cloud";
  return "other";
}

type ResizeHandler = {
  canWrite: boolean;
  start: (id: string) => void;
  end: (id: string, width: number, height: number) => void;
};
const ResizeContext = createContext<ResizeHandler>({ canWrite: false, start: () => {}, end: () => {} });

function DiagramNodeCard({ id, data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const resize = useContext(ResizeContext);
  const color = KIND_COLOR[d.kind] ?? KIND_COLOR.other;
  return (
    <div
      className={`h-full w-full rounded-lg border-2 bg-white px-3 py-2 shadow-sm dark:bg-slate-900 ${selected ? "ring-2 ring-teal-500 ring-offset-1" : ""}`}
      style={{ borderColor: color }}
    >
      <NodeResizer
        isVisible={selected && resize.canWrite}
        minWidth={120}
        minHeight={50}
        onResizeStart={() => resize.start(id)}
        onResizeEnd={(_, params) => resize.end(id, params.width, params.height)}
        lineClassName="!border-teal-500"
        handleClassName="!bg-teal-600 !border-white"
      />
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-teal-600" />
      <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color }}>{KIND_LABEL[d.kind] ?? d.kind}</div>
      <div className="mono mt-0.5 max-w-full truncate text-xs font-semibold">{d.label}</div>
      {d.deviceIp ? <div className="mono mt-0.5 truncate text-[10px] text-slate-500">{d.deviceIp}</div> : null}
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-teal-600" />
    </div>
  );
}

function GroupNodeCard({ id, data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const resize = useContext(ResizeContext);
  return (
    <div className={`h-full w-full rounded-xl border-2 border-dashed border-slate-400 bg-slate-50/70 ${selected ? "ring-2 ring-teal-500" : ""}`}>
      <NodeResizer
        isVisible={selected && resize.canWrite}
        minWidth={220}
        minHeight={140}
        onResizeStart={() => resize.start(id)}
        onResizeEnd={(_, params) => resize.end(id, params.width, params.height)}
        lineClassName="!border-slate-500"
        handleClassName="!bg-slate-600 !border-white"
      />
      <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d.label}</div>
    </div>
  );
}

const nodeTypes = { diagram: DiagramNodeCard, group: GroupNodeCard };

function toFlowNodes(graph: DiagramGraph): FlowNode[] {
  return [...graph.nodes]
    .sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0))
    .map((n) => {
      const metadata = (n.metadata ?? {}) as { deviceId?: string; deviceIp?: string };
      return {
        id: n.id,
        type: n.kind === "group" ? "group" : "diagram",
        position: { x: n.x, y: n.y },
        data: {
          label: n.label,
          kind: n.kind,
          width: n.width,
          height: n.height,
          ...(metadata.deviceId ? { deviceId: metadata.deviceId } : {}),
          ...(metadata.deviceIp ? { deviceIp: metadata.deviceIp } : {}),
        },
        ...(n.parentId ? { parentId: n.parentId, extent: "parent" as const } : {}),
        style: { width: n.width, height: n.height },
      };
    });
}

function toFlowEdges(graph: DiagramGraph): Edge[] {
  return graph.links.map((l) => ({
    id: l.id,
    source: l.sourceNodeId,
    target: l.targetNodeId,
    label: l.label ?? undefined,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    markerStart: l.direction === "two_way" ? { type: MarkerType.ArrowClosed, width: 16, height: 16 } : undefined,
    data: { kind: l.kind, direction: l.direction },
    style: { stroke: l.kind === "fiber" ? "#0d9488" : "#64748b", strokeWidth: 1.8 },
    labelStyle: { fontSize: 10, fill: "#475569" },
    labelBgStyle: { fill: "#ffffff", fillOpacity: 0.9 },
  }));
}

function cloneGraph(nodes: FlowNode[], edges: Edge[]): { nodes: FlowNode[]; edges: Edge[] } {
  return JSON.parse(JSON.stringify({ nodes, edges })) as { nodes: FlowNode[]; edges: Edge[] };
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildDiagramSvg(nodes: FlowNode[], edges: Edge[]): string {
  const pad = 48;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const absolute = (n: FlowNode) => {
    const parent = n.parentId ? nodeMap.get(n.parentId) : null;
    return { x: n.position.x + (parent?.position.x ?? 0), y: n.position.y + (parent?.position.y ?? 0) };
  };
  const size = (n: FlowNode) => {
    const d = n.data as FlowNodeData;
    return { w: d.width ?? 190, h: d.height ?? 70 };
  };
  const positions = nodes.map((n) => ({ n, ...absolute(n), ...size(n) }));
  const minX = Math.min(...positions.map((p) => p.x), 0) - pad;
  const minY = Math.min(...positions.map((p) => p.y), 0) - pad;
  const maxX = Math.max(...positions.map((p) => p.x + p.w), 190) + pad;
  const maxY = Math.max(...positions.map((p) => p.y + p.h), 70) + pad;
  const width = Math.max(640, maxX - minX);
  const height = Math.max(420, maxY - minY);

  const edgeMarkup = edges.map((e) => {
    const a = nodeMap.get(e.source);
    const b = nodeMap.get(e.target);
    if (!a || !b) return "";
    const pa = absolute(a);
    const pb = absolute(b);
    const sa = size(a);
    const sb = size(b);
    const x1 = pa.x + sa.w;
    const y1 = pa.y + sa.h / 2;
    const x2 = pb.x;
    const y2 = pb.y + sb.h / 2;
    const kind = (e.data as { kind?: string } | undefined)?.kind ?? "ethernet";
    const direction = (e.data as { direction?: string } | undefined)?.direction ?? "one_way";
    const color = kind === "fiber" ? "#0d9488" : kind === "wireless" ? "#0284c7" : "#64748b";
    const label = typeof e.label === "string" ? e.label : "";
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const labelWidth = Math.max(0, label.length * 6.5 + 10);
    return `
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2" marker-end="url(#arrow)" ${direction === "two_way" ? 'marker-start="url(#arrow)"' : ""} />
      ${label ? `<g><rect x="${midX - labelWidth / 2}" y="${midY - 9}" width="${labelWidth}" height="18" rx="3" fill="#ffffff" stroke="#e2e8f0"/><text x="${midX}" y="${midY + 4}" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#475569">${escapeXml(label)}</text></g>` : ""}
    `;
  }).join("");

  const nodeMarkup = nodes.map((n) => {
    const d = n.data as FlowNodeData;
    const p = absolute(n);
    const s = size(n);
    const isGroup = d.kind === "group";
    const color = isGroup ? "#64748b" : (KIND_COLOR[d.kind] ?? KIND_COLOR.other);
    return `
      <g transform="translate(${p.x},${p.y})">
        <rect width="${s.w}" height="${s.h}" rx="${isGroup ? 12 : 8}" fill="${isGroup ? "#f8fafc" : "#ffffff"}" stroke="${color}" stroke-width="${isGroup ? 1.5 : 2}" ${isGroup ? 'stroke-dasharray="8 5"' : ""}/>
        ${isGroup
          ? `<text x="14" y="22" font-family="sans-serif" font-size="10" font-weight="700" fill="#64748b">${escapeXml(d.label.toUpperCase())}</text>`
          : `<text x="14" y="24" font-family="sans-serif" font-size="10" font-weight="700" fill="${color}">${escapeXml((KIND_LABEL[d.kind] ?? d.kind).toUpperCase())}</text>
             <text x="14" y="48" font-family="sans-serif" font-size="14" font-weight="600" fill="#0f172a">${escapeXml(d.label)}</text>`}
      </g>
    `;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569"/>
      </marker>
    </defs>
    <rect width="${width}" height="${height}" fill="#ffffff"/>
    <g transform="translate(${-minX},${-minY})">
      ${nodeMarkup}
      ${edgeMarkup}
    </g>
  </svg>`;
}

async function svgToCanvas(svg: string, scale = 2): Promise<HTMLCanvasElement> {
  const dimensions = /width="(\d+)" height="(\d+)"/.exec(svg);
  const width = Number(dimensions?.[1] ?? 1200);
  const height = Number(dimensions?.[2] ?? 800);
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("แปลงภาพไม่สำเร็จ"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas ไม่พร้อมใช้งาน");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function DiagramWorkspace(props: { initialDiagrams: DiagramSummary[]; canWrite: boolean }) {
  return (
    <ReactFlowProvider>
      <DiagramWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}

function DiagramWorkspaceInner({
  initialDiagrams,
  canWrite,
}: {
  initialDiagrams: DiagramSummary[];
  canWrite: boolean;
}) {
  const [diagrams, setDiagrams] = useState(initialDiagrams);
  const [graph, setGraph] = useState<DiagramGraph | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState("switch");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ nodes: FlowNode[]; edges: Edge[] }>>([]);
  const [future, setFuture] = useState<Array<{ nodes: FlowNode[]; edges: Edge[] }>>([]);
  const [exporting, setExporting] = useState(false);
  const [remoteNotice, setRemoteNotice] = useState<{ actor: string; version: number; action: string } | null>(null);
  const [equipmentOptions, setEquipmentOptions] = useState<EquipmentOption[]>([]);
  const [devicePick, setDevicePick] = useState("");
  const [loadingDevices, setLoadingDevices] = useState(false);
  const flow = useReactFlow();
  const dragBaseRef = useRef<{ nodes: FlowNode[]; edges: Edge[] } | null>(null);
  const editBaseRef = useRef<{ nodes: FlowNode[]; edges: Edge[] } | null>(null);

  const markDirty = useCallback(() => setDirty(true), []);

  useEffect(() => {
    if (!canWrite) return;
    let cancelled = false;
    setLoadingDevices(true);
    fetch("/api/equipment?pageSize=100&sortBy=name&sortDir=asc")
      .then(async (res) => {
        if (!res.ok) throw new Error(`โหลดอุปกรณ์ไม่สำเร็จ (${res.status})`);
        const body = (await res.json()) as { data: EquipmentOption[] };
        if (!cancelled) setEquipmentOptions(body.data ?? []);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "โหลดรายการอุปกรณ์ไม่สำเร็จ");
      })
      .finally(() => {
        if (!cancelled) setLoadingDevices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canWrite]);

  function currentSnapshot() {
    return cloneGraph(nodes, edges);
  }

  function pushHistory(snapshot?: { nodes: FlowNode[]; edges: Edge[] }) {
    setHistory((prev) => [...prev.slice(-49), snapshot ?? currentSnapshot()]);
    setFuture([]);
  }

  function finishEdit() {
    if (!editBaseRef.current) return;
    pushHistory(editBaseRef.current);
    editBaseRef.current = null;
  }

  function undo() {
    if (history.length === 0) return;
    const previous = history[history.length - 1]!;
    setFuture((f) => [currentSnapshot(), ...f].slice(0, 50));
    setHistory((h) => h.slice(0, -1));
    setNodes(previous.nodes);
    setEdges(previous.edges);
    setDirty(true);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
  }

  function redo() {
    if (future.length === 0) return;
    const next = future[0]!;
    setHistory((h) => [...h.slice(-49), currentSnapshot()]);
    setFuture((f) => f.slice(1));
    setNodes(next.nodes);
    setEdges(next.edges);
    setDirty(true);
    setSelectedNodeId(null);
    setSelectedLinkId(null);
  }

  async function api(path: string, method: string, body?: unknown) {
    const res = await fetch(path, {
      method,
      headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = (await res.json().catch(() => null)) as { data?: unknown; title?: string; detail?: string } | null;
    if (!res.ok) throw new Error(payload?.detail || payload?.title || `HTTP ${res.status}`);
    return payload;
  }

  async function load(id: string) {
    if (dirty && !confirm("มีการแก้ไขที่ยังไม่บันทึก — เปลี่ยน diagram หรือไม่?")) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await api(`/api/v1/diagrams/${id}`, "GET");
      const next = payload?.data as DiagramGraph;
      setGraph(next);
      setNodes(toFlowNodes(next));
      setEdges(toFlowEdges(next));
      setDirty(false);
      setHistory([]);
      setFuture([]);
      setSelectedNodeId(null);
      setSelectedLinkId(null);
      setRemoteNotice(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลด diagram ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialDiagrams[0] && !graph) void load(initialDiagrams[0].id);
    // โหลด diagram แรกครั้งเดียว
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!graph?.id) return;
    const es = new EventSource("/api/v1/events/stream");
    es.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as { type?: string; data?: Record<string, unknown> };
        if (event.type !== "diagram.changed" || event.data?.diagramId !== graph.id) return;
        const version = Number(event.data.version ?? 0);
        if (version <= graph.version) return;
        setRemoteNotice({
          actor: String(event.data.actor ?? "ผู้ใช้อื่น"),
          version,
          action: String(event.data.action ?? "update"),
        });
      } catch {
        // ignore non-JSON
      }
    };
    return () => es.close();
  }, [graph?.id, graph?.version]);

  async function createDiagram() {    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const payload = await api("/api/v1/diagrams", "POST", { name: newName.trim() });
      const next = payload?.data as DiagramGraph;
      const summary: DiagramSummary = {
        id: next.id,
        name: next.name,
        description: next.description,
        status: next.status,
        version: next.version,
        nodeCount: 0,
        linkCount: 0,
        updatedAt: new Date().toISOString(),
      };
      setDiagrams((prev) => [summary, ...prev]);
      setGraph(next);
      setNodes([]);
      setEdges([]);
      setDirty(false);
      setHistory([]);
      setFuture([]);
      setSelectedNodeId(null);
      setSelectedLinkId(null);
      setNewName("");
      setMessage("สร้าง diagram แล้ว");
    } catch (e) {
      setError(e instanceof Error ? e.message : "สร้าง diagram ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function removeDiagram() {
    if (!graph || !confirm(`ลบ diagram "${graph.name}" และ node/link ทั้งหมด?`)) return;
    setBusy(true);
    try {
      await api(`/api/v1/diagrams/${graph.id}`, "DELETE");
      setDiagrams((prev) => prev.filter((d) => d.id !== graph.id));
      setGraph(null);
      setNodes([]);
      setEdges([]);
      setDirty(false);
      setHistory([]);
      setFuture([]);
      setSelectedNodeId(null);
      setSelectedLinkId(null);
      setMessage("ลบ diagram แล้ว");
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบ diagram ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function addNode() {
    if (!graph) return;
    finishEdit();
    pushHistory();
    const index = nodes.length + 1;
    const id = crypto.randomUUID();
    setNodes((prev) => [
      ...prev,
      {
        id,
        type: "diagram",
        position: { x: 120 + ((index - 1) % 4) * 260, y: 100 + Math.floor((index - 1) / 4) * 120 },
        data: { label: `Node ${index}`, kind: newKind, width: 190, height: 70 },
        style: { width: 190, height: 70 },
      },
    ]);
    markDirty();
  }

  function addFromDevice() {
    if (!graph) return;
    const device = equipmentOptions.find((d) => d.deviceName === devicePick.trim());
    if (!device) {
      setError("เลือกอุปกรณ์จากรายการก่อน");
      return;
    }
    if (nodes.some((n) => (n.data as FlowNodeData).label === device.deviceName)) {
      setError(`มี node ${device.deviceName} อยู่แล้ว`);
      return;
    }
    finishEdit();
    pushHistory();
    const index = nodes.length + 1;
    const id = crypto.randomUUID();
    setNodes((prev) => [
      ...prev,
      {
        id,
        type: "diagram",
        position: { x: 120 + ((index - 1) % 4) * 260, y: 100 + Math.floor((index - 1) / 4) * 120 },
        data: {
          label: device.deviceName,
          kind: kindFromEquipment(device.deviceType),
          width: 190,
          height: 76,
          deviceId: device.id,
          deviceIp: device.ipAddress,
        },
        style: { width: 190, height: 76 },
      },
    ]);
    setDevicePick("");
    setError(null);
    markDirty();
  }

  const onConnect = useCallback(
    (connection: { source: string | null; target: string | null }) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) {
        setError("ห้ามเชื่อม node กับตัวเอง");
        return;
      }
      const duplicate = edges.some(
        (e) =>
          (e.source === connection.source && e.target === connection.target) ||
          (e.source === connection.target && e.target === connection.source),
      );
      if (duplicate) {
        setError("มี link ระหว่างคู่นี้อยู่แล้ว");
        return;
      }
      setError(null);
      finishEdit();
      pushHistory();
      setEdges((prev) =>
        addEdge(
          {
            id: crypto.randomUUID(),
            source: connection.source!,
            target: connection.target!,
            type: "smoothstep",
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            data: { kind: "ethernet", direction: "one_way" },
            style: { stroke: "#64748b", strokeWidth: 1.8 },
          },
          prev,
        ),
      );
      markDirty();
    },
    [edges, markDirty, setEdges],
  );

  async function save() {
    if (!graph) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await api(`/api/v1/diagrams/${graph.id}/graph`, "PUT", {
        version: graph.version,
        nodes: nodes.map((n) => {
          const d = n.data as FlowNodeData;
          return {
            id: n.id,
            label: d.label,
            kind: d.kind,
            width: d.width,
            height: d.height,
            parentId: n.parentId,
            x: Math.round(n.position.x),
            y: Math.round(n.position.y),
            ...(d.deviceId ? { metadata: { deviceId: d.deviceId, deviceIp: d.deviceIp } } : {}),
          };
        }),
        links: edges.map((e) => ({
          id: e.id,
          sourceNodeId: e.source,
          targetNodeId: e.target,
          label: typeof e.label === "string" ? e.label : undefined,
          kind: (e.data as { kind?: string } | undefined)?.kind ?? "ethernet",
          direction: (e.data as { direction?: string } | undefined)?.direction ?? "one_way",
        })),
      });
      const next = payload?.data as DiagramGraph;
      setGraph(next);
      setNodes(toFlowNodes(next));
      setEdges(toFlowEdges(next));
      setDiagrams((prev) =>
        prev.map((d) =>
          d.id === next.id ? { ...d, version: next.version, nodeCount: next.nodes.length, linkCount: next.links.length, updatedAt: new Date().toISOString() } : d,
        ),
      );
      setDirty(false);
      setHistory([]);
      setFuture([]);
      setRemoteNotice(null);
      setMessage(`บันทึกแล้ว (version ${next.version})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    if (!graph) return;
    setError(null);
    try {
      const payload = await api(`/api/v1/diagrams/${graph.id}/validate`, "GET");
      const data = payload?.data as { valid: boolean; errors: string[] };
      setMessage(data.valid ? "Diagram ถูกต้องตามกฎทั้งหมด" : `พบปัญหา: ${data.errors.join(", ")}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ตรวจสอบไม่สำเร็จ");
    }
  }

  function selectNode(id: string) {
    finishEdit();
    setSelectedNodeId(id);
    setSelectedLinkId(null);
  }

  function selectLink(id: string) {
    finishEdit();
    setSelectedLinkId(id);
    setSelectedNodeId(null);
  }

  function updateNode(patch: Partial<FlowNodeData>) {
    if (!selectedNodeId) return;
    if (!editBaseRef.current) editBaseRef.current = currentSnapshot();
    setNodes((prev) => prev.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...(n.data as FlowNodeData), ...patch } } : n)));
    markDirty();
  }

  function updateLink(patch: { label?: string; kind?: string; direction?: string }) {
    if (!selectedLinkId) return;
    if (!editBaseRef.current) editBaseRef.current = currentSnapshot();
    setEdges((prev) =>
      prev.map((e) => {
        if (e.id !== selectedLinkId) return e;
        const current = (e.data as { kind?: string; direction?: string } | undefined) ?? {};
        const kind = patch.kind ?? current.kind ?? "ethernet";
        const direction = patch.direction ?? current.direction ?? "one_way";
        return {
          ...e,
          label: patch.label !== undefined ? patch.label || undefined : e.label,
          data: { kind, direction },
          markerStart: direction === "two_way" ? { type: MarkerType.ArrowClosed, width: 16, height: 16 } : undefined,
          style: { ...e.style, stroke: kind === "fiber" ? "#0d9488" : kind === "wireless" ? "#0284c7" : "#64748b" },
        };
      }),
    );
    markDirty();
  }

  function deleteSelected() {
    if (!selectedNodeId && !selectedLinkId) return;
    pushHistory();
    if (selectedNodeId) {
      const selected = nodes.find((n) => n.id === selectedNodeId);
      const childIds = selected && (selected.data as FlowNodeData).kind === "group"
        ? new Set(nodes.filter((n) => n.parentId === selectedNodeId).map((n) => n.id))
        : new Set<string>();
      setNodes((prev) => prev.filter((n) => n.id !== selectedNodeId && !childIds.has(n.id)));
      setEdges((prev) => prev.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId && !childIds.has(e.source) && !childIds.has(e.target)));
    } else if (selectedLinkId) {
      setEdges((prev) => prev.filter((e) => e.id !== selectedLinkId));
    }
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setSelectedIds([]);
    markDirty();
  }

  function resizeStart(id: string) {
    finishEdit();
    dragBaseRef.current = currentSnapshot();
    setSelectedNodeId(id);
  }

  function resizeEnd(id: string, width: number, height: number) {
    if (dragBaseRef.current) pushHistory(dragBaseRef.current);
    dragBaseRef.current = null;
    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? {
              ...n,
              data: { ...(n.data as FlowNodeData), width, height },
              style: { ...n.style, width, height },
            }
          : n,
      ),
    );
    markDirty();
  }

  const resizeHandler = { canWrite, start: resizeStart, end: resizeEnd };

  function groupSelected() {
    const chosen = nodes.filter(
      (n) => selectedIds.includes(n.id) && (n.data as FlowNodeData).kind !== "group" && !n.parentId,
    );
    if (chosen.length === 0) {
      setError("เลือก node อย่างน้อย 1 node (Shift+click) ก่อนจัดกลุ่ม");
      return;
    }
    const minX = Math.min(...chosen.map((n) => n.position.x));
    const minY = Math.min(...chosen.map((n) => n.position.y));
    const maxX = Math.max(...chosen.map((n) => n.position.x + (n.data as FlowNodeData).width));
    const maxY = Math.max(...chosen.map((n) => n.position.y + (n.data as FlowNodeData).height));
    const gx = minX - 30;
    const gy = minY - 50;
    const gw = Math.max(260, maxX - minX + 60);
    const gh = Math.max(160, maxY - minY + 80);
    const groupId = crypto.randomUUID();
    const group: FlowNode = {
      id: groupId,
      type: "group",
      position: { x: gx, y: gy },
      data: { label: `Group ${nodes.length + 1}`, kind: "group", width: gw, height: gh },
      style: { width: gw, height: gh },
    };
    const chosenIds = new Set(chosen.map((n) => n.id));
    const next = nodes.map((n) =>
      chosenIds.has(n.id)
        ? {
            ...n,
            parentId: groupId,
            extent: "parent" as const,
            position: { x: n.position.x - gx, y: n.position.y - gy },
          }
        : n,
    );
    finishEdit();
    pushHistory();
    setNodes([group, ...next]);
    setSelectedIds([groupId]);
    setSelectedNodeId(groupId);
    setSelectedLinkId(null);
    markDirty();
  }

  function ungroupSelected() {
    const selected = nodes.find((n) => n.id === selectedNodeId || selectedIds.includes(n.id));
    if (!selected || (selected.data as FlowNodeData).kind !== "group") {
      setError("เลือก group node ก่อน ungroup");
      return;
    }
    const children = nodes.filter((n) => n.parentId === selected.id);
    finishEdit();
    pushHistory();
    const next = nodes
      .filter((n) => n.id !== selected.id)
      .map((n) =>
        n.parentId === selected.id
          ? {
              ...n,
              parentId: undefined,
              extent: undefined,
              position: { x: n.position.x + selected.position.x, y: n.position.y + selected.position.y },
            }
          : n,
      );
    setNodes(next);
    setSelectedIds(children.map((c) => c.id));
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    markDirty();
  }

  function autoLayout() {
    if (nodes.some((n) => n.parentId)) {
      setError("ungroup nodes ก่อน auto-layout");
      return;
    }
    if (nodes.length === 0) return;
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "LR", nodesep: 50, ranksep: 90 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const n of nodes) {
      const d = n.data as FlowNodeData;
      g.setNode(n.id, { width: d.width, height: d.height });
    }
    for (const e of edges) g.setEdge(e.source, e.target);
    dagre.layout(g);
    const next = nodes.map((n) => {
      const pos = g.node(n.id);
      const d = n.data as FlowNodeData;
      return { ...n, position: { x: pos.x - d.width / 2, y: pos.y - d.height / 2 } };
    });
    finishEdit();
    pushHistory();
    setNodes(next);
    markDirty();
    setTimeout(() => void flow.fitView({ padding: 0.2 }), 60);
  }

  async function exportPdf() {
    if (!graph || nodes.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const svg = buildDiagramSvg(nodes, edges);
      const canvas = await svgToCanvas(svg, 2);
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 24;
      const ratio = Math.min((pageWidth - margin * 2) / canvas.width, (pageHeight - margin * 2) / canvas.height);
      const width = canvas.width * ratio;
      const height = canvas.height * ratio;
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
      pdf.save(`${graph.name.replace(/[^\w.-]+/g, "-") || "network-diagram"}.pdf`);
      setMessage("export PDF แล้ว");
    } catch (e) {
      setError(e instanceof Error ? e.message : "export PDF ไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  }

  async function exportImage(format: "png" | "svg") {
    if (!graph) return;
    if (nodes.length === 0) {
      setError("ยังไม่มี node สำหรับ export");
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const svg = buildDiagramSvg(nodes, edges);
      const baseName = graph.name.replace(/[^\w.-]+/g, "-") || "network-diagram";
      if (format === "svg") {
        const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${baseName}.svg`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const canvas = await svgToCanvas(svg, 2);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("สร้าง PNG ไม่สำเร็จ");
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${baseName}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }
      setMessage(`export ${format.toUpperCase()} แล้ว`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "export ไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  }

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const selectedNode = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null;
  const selectedLink = selectedLinkId ? edges.find((e) => e.id === selectedLinkId) ?? null : null;

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="card p-3">
        <h2 className="text-sm font-semibold">Diagrams</h2>
        <div className="mt-2 flex gap-1">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="ชื่อ diagram ใหม่"
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs"
          />
          <button
            disabled={!canWrite || busy || !newName.trim()}
            onClick={createDiagram}
            className="rounded-md bg-teal-700 px-2 py-1 text-xs text-white disabled:opacity-50"
          >
            สร้าง
          </button>
        </div>
        <div className="mt-3 space-y-1">
          {diagrams.length === 0 ? <div className="text-xs text-gray-500">ยังไม่มี diagram</div> : null}
          {diagrams.map((d) => (
            <button
              key={d.id}
              onClick={() => load(d.id)}
              className={`w-full rounded-md border px-2 py-1.5 text-left text-xs ${graph?.id === d.id ? "border-teal-600 bg-teal-50" : "border-gray-200 hover:bg-gray-50"}`}
            >
              <div className="truncate font-semibold">{d.name}</div>
              <div className="text-[10px] text-gray-500">{d.nodeCount} nodes · {d.linkCount} links · v{d.version}</div>
            </button>
          ))}
        </div>
      </aside>

      <section className="card overflow-hidden">
        {remoteNotice ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>มีการแก้ไขจาก {remoteNotice.actor} (v{remoteNotice.version})</span>
            <button
              onClick={() => {
                if (!graph) return;
                setRemoteNotice(null);
                void load(graph.id);
              }}
              className="rounded border border-amber-400 px-2 py-0.5 text-[11px]"
            >
              โหลดใหม่
            </button>
          </div>
        ) : null}
        {message ? <div className="border-b border-green-100 bg-green-50 px-3 py-1.5 text-xs text-green-800">{message}</div> : null}
        {error ? <div className="border-b border-red-100 bg-red-50 px-3 py-1.5 text-xs text-red-800">{error}</div> : null}
        {!graph ? (
          <div className="flex h-[560px] items-center justify-center p-6 text-sm text-gray-500">
            เลือก diagram หรือสร้างใหม่เพื่อเริ่มวาด
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 p-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{graph.name}</div>
                <div className="text-[10px] text-gray-500">
                  v{graph.version} · {nodes.length} nodes · {edges.length} links · {dirty ? "ยังไม่บันทึก" : "บันทึกแล้ว"} · <span className="text-green-700">● Live</span>
                </div>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-1">
                <input
                  list="diagram-equipment-options"
                  value={devicePick}
                  onChange={(e) => setDevicePick(e.target.value)}
                  placeholder={loadingDevices ? "กำลังโหลดอุปกรณ์…" : "เลือกอุปกรณ์…"}
                  className="w-44 rounded border border-teal-300 px-2 py-1 text-[11px]"
                  aria-label="เลือกอุปกรณ์สำหรับเพิ่มเป็น node"
                />
                <datalist id="diagram-equipment-options">
                  {equipmentOptions.map((d) => (
                    <option key={d.id} value={d.deviceName}>{`${d.ipAddress} · ${d.deviceTypeName}`}</option>
                  ))}
                </datalist>
                <button disabled={!canWrite || !devicePick.trim() || loadingDevices} onClick={addFromDevice} className="rounded border border-teal-700 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-800 disabled:opacity-40">+ จากอุปกรณ์</button>
                <select value={newKind} onChange={(e) => setNewKind(e.target.value)} className="rounded border border-gray-300 px-1.5 py-1 text-[11px]">
                  {Object.entries(KIND_LABEL).filter(([value]) => value !== "group").map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <button disabled={!canWrite} onClick={addNode} className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-50">+ Node</button>
                <button disabled={!canWrite || selectedIds.length === 0} onClick={groupSelected} className="rounded border border-slate-400 px-2 py-1 text-[11px] disabled:opacity-40">Group</button>
                <button disabled={!canWrite || !selectedNode || (selectedNode.data as FlowNodeData).kind !== "group"} onClick={ungroupSelected} className="rounded border border-slate-400 px-2 py-1 text-[11px] disabled:opacity-40">Ungroup</button>
                <button disabled={!canWrite || nodes.length === 0} onClick={autoLayout} className="rounded border border-indigo-300 px-2 py-1 text-[11px] text-indigo-800 disabled:opacity-40">Auto layout</button>
                <button disabled={!canWrite || history.length === 0} onClick={undo} title="Undo" className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40">↶</button>
                <button disabled={!canWrite || future.length === 0} onClick={redo} title="Redo" className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40">↷</button>
                <button disabled={!canWrite || busy || !dirty} onClick={save} className="rounded bg-teal-700 px-2 py-1 text-[11px] text-white disabled:opacity-50">บันทึก</button>
                <button onClick={validate} className="rounded border border-gray-300 px-2 py-1 text-[11px]">ตรวจสอบ</button>
                <button disabled={exporting || nodes.length === 0} onClick={() => exportImage("png")} className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40">PNG</button>
                <button disabled={exporting || nodes.length === 0} onClick={() => exportImage("svg")} className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40">SVG</button>
                <button disabled={exporting || nodes.length === 0} onClick={exportPdf} className="rounded border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40">PDF</button>
                <button disabled={!canWrite} onClick={removeDiagram} className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700 disabled:opacity-50">ลบ</button>
              </div>
            </div>
            <div className="h-[560px] w-full">
              <ResizeContext.Provider value={resizeHandler}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={(_, node) => selectNode(node.id)}
                onEdgeClick={(_, edge) => selectLink(edge.id)}
                onSelectionChange={(params) => setSelectedIds(params.nodes.map((n) => n.id))}
                multiSelectionKeyCode="Shift"
                selectionOnDrag
                onPaneClick={() => {
                  finishEdit();
                  setSelectedNodeId(null);
                  setSelectedLinkId(null);
                  setSelectedIds([]);
                }}
                onNodeDragStart={() => {
                  finishEdit();
                  dragBaseRef.current = currentSnapshot();
                }}
                onNodeDragStop={() => {
                  if (dragBaseRef.current) pushHistory(dragBaseRef.current);
                  dragBaseRef.current = null;
                  markDirty();
                }}
                onNodesDelete={markDirty}
                onEdgesDelete={markDirty}
                deleteKeyCode={null}
                fitView
                minZoom={0.3}
                maxZoom={2}
              >
                <Background gap={18} size={1} />
                <Controls />
                <MiniMap pannable zoomable style={{ width: 110, height: 70 }} />
              </ReactFlow>
              </ResizeContext.Provider>
            </div>
            <div className="border-t border-gray-200 px-3 py-1.5 text-[10px] text-gray-500">
              ลาก node เพื่อย้าย · ลากจากจุดขวาไปซ้ายเพื่อเชื่อม link · เลือก node/link แล้วแก้ใน Properties
            </div>
            <div className="border-t border-gray-200 px-3 py-2">
              <div className="text-[11px] font-semibold text-gray-700">Properties</div>
              {selectedNode ? (
                (selectedNode.data as FlowNodeData).kind === "group" ? (
                  <div className="mt-1 flex flex-wrap items-end gap-2">
                    <label className="text-[10px] text-gray-500">Group label
                      <input
                        value={(selectedNode.data as FlowNodeData).label}
                        onChange={(e) => updateNode({ label: e.target.value })}
                        onBlur={finishEdit}
                        className="mt-0.5 block w-44 rounded border border-gray-300 px-2 py-1 text-xs"
                      />
                    </label>
                    <div className="text-[10px] text-gray-500">Size<br /><span className="mono text-xs text-gray-700">{Math.round((selectedNode.data as FlowNodeData).width)} × {Math.round((selectedNode.data as FlowNodeData).height)}</span></div>
                    <button disabled={!canWrite} onClick={ungroupSelected} className="rounded border border-amber-400 px-2 py-1 text-[11px] text-amber-800 disabled:opacity-50">Ungroup</button>
                    <button disabled={!canWrite} onClick={deleteSelected} className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700 disabled:opacity-50">ลบ group</button>
                  </div>
                ) : (
                <div className="mt-1 flex flex-wrap items-end gap-2">
                  <label className="text-[10px] text-gray-500">Label
                    <input
                      value={(selectedNode.data as FlowNodeData).label}
                      onChange={(e) => updateNode({ label: e.target.value })}
                      onBlur={finishEdit}
                      className="mt-0.5 block w-44 rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="text-[10px] text-gray-500">Kind
                    <select
                      value={(selectedNode.data as FlowNodeData).kind}
                      onChange={(e) => updateNode({ kind: e.target.value })}
                      onBlur={finishEdit}
                      className="mt-0.5 block rounded border border-gray-300 px-2 py-1 text-xs"
                    >
                      {Object.entries(KIND_LABEL).filter(([value]) => value !== "group").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <div className="text-[10px] text-gray-500">Position<br /><span className="mono text-xs text-gray-700">{Math.round(selectedNode.position.x)}, {Math.round(selectedNode.position.y)}</span></div>
                  <button disabled={!canWrite} onClick={deleteSelected} className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700 disabled:opacity-50">ลบ node</button>
                </div>
                )
              ) : selectedLink ? (
                <div className="mt-1 flex flex-wrap items-end gap-2">
                  <label className="text-[10px] text-gray-500">Label
                    <input
                      value={typeof selectedLink.label === "string" ? selectedLink.label : ""}
                      onChange={(e) => updateLink({ label: e.target.value })}
                      onBlur={finishEdit}
                      className="mt-0.5 block w-40 rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="text-[10px] text-gray-500">Kind
                    <select
                      value={(selectedLink.data as { kind?: string } | undefined)?.kind ?? "ethernet"}
                      onChange={(e) => updateLink({ kind: e.target.value })}
                      onBlur={finishEdit}
                      className="mt-0.5 block rounded border border-gray-300 px-2 py-1 text-xs"
                    >
                      {["ethernet", "fiber", "wireless", "logical", "tunnel"].map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </label>
                  <label className="text-[10px] text-gray-500">Direction
                    <select
                      value={(selectedLink.data as { direction?: string } | undefined)?.direction ?? "one_way"}
                      onChange={(e) => updateLink({ direction: e.target.value })}
                      onBlur={finishEdit}
                      className="mt-0.5 block rounded border border-gray-300 px-2 py-1 text-xs"
                    >
                      <option value="one_way">one_way</option>
                      <option value="two_way">two_way</option>
                    </select>
                  </label>
                  <button disabled={!canWrite} onClick={deleteSelected} className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700 disabled:opacity-50">ลบ link</button>
                </div>
              ) : (
                <div className="mt-1 text-[10px] text-gray-500">เลือก node หรือ link บนแผนที่เพื่อแก้ label/kind</div>
              )}
            </div>
            {nodes.length > 0 ? (
              <div className="sr-only">
                {nodes.map((n) => `${(n.data as FlowNodeData).label} ${nodeById.get(n.id)?.position.x}`).join(", ")}
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
