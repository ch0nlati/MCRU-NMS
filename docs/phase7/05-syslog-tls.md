# C4 — Syslog TLS

| รายการ | สถานะ |
|---|---|
| TLS listener | **ผ่าน** — TLSv1.3 |
| Certificate chain verification | **ผ่าน** — CA ตรวจสอบได้ |
| Syslog ingestion ผ่าน TLS | **ผ่าน** — `received.tls=1` |
| Production mount/env | **เพิ่มแล้ว** |
| Certificate จาก CA มหาวิทยาลัย | **รอ external** |

## 1. Config

`deploy/.env.production`:

```env
SYSLOG_TLS_PORT=6514
SYSLOG_TLS_CERT=/run/secrets/syslog/server.crt
SYSLOG_TLS_KEY=/run/secrets/syslog/server.key
```

`docker-compose.prod.yml` mount:

```yaml
volumes:
  - ./certs:/run/secrets/syslog:ro
ports:
  - "${SYSLOG_TLS_PORT:-6514}:${SYSLOG_TLS_PORT:-6514}/tcp"
```

API เริ่ม TLS listener เมื่อมีทั้ง cert/key

## 2. Local CA test

สร้าง (ดู `deploy/certs/README.md`):

```powershell
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 3650 `
  -subj "/CN=MCRU-NMS Local CA"
openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr `
  -subj "/CN=localhost"
# SAN: DNS:localhost, DNS:syslog.nms.local, IP:127.0.0.1
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial `
  -out server.crt -days 825 -extfile san.cnf
```

ทดสอบ:

```powershell
bun run tools/syslog-tls-smoke.ts
```

ผลจริง:

```json
{"authorized":true,"protocol":"TLSv1.3","cipher":"TLS_AES_128_GCM_SHA256"}
```

Internal health:

```json
{"tls":true,"received":{"tls":1}}
```

## 3. Production

1. ขอ `server.crt`/`server.key` จาก CA ของมหาวิทยาลัย โดย SAN = hostname ที่อุปกรณ์ใช้
2. วางใน `deploy/certs/`
3. ตั้ง firewall เปิด 6514 เฉพาะ subnet อุปกรณ์
4. ตั้ง client/rsyslog ให้ตรวจ CA และใช้ `@@hostname:6514` (TLS)
5. Rotate certificate ก่อนหมดอายุ

> ปัจจุบันเป็น **server TLS** (client ตรวจ server) — ถ้าต้องการ mutual TLS (server ตรวจ client cert) ต้องเพิ่ม `ca` + `requestCert` ใน `startSyslogTlsListener` และแจก client cert
