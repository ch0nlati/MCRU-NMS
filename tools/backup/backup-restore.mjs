// Phase 6 backup/restore drill — pg_dump → pg_restore ลง DB ชั่วคราว → ตรวจจำนวนแถว → ลบ
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const container = process.env.PG_CONTAINER ?? "mcru-nms-dev-pg";
const user = process.env.PG_USER ?? "nms";
const sourceDb = process.env.PG_DB ?? "nms";
const restoreDb = "nms_restore_test";
const tmpDir = join(process.cwd(), ".tmp");
mkdirSync(tmpDir, { recursive: true });
const dumpPath = join(tmpDir, "nms.dump");

function run(cmd, args, allowFail = false) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return r;
}
function psql(db, sql) {
  return run("docker", ["exec", container, "psql", "-U", user, "-d", db, "-t", "-A", "-c", sql]).stdout.trim();
}

console.log(`1) pg_dump ${sourceDb}`);
run("docker", ["exec", container, "pg_dump", "-U", user, "-d", sourceDb, "--format=custom", "--file=/tmp/nms.dump"]);
run("docker", ["cp", `${container}:/tmp/nms.dump`, dumpPath]);
const dump = readFileSync(dumpPath);
const hash = createHash("sha256").update(dump).digest("hex");
console.log(`   dump ${dump.length} bytes sha256=${hash.slice(0, 16)}…`);

console.log(`2) สร้าง ${restoreDb}`);
run("docker", ["exec", container, "dropdb", "-U", user, "--if-exists", restoreDb], true);
run("docker", ["exec", container, "createdb", "-U", user, restoreDb]);

console.log("3) pg_restore");
run("docker", ["cp", dumpPath, `${container}:/tmp/nms.dump`]);
run("docker", [
  "exec",
  container,
  "pg_restore",
  "-U",
  user,
  "-d",
  restoreDb,
  "--no-owner",
  "--no-privileges",
  "/tmp/nms.dump",
]);

const queries = {
  tables: "select count(*) from information_schema.tables where table_schema='public'",
  users: "select count(*) from users",
  devices: "select count(*) from devices",
  incidents: "select count(*) from incidents",
  audit: "select count(*) from audit_logs",
};
let failed = false;
for (const [name, sql] of Object.entries(queries)) {
  const src = psql(sourceDb, sql);
  const dst = psql(restoreDb, sql);
  const ok = src === dst;
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: source=${src} restore=${dst}`);
}

console.log("4) cleanup");
run("docker", ["exec", container, "dropdb", "-U", user, "--if-exists", restoreDb]);
run("docker", ["exec", container, "rm", "-f", "/tmp/nms.dump"], true);
rmSync(dumpPath, { force: true });
console.log(failed ? "BACKUP/RESTORE FAILED" : "BACKUP/RESTORE PASSED");
if (failed) process.exit(1);
