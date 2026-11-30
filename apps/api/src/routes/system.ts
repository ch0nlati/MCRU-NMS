import { Elysia } from "elysia";
import { prisma } from "@mcru/db";
import { config } from "../config.ts";
import { requireUser } from "../auth.ts";
import { subscriberCount, subscribe } from "../events.ts";
import { schedulerStatus } from "../scheduler.ts";
import { renderPrometheus } from "../httpMetrics.ts";
import { syslogStatus } from "../syslog.ts";
import { providerName } from "../metrics.ts";

export function systemRoutes() {
  return new Elysia({ name: "system-routes" })
    .get("/internal/health", async () => {
      let db = "down";
      try {
        await prisma.$queryRaw`SELECT 1`;
        db = "up";
      } catch {
        db = "down";
      }
      return {
        status: db === "up" ? "ok" : "degraded",
        db,
        env: config.env,
        dataOrigins: config.dataOrigins,
        version: "0.1.0",
        time: new Date().toISOString(),
        syslog: syslogStatus(),
      };
    })
    .get("/api/v1/health", async () => ({ status: "ok", time: new Date().toISOString() }))
    .get("/internal/metrics", async () => {
      let dbUp = true;
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        dbUp = false;
      }
      const [openAlerts, criticalAlerts] = await Promise.all([
        prisma.alert.count({ where: { state: { in: ["open", "ack", "suppressed"] } } }).catch(() => 0),
        prisma.alert.count({ where: { severity: "critical", state: { in: ["open", "ack"] } } }).catch(() => 0),
      ]).catch(() => [0, 0]);
      const status = schedulerStatus();
      return new Response(renderPrometheus({ dbUp, openAlerts, criticalAlerts, schedulerLastTopologyAt: status.lastTopologyAt }), {
        headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
      });
    })
    .get("/api/v1/events/stream", async ({ request }) => {
      await requireUser(request);
      const encoder = new TextEncoder();
      let unsubscribe = () => {};
      let keepAlive: ReturnType<typeof setInterval> | null = null;
      const stream = new ReadableStream({
        start(controller) {
          const send = (event: unknown) => {
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            } catch {
              // stream closed
            }
          };
          send({ type: "hello", at: new Date().toISOString(), data: { subscribers: subscriberCount() } });
          unsubscribe = subscribe(send);
          keepAlive = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": ping\n\n"));
            } catch {
              // ignore
            }
          }, 25_000);
        },
        cancel() {
          unsubscribe();
          if (keepAlive) clearInterval(keepAlive);
        },
      });
      return new Response(stream, {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    })
    .get("/api/v1/events/status", async ({ request }) => {
      await requireUser(request);
      return { subscribers: subscriberCount(), provider: providerName() };
    });
}
