import type { SeriesPoint } from "@/lib/api";

export function Sparkline({ points, height = 56 }: { points: SeriesPoint[]; height?: number }) {
  if (points.length === 0) {
    return <div className="grid h-14 place-items-center rounded-md border border-dashed border-gray-200 text-[11px] text-gray-400">ไม่มีข้อมูล</div>;
  }
  const width = 320;
  const values = points.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values, min + 1);
  const stepX = width / Math.max(points.length - 1, 1);
  const coords = points.map((p, i) => `${(i * stepX).toFixed(1)},${(height - ((p.v - min) / (max - min)) * (height - 8) - 4).toFixed(1)}`);
  const path = `M${coords.join(" L")}`;
  const area = `${path} L${width},${height} L0,${height} Z`;
  const last = points[points.length - 1]?.v ?? 0;
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="none" role="img" aria-label={`กราฟ ${points.length} จุด ล่าสุด ${last.toFixed(1)}%`}>
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0f5e63" stopOpacity="0.25" />
            <stop offset="1" stopColor="#0f5e63" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#spark-fill)" />
        <path d={path} fill="none" stroke="#0f5e63" strokeWidth="2" />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-gray-500">
        <span>ต่ำสุด {min.toFixed(0)}%</span>
        <span>ล่าสุด {last.toFixed(1)}%</span>
        <span>สูงสุด {max.toFixed(0)}%</span>
      </div>
    </div>
  );
}
