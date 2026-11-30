import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { prisma } from "@mcru/db";
import { encryptSecret } from "./crypto.ts";
import { syncIntegration } from "./siem.ts";

describe("Wazuh adapter (mock manager)", () => {
  let server: ReturnType<typeof Bun.serve>;
  let integrationId = "";
  let deviceId = "";
  const name = `Wazuh Mock ${Date.now()}`;

  beforeAll(async () => {
    const device = await prisma.device.create({
      data: { name: `wazuh-agent-${Date.now()}`, type: "server", layer: "server", mgmtIp: "127.0.0.21", origin: "test", status: "manual" },
    });
    deviceId = device.id;
    server = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        if (url.pathname === "/security/user/authenticate") {
          if (!req.headers.get("authorization")?.startsWith("Basic ")) return new Response("unauthorized", { status: 401 });
          return Response.json({ data: { token: "mock-wazuh-token" } });
        }
        if (url.pathname === "/security/alerts") {
          if (req.headers.get("authorization") !== "Bearer mock-wazuh-token") return new Response("unauthorized", { status: 401 });
          return Response.json({
            data: {
              affected_items: [
                {
                  id: "wazuh-alert-1",
                  rule: { level: 12, description: "Multiple authentication failures" },
                  agent: { name: device.name },
                  srcip: "203.0.113.9",
                  timestamp: "2026-11-28T05:00:00Z",
                },
              ],
            },
          });
        }
        return new Response("not found", { status: 404 });
      },
    });
    const integration = await prisma.integration.create({
      data: {
        name,
        type: "wazuh",
        baseUrl: `http://127.0.0.1:${server.port}/security/alerts`,
        authMode: "wazuh",
        username: "wazuh",
        password: encryptSecret("mock-password"),
        enabled: true,
      },
    });
    integrationId = integration.id;
  });

  afterAll(async () => {
    await prisma.securityEvent.deleteMany({ where: { externalId: { startsWith: `${integrationId}:` } } });
    if (integrationId) await prisma.integration.delete({ where: { id: integrationId } }).catch(() => undefined);
    if (deviceId) await prisma.device.delete({ where: { id: deviceId } }).catch(() => undefined);
    server?.stop(true);
  });

  test("map Wazuh fields → SecurityEvent และ idempotent", async () => {
    const integration = await prisma.integration.findUniqueOrThrow({ where: { id: integrationId } });
    const first = await syncIntegration(integration);
    expect(first.created).toBe(1);
    expect(first.updated).toBe(0);
    const event = await prisma.securityEvent.findFirstOrThrow({ where: { externalId: `${integrationId}:wazuh-alert-1` } });
    expect(event.severity).toBe("critical");
    expect(event.title).toBe("Multiple authentication failures");
    expect(event.source).toBe("wazuh");
    expect(event.deviceId).toBe(deviceId);
    expect(event.description).toContain("agent=");
    expect(event.description).toContain("src=203.0.113.9");

    const second = await syncIntegration(integration);
    expect(second.created).toBe(0);
    expect(second.updated).toBe(1);
    expect(await prisma.securityEvent.count({ where: { externalId: `${integrationId}:wazuh-alert-1` } })).toBe(1);
  });
});
