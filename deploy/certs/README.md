# Syslog TLS Certificates

โฟลเดอร์นี้สำหรับ certificate/key ของ Syslog TLS (API container mount ที่ `/run/secrets/syslog`)

ไฟล์ที่ต้องมี:

| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `server.crt` | certificate ของ syslog endpoint |
| `server.key` | private key (ห้าม commit) |
| `ca.crt` | CA ที่ client ใช้ตรวจสอบ (ถ้า internal CA) |

## Production

ขอ certificate จาก CA ของมหาวิทยาลัย/องค์กร โดยมี SAN เป็น hostname ที่อุปกรณ์จะเชื่อม เช่น `syslog.nms.mcru.ac.th`

จากนั้นตั้งใน `deploy/.env.production`:

```env
SYSLOG_TLS_PORT=6514
SYSLOG_TLS_CERT=/run/secrets/syslog/server.crt
SYSLOG_TLS_KEY=/run/secrets/syslog/server.key
```

และ mount:

```yaml
volumes:
  - ./certs:/run/secrets/syslog:ro
```

## Local test (internal CA)

สร้างด้วย `openssl` (ดู `docs/phase7/03-tls.md`) — certificate ที่สร้างเองใช้ทดสอบเท่านั้น ไม่ควรใช้ production
