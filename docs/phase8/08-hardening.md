# Production Hardening

## 1. Container health

| Service | Healthcheck | depends_on |
|---|---|---|
| db | `pg_isready` | — |
| api-init | one-shot chown `/data` | — |
| api | `bun fetch /internal/health` | db healthy + api-init completed |
| web | `wget /login` | api healthy |
| caddy | — | web + api healthy |

ผลหลัง deploy:

```
api     Up (healthy)  uid=1000(bun)
web     Up (healthy)
db      Up (healthy)
caddy   Up
api-init Exited (0)
```

## 2. Non-root API

- API รันด้วย `user: "1000:1000"` (bun)
- `api-init` chown named volume `/data` ก่อน API start
- ทดสอบ:
  - health 200, login 200
  - PDF report export เป็น `%PDF-` 115,136 bytes
  - เขียนไฟล์ใน `/data` ได้
  - `prisma migrate deploy` ทำงาน
- Chromium ใช้ `--no-sandbox` ตามเดิม (isolated container)

## 3. Security options
- `security_opt: no-new-privileges:true` สำหรับ api/web/caddy
- API/Web/Caddy ไม่ได้รัน privileged
- Metrics endpoint `/internal/metrics` ไม่ผ่าน Caddy (`404` จากภายนอก)
- Caddy เพิ่ม HSTS/X-Frame/X-Content-Type/Referrer/Permissions

## 4. Logging

json-file driver พร้อม rotation:

```yaml
logging:
  driver: json-file
  options:
    max-size: "20m"
    max-file: "5"
```

ใช้กับ db/api/web/caddy → จำกัด disk ต่อ service

## 5. Startup ordering

```
db healthy → api-init (chown /data) → api healthy → web healthy → caddy
```

ลดปัญหา web เริ่มก่อน API พร้อม และ Caddy เริ่มก่อน upstream

## 6. ตรวจ

```powershell
docker inspect -f '{{.State.Health.Status}}' mcru-nms-api-1
docker exec mcru-nms-api-1 id
docker inspect -f '{{.HostConfig.SecurityOpt}}' mcru-nms-api-1
docker inspect -f '{{.HostConfig.LogConfig}}' mcru-nms-api-1
curl.exe -sk -o NUL -w "%{http_code}" https://localhost/internal/metrics
```

ผล: `healthy` / `uid=1000(bun)` / `[no-new-privileges:true]` / `json-file max 20m x 5` / `404`

## 7. ยังไม่ทำ

- Read-only root filesystem
- Seccomp/custom AppArmor
- mTLS ระหว่าง service

## 8. Security fixes ล่าสุด

- Cookie production บังคับ `Secure` (`COOKIE_SECURE=true`)
- Web CSP + HSTS ผ่าน Caddyfile.prod
- API image มี `git` สำหรับ Config Backup
- Internal token ใช้ `timingSafeEqual`
- Session หมดอายุถูกลบโดย scheduler

รายละเอียด: [12-security-fixes.md](12-security-fixes.md)
