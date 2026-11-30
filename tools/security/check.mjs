// Phase 6 security smoke — ตรวจ headers/auth/CSRF/CORS โดยไม่แตะข้อมูล
const API = process.env.API_URL ?? "http://127.0.0.1:4000";
const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const results = [];
let failed = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const health = await fetch(`${API}/internal/health`);
check("API health 200", health.status === 200, String(health.status));
for (const [key, expected] of [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "no-referrer"],
  ["content-security-policy", "default-src 'none'"],
]) {
  const value = health.headers.get(key) ?? "";
  check(`API header ${key}`, value.toLowerCase().includes(expected.toLowerCase()), value || "(missing)");
}

const unauth = await fetch(`${API}/api/v1/devices`);
check("unauthenticated devices → 401", unauth.status === 401, String(unauth.status));
check("error response เป็น problem+json", (unauth.headers.get("content-type") ?? "").includes("application/problem+json"));

const cors = await fetch(`${API}/internal/health`, { headers: { origin: "https://evil.example" } });
check("ไม่ส่ง CORS allow-origin ให้ origin แปลกปลอม", !cors.headers.get("access-control-allow-origin"));
check("ไม่มี Server header", !health.headers.get("server"));

const badLogin = await fetch(`${API}/api/v1/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "wrong-password" }),
});
check("login ผิดไม่สำเร็จ", badLogin.status >= 400, String(badLogin.status));

const login = await fetch(`${API}/api/v1/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "ChangeMe!2569" }),
});
check("login ถูกต้อง 200", login.status === 200, String(login.status));
const setCookies = login.headers.getSetCookie?.() ?? [];
const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
const sessionCookie = setCookies.find((c) => c.startsWith("nms_session=")) ?? "";
const csrfCookie = setCookies.find((c) => c.startsWith("nms_csrf=")) ?? "";
check("session cookie มี HttpOnly", /httponly/i.test(sessionCookie), sessionCookie.slice(0, 40));
check("session cookie มี SameSite", /samesite=/i.test(sessionCookie));
if (process.env.EXPECT_SECURE === "1") {
  check("session cookie มี Secure", /;\s*secure/i.test(sessionCookie), sessionCookie.slice(0, 60));
}
check("csrf cookie ถูกตั้ง", Boolean(csrfCookie));

if (cookieHeader) {
  const me = await fetch(`${API}/api/v1/auth/me`, { headers: { cookie: cookieHeader } });
  check("session ใช้งานได้ /auth/me", me.status === 200, String(me.status));

  const noCsrf = await fetch(`${API}/api/v1/rules`, {
    method: "POST",
    headers: { cookie: cookieHeader, "content-type": "application/json" },
    body: JSON.stringify({ name: "sec-test", metric: "utilization", threshold: 1, severity: "low" }),
  });
  check("POST ไม่มี CSRF ถูกปฏิเสธ", noCsrf.status === 403, String(noCsrf.status));
}

const unknown = await fetch(`${API}/api/v1/does-not-exist`, { headers: { cookie: cookieHeader } });
check("route ไม่มีอยู่ → 404 JSON", unknown.status === 404 && (unknown.headers.get("content-type") ?? "").includes("json"), String(unknown.status));

const web = await fetch(`${WEB}/login`);
check("web login 200", web.status === 200, String(web.status));
check("web X-Frame-Options DENY", (web.headers.get("x-frame-options") ?? "") === "DENY");
check("web CSP ถูกตั้ง", (web.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"));
check("web ไม่มี X-Powered-By", !web.headers.get("x-powered-by"));

console.log(`\n${results.length - failed}/${results.length} checks passed`);
if (failed > 0) process.exit(1);
