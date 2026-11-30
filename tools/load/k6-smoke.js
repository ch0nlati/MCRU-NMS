import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: Number(__ENV.VUS || 5),
  duration: __ENV.DURATION || "15s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{expected_response:true}": ["p(95)<1000"],
  },
};

const BASE = __ENV.BASE || "http://api:4000";
const USER = __ENV.USERNAME || "admin";
const PASS = __ENV.PASSWORD;
const SLEEP = Number(__ENV.SLEEP ?? 1);

export function setup() {
  const jar = http.cookieJar();
  const login = http.post(
    `${BASE}/api/v1/auth/login`,
    JSON.stringify({ username: USER, password: PASS }),
    { headers: { "content-type": "application/json" }, jar, tags: { name: "setup-login" } },
  );
  check(login, { "setup login 200": (r) => r.status === 200 });
  return { cookies: jar.cookiesForURL(BASE) };
}

export default function (data) {
  const jar = http.cookieJar();
  for (const [name, values] of Object.entries(data.cookies)) {
    for (const value of values) jar.set(BASE, name, value);
  }

  const health = http.get(`${BASE}/api/v1/health`, { tags: { name: "health" } });
  check(health, { "health 200": (r) => r.status === 200 });

  const list = http.get(`${BASE}/api/v1/diagrams?pageSize=10`, { jar, tags: { name: "diagrams" } });
  check(list, {
    "diagrams 200": (r) => r.status === 200,
    "diagrams json": (r) => String(r.headers["Content-Type"]).includes("application/json"),
  });
  if (SLEEP > 0) sleep(SLEEP);
}
