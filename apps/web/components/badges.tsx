export const SEVERITY_TH: Record<string, string> = {
  critical: "วิกฤต",
  high: "สูง",
  medium: "ปานกลาง",
  low: "ต่ำ",
};

export const SEVERITY_CLASS: Record<string, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  medium: "bg-yellow-100 text-yellow-800 border-yellow-200",
  low: "bg-gray-100 text-gray-700 border-gray-200",
};

export const STATUS_TH: Record<string, string> = {
  new: "ใหม่",
  assessed: "ประเมินแล้ว",
  investigating: "กำลังตรวจหา",
  vendor_escalated: "ประสานผู้ให้บริการ",
  resolving: "กำลังแก้ไข",
  verifying: "กำลังทดสอบ",
  closed: "ปิด",
  cancelled: "ยกเลิก",
  open: "เปิด",
  ack: "รับทราบแล้ว",
  suppressed: "ถูกระงับ",
};

export function Severity({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${SEVERITY_CLASS[value] ?? SEVERITY_CLASS.low}`}>
      {SEVERITY_TH[value] ?? value}
    </span>
  );
}

export function Status({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
      {STATUS_TH[value] ?? value}
    </span>
  );
}

export function Origin({ value }: { value: string }) {
  if (value === "real") return null;
  return (
    <span className="ml-1 inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700">
      {value === "simulated" ? "ข้อมูลจำลอง" : "ทดสอบ"}
    </span>
  );
}
