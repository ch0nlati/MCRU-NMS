type RouteStats = { count: number; errors: number };
const routes = new Map<string, RouteStats>();
let totalRequests = 0;
let totalErrors = 0;
const startedAt = Date.now();

const UUID_RE = /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi;

function normalize(pathname: string): string {
  const normalized = pathname.replace(UUID_RE, "/:id");
  const parts = normalized.split("/");
  return parts.slice(0, 6).join("/") || "/";
}

function label(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

export function recordHttp(method: string, pathname: string, status: number): void {
  const route = normalize(pathname);
  const key = `${method.toUpperCase()}|${route}|${status}`;
  const entry = routes.get(key) ?? { count: 0, errors: 0 };
  entry.count++;
  if (status >= 500) entry.errors++;
  routes.set(key, entry);
  totalRequests++;
  if (status >= 500) totalErrors++;
}

export function renderPrometheus(input: { dbUp: boolean; openAlerts: number; criticalAlerts: number; schedulerLastTopologyAt: string | null }): string {
  const lines: string[] = [];
  lines.push("# HELP mcru_http_requests_total HTTP requests by route/status");
  lines.push("# TYPE mcru_http_requests_total counter");
  for (const [key, stats] of [...routes.entries()].sort()) {
    const [method, route, status] = key.split("|");
    lines.push(`mcru_http_requests_total{method="${label(method!)}",route="${label(route!)}",status="${label(status!)}"} ${stats.count}`);
  }
  lines.push("# HELP mcru_http_5xx_total HTTP 5xx responses");
  lines.push("# TYPE mcru_http_5xx_total counter");
  lines.push(`mcru_http_5xx_total ${totalErrors}`);
  lines.push("# HELP mcru_http_requests_all_total HTTP requests total");
  lines.push("# TYPE mcru_http_requests_all_total counter");
  lines.push(`mcru_http_requests_all_total ${totalRequests}`);
  lines.push("# HELP mcru_db_up Database reachable (1/0)");
  lines.push("# TYPE mcru_db_up gauge");
  lines.push(`mcru_db_up ${input.dbUp ? 1 : 0}`);
  lines.push("# HELP mcru_open_alerts Open/ack alerts");
  lines.push("# TYPE mcru_open_alerts gauge");
  lines.push(`mcru_open_alerts ${input.openAlerts}`);
  lines.push("# HELP mcru_critical_alerts Open critical alerts");
  lines.push("# TYPE mcru_critical_alerts gauge");
  lines.push(`mcru_critical_alerts ${input.criticalAlerts}`);
  lines.push("# HELP mcru_uptime_seconds Process uptime");
  lines.push("# TYPE mcru_uptime_seconds gauge");
  lines.push(`mcru_uptime_seconds ${((Date.now() - startedAt) / 1000).toFixed(1)}`);
  lines.push("# HELP mcru_process_rss_bytes Process RSS");
  lines.push("# TYPE mcru_process_rss_bytes gauge");
  lines.push(`mcru_process_rss_bytes ${process.memoryUsage().rss}`);
  if (input.schedulerLastTopologyAt) {
    const ts = Date.parse(input.schedulerLastTopologyAt) / 1000;
    if (Number.isFinite(ts)) {
      lines.push("# HELP mcru_scheduler_last_topology_timestamp Last topology status check (unix)");
      lines.push("# TYPE mcru_scheduler_last_topology_timestamp gauge");
      lines.push(`mcru_scheduler_last_topology_timestamp ${Math.floor(ts)}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
