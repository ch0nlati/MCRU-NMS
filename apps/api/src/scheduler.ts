import { prisma } from "@mcru/db";
import { config } from "./config.ts";
import { processEmailOutbox, queueEmail } from "./mailer.ts";
import { pruneConfigBackups, pushPendingConfigs } from "./configMaintenance.ts";
import { withLease } from "./lease.ts";
import { syncEnabledIntegrations } from "./siem.ts";
import { publish } from "./events.ts";
import { getDeviceHealth } from "./metrics.ts";
import { resolveTopologyStatus } from "./topologyStatus.ts";
import { pruneTopologySnapshots, snapshotIfDue } from "./topologySnapshot.ts";
import { pruneExpiredSessions } from "./sessionCleanup.ts";

let timers: Array<ReturnType<typeof setInterval>> = [];
let started = false;
let lastEmailAt: string | null = null;
let lastRetentionAt: string | null = null;
let lastPushAt: string | null = null;
let lastPushResult: string | null = null;
let lastSiemAt: string | null = null;
let lastSiemResult: string | null = null;
let lastTopologyAt: string | null = null;
let lastTopologyResult: string | null = null;
let lastSnapshotAt: string | null = null;
let lastSnapshotResult: string | null = null;
let lastSessionCleanupAt: string | null = null;
let lastSessionCleanupResult: string | null = null;
const topologyStatusCache = new Map<string, string>();
let lastPushNotifyAt = 0;

function num(value: string | undefined, fallback: number): number {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

async function notifyPushFailure(error: string) {
  if (Date.now() - lastPushNotifyAt < 3_600_000) return;
  lastPushNotifyAt = Date.now();
  const admins = await prisma.user.findMany({
    where: {
      isActive: true,
      email: { not: null },
      roles: { some: { role: { permissions: { some: { permission: { code: "settings.manage" } } } } } },
    },
    select: { id: true, email: true },
  });
  for (const admin of admins) {
    await prisma.notification.create({
      data: {
        userId: admin.id,
        type: "config.push_failed",
        title: "Config push ไป remote ล้มเหลว",
        body: error,
        link: "/admin/email",
      },
    });
    await queueEmail(admin.email, "[MCRU-NMS] Config push ล้มเหลว", `ไม่สามารถ push Config ไป ${config.gitRemote} ได้\n\n${error}`);
  }
}

export function startScheduler() {
  if (started || !config.schedulerEnabled || config.env === "test") {
    return { started: false, reason: "disabled-or-test" };
  }
  started = true;
  const emailMs = num(process.env.EMAIL_POLL_MS, 30_000);
  const retentionMs = num(process.env.RETENTION_INTERVAL_MS, 3_600_000);
  const pushMs = num(process.env.GIT_PUSH_INTERVAL_MS, 600_000);
  const siemMs = num(process.env.SIEM_SYNC_INTERVAL_MS, 900_000);
  const topologyMs = num(process.env.TOPOLOGY_STATUS_INTERVAL_MS, 30_000);
  const snapshotCheckMs = num(process.env.TOPOLOGY_SNAPSHOT_CHECK_MS, 300_000);
  const snapshotDays = num(process.env.TOPOLOGY_SNAPSHOT_RETENTION_DAYS, 90);
  const snapshotKeep = num(process.env.TOPOLOGY_SNAPSHOT_KEEP, 10);
  const sessionCleanupMs = num(process.env.SESSION_CLEANUP_INTERVAL_MS, 6 * 3_600_000);
  const retentionDays = num(process.env.CONFIG_RETENTION_DAYS, 365);
  const keepLatest = num(process.env.CONFIG_RETENTION_KEEP, 5);

  const runEmail = async () => {
    const lease = await withLease("email-outbox", config.schedulerLeaseMs, () => processEmailOutbox(20));
    if (!lease.ran) return;
    lastEmailAt = new Date().toISOString();
    const result = lease.result!;
    if (result.processed > 0) console.log(`[scheduler] email processed=${result.processed} sent=${result.sent} failed=${result.failed}`);
  };
  const runRetention = async () => {
    const lease = await withLease("config-retention", config.schedulerLeaseMs, () => pruneConfigBackups(retentionDays, keepLatest));
    if (!lease.ran) return;
    lastRetentionAt = new Date().toISOString();
    if (lease.result!.deleted > 0) console.log(`[scheduler] config retention deleted=${lease.result!.deleted}`);
  };
  const runPush = async () => {
    if (!config.gitRemote) return;
    const lease = await withLease("config-push", Math.max(config.schedulerLeaseMs, 120_000), () =>
      pushPendingConfigs(config.gitRemote, config.gitBranch),
    );
    if (!lease.ran) return;
    const result = lease.result!;
    lastPushAt = new Date().toISOString();
    lastPushResult = result.error
      ? `failed (${result.failed}) ${result.error}`
      : `ok (${result.pushed}/${result.checked})`;
    if (result.failed > 0) {
      console.error(`[scheduler] config push failed: ${result.error}`);
      await notifyPushFailure(result.error ?? "unknown");
    }
  };

  const runSiem = async () => {
    const lease = await withLease("siem-sync", Math.max(config.schedulerLeaseMs, 120_000), () => syncEnabledIntegrations());
    if (!lease.ran) return;
    lastSiemAt = new Date().toISOString();
    lastSiemResult = `checked=${lease.result!.checked} created=${lease.result!.created} failed=${lease.result!.failed}`;
    if (lease.result!.checked > 0) console.log(`[scheduler] siem ${lastSiemResult}`);
  };

  const runTopology = async () => {
    const lease = await withLease("topology-monitor", Math.max(config.schedulerLeaseMs, 60_000), async () => {
      const devices = await prisma.device.findMany({
        where: { status: { not: "retired" } },
        include: { interfaces: { select: { operStatus: true } } },
      });
      const alerts = await prisma.alert.groupBy({
        by: ["deviceId", "severity"],
        where: { state: { in: ["open", "ack"] } },
        _count: { _all: true },
      });
      const alertMap = new Map<string, { critical: number; high: number }>();
      for (const a of alerts) {
        if (!a.deviceId) continue;
        const entry = alertMap.get(a.deviceId) ?? { critical: 0, high: 0 };
        if (a.severity === "critical") entry.critical += a._count._all;
        if (a.severity === "high") entry.high += a._count._all;
        alertMap.set(a.deviceId, entry);
      }
      const health = await getDeviceHealth(devices.map((d) => ({ id: d.id, name: d.name, mgmtIp: d.mgmtIp })));
      const next = new Map<string, string>();
      const changes: Array<{ deviceId: string; status: string; dataOrigin: string }> = [];
      for (const d of devices) {
        const alert = alertMap.get(d.id);
        const h = health?.get(d.id);
        const status = resolveTopologyStatus({
          criticalAlerts: alert?.critical ?? 0,
          highAlerts: alert?.high ?? 0,
          downInterfaces: d.interfaces.filter((i) => i.operStatus === "down").length,
          interfaceCount: d.interfaces.length,
          healthOnline: h?.online ?? null,
          healthWarning: h?.warning ?? null,
        });
        next.set(d.id, status);
        const prev = topologyStatusCache.get(d.id);
        if (prev && prev !== status) changes.push({ deviceId: d.id, status, dataOrigin: d.origin });
      }
      topologyStatusCache.clear();
      for (const [id, status] of next) topologyStatusCache.set(id, status);
      return { devices: devices.length, changes };
    });
    if (!lease.ran) return;
    lastTopologyAt = new Date().toISOString();
    lastTopologyResult = `devices=${lease.result!.devices} changes=${lease.result!.changes.length}`;
    for (const c of lease.result!.changes) publish("topology.node.status", c);
  };

  const runSnapshots = async () => {
    const lease = await withLease("topology-snapshot", Math.max(config.schedulerLeaseMs, 120_000), async () => {
      const scheduled = await snapshotIfDue(86_400_000);
      const pruned = await pruneTopologySnapshots(snapshotDays, snapshotKeep);
      return { views: scheduled.views, created: scheduled.created.length, deleted: pruned.deleted };
    });
    if (!lease.ran) return;
    lastSnapshotAt = new Date().toISOString();
    lastSnapshotResult = `views=${lease.result!.views} created=${lease.result!.created} deleted=${lease.result!.deleted}`;
    if (lease.result!.created > 0 || lease.result!.deleted > 0) console.log(`[scheduler] topology snapshots ${lastSnapshotResult}`);
  };

  const runSessionCleanup = async () => {
    const lease = await withLease("session-cleanup", Math.max(config.schedulerLeaseMs, 60_000), () => pruneExpiredSessions());
    if (!lease.ran) return;
    lastSessionCleanupAt = new Date().toISOString();
    lastSessionCleanupResult = `deleted=${lease.result!}`;
    if (lease.result! > 0) console.log(`[scheduler] sessions ${lastSessionCleanupResult}`);
  };

  timers = [
    setInterval(() => void runEmail().catch((e) => console.error("[scheduler] email error", e)), emailMs),
    setInterval(() => void runRetention().catch((e) => console.error("[scheduler] retention error", e)), retentionMs),
    setInterval(() => void runPush().catch((e) => console.error("[scheduler] push error", e)), pushMs),
    setInterval(() => void runSiem().catch((e) => console.error("[scheduler] siem error", e)), siemMs),
    setInterval(() => void runTopology().catch((e) => console.error("[scheduler] topology error", e)), topologyMs),
    setInterval(() => void runSnapshots().catch((e) => console.error("[scheduler] snapshot error", e)), snapshotCheckMs),
    setInterval(() => void runSessionCleanup().catch((e) => console.error("[scheduler] session cleanup error", e)), sessionCleanupMs),
  ];
  setTimeout(() => void runEmail(), 5_000);
  setTimeout(() => void runRetention(), 15_000);
  setTimeout(() => void runPush(), 20_000);
  setTimeout(() => void runSiem(), 25_000);
  setTimeout(() => void runTopology(), 10_000);
  setTimeout(() => void runSnapshots(), 35_000);
  setTimeout(() => void runSessionCleanup(), 40_000);
  console.log(
    `[scheduler] started email=${emailMs}ms retention=${retentionMs}ms push=${pushMs}ms siem=${siemMs}ms topology=${topologyMs}ms snapshotCheck=${snapshotCheckMs}ms sessionCleanup=${sessionCleanupMs}ms (days=${retentionDays}, keep=${keepLatest})`,
  );
  return { started: true };
}

export function schedulerStatus() {
  return {
    enabled: config.schedulerEnabled,
    started,
    timers: timers.length,
    lastEmailAt,
    lastRetentionAt,
    lastPushAt,
    lastPushResult,
    lastSiemAt,
    lastSiemResult,
    lastTopologyAt,
    lastTopologyResult,
    lastSnapshotAt,
    lastSnapshotResult,
    lastSessionCleanupAt,
    lastSessionCleanupResult,
    emailMode: config.emailMode,
    gitRemote: config.gitRemote ? "configured" : null,
    leaseMs: config.schedulerLeaseMs,
  };
}

export function stopScheduler() {
  for (const timer of timers) clearInterval(timer);
  timers = [];
  started = false;
}
