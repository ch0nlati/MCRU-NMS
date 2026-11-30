import { prisma } from "@mcru/db";
import { decryptSecret } from "./crypto.ts";

type IntegrationRow = {
  id: string;
  name: string;
  type: string;
  baseUrl: string;
  apiKey: string | null;
  authMode: string;
  username: string | null;
  password: string | null;
};

function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

/** Wazuh manager: ขอ JWT จาก /security/user/authenticate (Basic) แล้วใช้ Bearer */
async function wazuhToken(integration: IntegrationRow): Promise<string | null> {
  if (integration.authMode !== "wazuh" || !integration.username || !integration.password) return null;
  let base: URL;
  try {
    base = new URL(integration.baseUrl);
  } catch {
    throw new Error("baseUrl ไม่ถูกต้อง");
  }
  const authUrl = `${base.protocol}//${base.host}/security/user/authenticate?raw=true`;
  const res = await fetch(authUrl, {
    method: "POST",
    headers: { authorization: basicAuth(integration.username, decryptSecret(integration.password)), accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Wazuh auth HTTP ${res.status}`);
  const text = (await res.text()).trim();
  try {
    const parsed = JSON.parse(text) as { data?: { token?: string }; token?: string };
    return parsed.data?.token ?? parsed.token ?? null;
  } catch {
    return text || null;
  }
}

function severityFrom(value: unknown, level?: unknown): string {
  if (typeof value === "string" && ["critical", "high", "medium", "low"].includes(value)) return value;
  const n = Number(level);
  if (Number.isFinite(n)) return n >= 12 ? "critical" : n >= 8 ? "high" : n >= 4 ? "medium" : "low";
  return "medium";
}

/** ดึงแจ้งเตือนจาก SIEM/Wazuh แบบอ่านอย่างเดียว (ไม่สร้าง SIEM ซ้ำ) */
export async function syncIntegration(integration: IntegrationRow) {
  if (!integration.baseUrl) throw new Error("ยังไม่ได้ตั้งค่า baseUrl");
  const headers: Record<string, string> = { accept: "application/json" };
  if (integration.authMode === "wazuh") {
    const token = await wazuhToken(integration);
    if (token) headers.authorization = `Bearer ${token}`;
  } else if (integration.authMode === "basic" && integration.username && integration.password) {
    headers.authorization = basicAuth(integration.username, decryptSecret(integration.password));
  } else if (integration.apiKey) {
    try {
      headers.authorization = `Bearer ${decryptSecret(integration.apiKey)}`;
    } catch {
      headers.authorization = `Bearer ${integration.apiKey}`;
    }
  }
  try {
    const res = await fetch(integration.baseUrl, { headers, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as {
      alerts?: unknown[];
      events?: unknown[];
      data?: { affected_items?: unknown[] };
    };
    const raw = payload.alerts ?? payload.events ?? payload.data?.affected_items ?? [];
    const items = (Array.isArray(raw) ? raw : []) as Array<Record<string, unknown>>;
    let created = 0;
    let updated = 0;
    for (const item of items.slice(0, 100)) {
      const rule = (item.rule ?? {}) as Record<string, unknown>;
      const agent = (item.agent ?? {}) as Record<string, unknown>;
      const external = String(item.id ?? rule.id ?? item.event_id ?? item.timestamp ?? Math.random());
      const externalId = `${integration.id}:${external}`;
      const severity = severityFrom(item.severity ?? rule.level, rule.level);
      const title = String(item.title ?? rule.description ?? item.description ?? "SIEM alert");
      const agentName = String(agent.name ?? item.agent_name ?? "");
      const agentIp = String(item.srcip ?? (item.data as Record<string, unknown> | undefined)?.srcip ?? "");
      const timestamp = String(item.timestamp ?? "");
      const description = [
        String(item.description ?? rule.description ?? ""),
        agentName ? `agent=${agentName}` : "",
        agentIp ? `src=${agentIp}` : "",
        timestamp ? `time=${timestamp}` : "",
      ].filter(Boolean).join(" · ");
      const device = agentName ? await prisma.device.findFirst({ where: { name: agentName }, select: { id: true } }) : null;
      const existing = await prisma.securityEvent.findFirst({ where: { externalId } });
      if (existing) {
        await prisma.securityEvent.update({
          where: { id: existing.id },
          data: { severity, title, description, ...(device ? { deviceId: device.id } : {}) },
        });
        updated++;
      } else {
        await prisma.securityEvent.create({
          data: {
            externalId,
            source: integration.type,
            severity,
            title,
            description,
            ...(device ? { deviceId: device.id } : {}),
            stage: 1,
            stageUpdatedAt: new Date(),
          },
        });
        created++;
      }
    }
    await prisma.integration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date(), lastStatus: `ok:${created}/${updated}` },
    });
    return { created, updated, total: items.length };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.integration.update({ where: { id: integration.id }, data: { lastStatus: `error:${message.slice(0, 120)}` } });
    throw e;
  }
}

/** ซิงก์ทุก Integration ที่เปิดใช้งาน (เรียกจาก scheduler/manual) */
export async function syncEnabledIntegrations() {
  const list = await prisma.integration.findMany({ where: { enabled: true } });
  let created = 0;
  let updated = 0;
  const failures: Array<{ id: string; error: string }> = [];
  for (const integration of list) {
    try {
      const result = await syncIntegration(integration);
      created += result.created;
      updated += result.updated;
    } catch (e) {
      failures.push({ id: integration.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { checked: list.length, created, updated, failed: failures.length, failures };
}
