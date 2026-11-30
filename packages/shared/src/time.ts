const TZ = "Asia/Bangkok";
const LOCALE = "th-TH-u-ca-buddhist";

/** แสดงวันที่แบบไทย (พ.ศ.) เช่น "27 พ.ย. 2569" */
export function formatThaiDate(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** แสดงวันที่+เวลาแบบไทย เช่น "27 พ.ย. 2569 11:04" */
export function formatThaiDateTime(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** ISO UTC (เก็บลงฐานข้อมูล) */
export function toIsoUtc(value: Date = new Date()): string {
  return value.toISOString();
}

/** เวลาราชการโดยประมาณ (จ–ศ 08:30–16:30) — ต้องยืนยัน TBD-ORG-02 */
export function isWorkingHours(value: Date): boolean {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(value);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = get("weekday");
  const hour = Number(get("hour"));
  const minute = Number(get("minute"));
  if (day === "Sat" || day === "Sun") return false;
  const minutes = hour * 60 + minute;
  return minutes >= 8 * 60 + 30 && minutes <= 16 * 60 + 30;
}
