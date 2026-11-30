"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type RealtimeEvent = { type: string; at: string; data: Record<string, unknown> };

const LABELS: Record<string, string> = {
  "alerts.ingested": "มีการแจ้งเตือนใหม่",
  "alert.ack": "มีการรับทราบแจ้งเตือน",
  "incident.created": "เปิดเหตุขัดข้องใหม่",
  "incident.updated": "อัปเดตเหตุขัดข้อง",
  "checklist.signed": "ลงนาม Checklist แล้ว",
  "discovery.scanned": "สแกนค้นหาอุปกรณ์เสร็จ",
  "notification.change": "มี Change รออนุมัติ",
  "change.approved": "Change อนุมัติแล้ว",
  "change.completed": "Change เสร็จสิ้น",
  "config.captured": "บันทึก Config เข้า Git แล้ว",
};

export function Realtime() {
  const router = useRouter();
  const [items, setItems] = useState<Array<{ id: number; text: string }>>([]);
  const lastRefresh = useRef(0);

  useEffect(() => {
    const es = new EventSource("/api/v1/events/stream");
    let seq = 0;
    es.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as RealtimeEvent;
        if (event.type === "hello") return;
        const text = LABELS[event.type] ?? event.type;
        seq += 1;
        setItems((prev) => [...prev.slice(-2), { id: seq, text }]);
        setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== seq)), 6000);
        const now = Date.now();
        if (now - lastRefresh.current > 1500) {
          lastRefresh.current = now;
          router.refresh();
        }
      } catch {
        // ไม่ใช่ JSON — ข้าม
      }
    };
    return () => es.close();
  }, [router]);

  if (items.length === 0) return <div className="sr-only" aria-live="polite">เชื่อมต่อเหตุการณ์แบบเรียลไทม์แล้ว</div>;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-72 flex-col gap-2" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className="rounded-md bg-gray-900 px-3 py-2 text-xs text-white shadow-lg">
          {item.text}
        </div>
      ))}
    </div>
  );
}
