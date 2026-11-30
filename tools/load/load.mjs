// Phase 6 load test — dashboard summary (authenticated) + health
import autocannon from "autocannon";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";
const login = await fetch(`${API}/api/v1/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "netadmin", password: "ChangeMe!2569" }),
});
if (!login.ok) throw new Error(`login failed: ${login.status}`);
const cookies = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");

function run(url, opts = {}) {
  return new Promise((resolve, reject) => {
    autocannon({ url, connections: 20, duration: 5, ...opts }, (err, result) => (err ? reject(err) : resolve(result)));
  });
}

const health = await run(`${API}/internal/health`);
console.log(
  `health: ${health.requests.average.toFixed(0)} req/s · p99 ${health.latency.p99.toFixed(1)} ms · errors ${health.errors} · 5xx ${health.non2xx}`,
);

const summary = await run(`${API}/api/v1/dashboard/summary`, { headers: { cookie: cookies } });
console.log(
  `dashboard: ${summary.requests.average.toFixed(0)} req/s · p50 ${summary.latency.p50.toFixed(1)} ms · p99 ${summary.latency.p99.toFixed(1)} ms · errors ${summary.errors} · non2xx ${summary.non2xx}`,
);

const failed = health.errors > 0 || summary.errors > 0 || summary.non2xx > 0 || summary.latency.p99 > 1500;
console.log(failed ? "LOAD TEST FAILED" : "LOAD TEST PASSED (p99 < 1500 ms, no errors)");
if (failed) process.exit(1);
