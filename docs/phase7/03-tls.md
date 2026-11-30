# C1 — Production TLS / Domain

| รายการ | สถานะ |
|---|---|
| Caddy config สำหรับ domain จริง | **ผ่าน** — `deploy/Caddyfile.prod` valid |
| TLS 1.2/1.3 + HSTS | **กำหนดแล้ว** |
| HTTPS local | **ผ่าน** — 200, HTTP → 308 |
| ACME certificate จริง | **รอ external** — ต้องมี DNS + email จริง |

## 1. Production config

ใช้ `deploy/Caddyfile.prod`:

```env
DOMAIN=nms.nmsmcru.ac.th
ACME_EMAIL=admin@nmsmcru.ac.th
CADDYFILE=Caddyfile.prod
```

Caddy จะขอ certificate จาก Let's Encrypt/ACME อัตโนมัติเมื่อ:
1. DNS A/AAAA ของ `DOMAIN` ชี้มา server
2. port 80/443 เปิดจาก internet
3. email ถูกต้อง

Headers ที่ตั้ง:
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy`
- ไม่ส่ง `Server`

## 2. ทดสอบ config

```powershell
docker run --rm -e DOMAIN=nms.nmsmcru.ac.th -e ACME_EMAIL=admin@nmsmcru.ac.th `
  -v "${PWD}\deploy\Caddyfile.prod:/etc/caddy/Caddyfile:ro" `
  caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
```

ผล: `Valid configuration`

ทดสอบ headers ด้วย Caddyfile.prod (localhost, พอร์ต 8443):

```powershell
curl.exe -skI https://localhost:8443/login
```

```text
HTTP/1.1 200 OK
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), microphone=(), camera=()
```

## 3. หลัง DNS พร้อม

```powershell
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.prebuilt.yml `
  --env-file deploy/.env.production up -d --no-build
curl.exe -I https://nms.nmsmcru.ac.th/login
```

ตรวจ:
- certificate issuer = public CA
- HTTP redirect 308
- HSTS header
- `/internal/*` = 404

> C1 จะปิดสมบูรณ์เมื่อมี **domain/DNS และ certificate จาก public CA จริง** — โค้ด/config พร้อมแล้ว แต่ไม่สามารถออก certificate แทนเจ้าของ domain ได้
