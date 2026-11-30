// ลบ Config Backup เก่าตามอายุ (ค่าเริ่มต้น 365 วัน เก็บล่าสุด 5 เวอร์ชัน/อุปกรณ์)
// ใช้: bun run config:prune [days] [keepLatest]
import { pruneConfigBackups } from "../apps/api/src/configMaintenance.ts";

const days = Number(process.argv[2] ?? 365);
const keepLatest = Number(process.argv[3] ?? 5);
if (!Number.isFinite(days) || days < 1 || !Number.isInteger(keepLatest) || keepLatest < 1) {
  console.error("usage: bun run config:prune [days>=1] [keepLatest>=1]");
  process.exit(2);
}
const result = await pruneConfigBackups(days, keepLatest);
console.log(JSON.stringify(result, null, 2));
