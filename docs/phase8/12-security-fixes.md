# Security Hardening Fixes — 30 Nov 2026

## 1. Findings ที่แก้

| Finding | ก่อน | หลัง |
|---|---|---|
| Cookie ไม่มี Secure | `SameSite=Lax` ไม่มี Secure | `HttpOnly; SameSite=Lax; Secure` |
| Production env ไม่บังคับ secure | `cookieSecure=false` | default secure เมื่อ `NODE_ENV=production` + `COOKIE_SECURE=true` |
| API image ไม่มี git | `NO_GIT` | `git version 2.47.3` |
| Web ไม่มี CSP | ไม่มี header | CSP + HSTS ที่ Caddy |
| Internal token เทียบ `!==` | timing leak | SHA-256 + `timingSafeEqual` |
| Session ค้างใน DB | ไม่มี cleanup | scheduler ลบทุก 6 ชม. |
| app.ts monolith | 5,896 บรรทัด | 4,936 + 4 route modules |

## 2. หลักฐาน Production

### Cookie
```text
Set-Cookie: nms_session=...; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800; Secure
Set-Cookie: nms_csrf=...; Path=/; SameSite=Lax; Max-Age=28800; Secure
```

### Headers
```text
Strict-Transport-Security: max-age=31536000; includeSubDomains
Content-Security-Policy: default-src 'self'; ...; frame-ancestors 'none'
```

### Git ใน API
```text
$ docker exec mcru-nms-api-1 git --version
git version 2.47.3
```

### Session cleanup
```text
[scheduler] started ... sessionCleanup=21600000ms
[scheduler] sessions deleted=2
```

### Internal token
```text
correct Bearer → 200
wrong Bearer   → 401
```

## 3. Environment ที่ต้องตั้ง

`.env.production`:

```dotenv
CADDYFILE=Caddyfile.prod
PUBLIC_URL=https://nms.example.ac.th
COOKIE_SECURE=true
```

## 4. Modules

```
apps/api/src/routes/
  system.ts    health/metrics/SSE
  auth.ts      login/logout/MFA/me
  diagrams.ts  Network Diagram
  users.ts     user/role admin
```

รายละเอียด: [11-refactor.md](11-refactor.md)

## 5. Tests

- typecheck 4/4
- tests 94/94
- security smoke (เพิ่ม web CSP)
- CSP UI smoke: login → `/diagrams` โหลดได้ ไม่มี CSP violation
- production HSTS/Cookie/Secure/Git ตรวจแล้ว

## 6. Harbor images

push แล้ว:

```text
harbor.mcru.ac.th/mcrunetwork/mcru-nms-api:phase7
  digest sha256:9f65d3359f2a6be476884ddf97807a33379dada93d6938bd5b992ddcd5d68711

harbor.mcru.ac.th/mcrunetwork/mcru-nms-web:phase7
  digest sha256:baa13164df8794c1fc39e86909f7b1b16eeacecb858a42e81ef1a0cff86db106
```

production stack ดึงจาก Harbor และ healthy แล้ว

## 7. ยังไม่ทำ

- CSP ยังใช้ `unsafe-inline` (Next inline bootstrap) — ควรใช้ nonce/hash
- Session cleanup interval 6h; ปรับได้ด้วย `SESSION_CLEANUP_INTERVAL_MS`
- app.ts ยังมี domain ที่ยังไม่แยก (incidents, discovery, IPAM, reports)
