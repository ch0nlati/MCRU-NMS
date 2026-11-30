# C1/C3/C4 + UAT — Closure Status

| ข้อ | Technical | External | สถานะ |
|---|---|---|---|
| C1 Domain/TLS | **ผ่าน** — Caddyfile.prod valid, TLS 1.2/1.3, HSTS | รอ public DNS + ACME certificate | **Conditional** |
| C3 Wazuh | **ผ่าน** — adapter + field mapping + mock test | รอ Wazuh manager จริง | **Conditional** |
| C4 Syslog TLS | **ผ่าน** — TLSv1.3 + CA verification + compose mount | รอ certificate จาก CA มหาวิทยาลัย | **Conditional** |
| UAT sign-off | **หลักฐาน automated ครบ** | รอผู้มีอำนาจลงนาม | **Conditional** |

## หลักฐาน

### C1

```text
caddy validate: Valid configuration
HTTP/1.1 200 OK
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
```

### C3

- `apps/api/src/siem.test.ts` ผ่าน
- Wazuh `rule.level=12` → `critical`
- `agent.name` → Device
- sync ซ้ำ → update ไม่ duplicate

### C4

```json
{"authorized":true,"protocol":"TLSv1.3","cipher":"TLS_AES_128_GCM_SHA256"}
```

- API health: `tls=true`
- compose: `6514/tcp`, mount `./certs:/run/secrets/syslog:ro`

### UAT

- Typecheck 4/4
- Tests 94/94
- E2E 32 ภาพ
- Responsive 21 หน้า
- Security 20/20
- Backup 48 tables
- PDF ไทย `%PDF-`

## สิ่งที่ต้องส่งเพื่อปิดสมบูรณ์

1. **C1** — domain ที่จะใช้ + สิทธิ์ DNS/ACME email หรือ certificate/key จาก CA
2. **C3** — Wazuh URL + read-only username/password
3. **C4** — `server.crt`/`server.key` จาก CA มหาวิทยาลัย (หรือ server name ที่ต้องการ)
4. **UAT** — ชื่อ/ตำแหน่ง/วันที่ของผู้ลงนาม และผลตรวจแต่ละข้อ

> ระบบไม่สามารถออก certificate แทนเจ้าของ domain หรือลงนาม UAT แทนผู้มีอำนาจได้

