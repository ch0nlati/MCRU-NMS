# Server Deployment — 10.190.0.228

## 1. ที่ตั้ง

| รายการ | ค่า |
|---|---|
| Host | `10.190.0.228` |
| Hostname | `clubfriday` |
| Path | `/opt/mcru-nms` |
| Deploy user | `chonlati` (docker group) |
| URL ชั่วคราว | `https://10.190.0.228:8443/login` |

## 2. Ports

Server มี Nginx Proxy Manager จอง `80/443` อยู่ จึงไม่ให้ Caddy ชน:

| Service | Host port |
|---|---:|
| Caddy HTTP | `8081` |
| Caddy HTTPS | `8443` |
| NPM | `80/443` |

ใช้ `CADDYFILE=Caddyfile.internal`, `CADDY_HTTP_PORT=8081`, `CADDY_HTTPS_PORT=8443`

## 3. Env

ไฟล์จริง (ไม่ commit):

```text
/opt/mcru-nms/deploy/.env.production
```

สิทธิ์ `600` เจ้าของ `chonlati`

ค่าหลัก:

```dotenv
PUBLIC_URL=https://10.190.0.228:8443
COOKIE_SECURE=true
ALLOW_PROD_DISCOVERY=true
CADDYFILE=Caddyfile.internal
CADDY_HTTP_PORT=8081
CADDY_HTTPS_PORT=8443
API_IMAGE=harbor.mcru.ac.th/mcrunetwork/mcru-nms-api:phase7
WEB_IMAGE=harbor.mcru.ac.th/mcrunetwork/mcru-nms-web:phase7
```

## 4. Certificate

```bash
cd /opt/mcru-nms
openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout deploy/certs/server.key \
  -out deploy/certs/server.crt \
  -days 365 -subj '/CN=10.190.0.228' \
  -addext 'subjectAltName=IP:10.190.0.228,DNS:clubfriday'
chmod 600 deploy/certs/server.key
```

Caddy mount `./certs:/certs:ro`

## 5. Seed

```bash
P=$(cat /root/mcru-admin-password)
docker compose ... run --rm -e SEED_PASSWORD="$P" -e ALLOW_PROD_SEED=true api bun run db:seed
```

หลัง seed เปลี่ยนรหัสผู้ใช้ทั้งหมด:

```bash
docker exec -e P="$P" mcru-nms-api-1 bun -e \
'import {prisma} from "@mcru/db"; const h=await Bun.password.hash(process.env.P,{algorithm:"argon2id"}); await prisma.user.updateMany({data:{passwordHash:h}});'
```

รหัส admin เก็บที่ `/root/mcru-admin-password` (600)

## 6. Deploy

```bash
cd /opt/mcru-nms
docker compose -f deploy/docker-compose.prod.yml \
  -f deploy/docker-compose.prebuilt.yml \
  --env-file deploy/.env.production pull api web
docker compose -f deploy/docker-compose.prod.yml \
  -f deploy/docker-compose.prebuilt.yml \
  --env-file deploy/.env.production up -d --no-build
```

## 7. ตรวจ

```bash
curl -sk https://10.190.0.228:8443/api/v1/health
curl -skI https://10.190.0.228:8443/login
```

## 8. ยังเหลือ

- NPM proxy host + domain จริง (ใช้ NPM จัดการ TLS)
- เปลี่ยน `PUBLIC_URL` เมื่อได้ domain
- เปลี่ยน certificate เป็นของมหาวิทยาลัย
- Harbor project ควรเป็น Private + robot account
- ลบข้อมูล demo/simulated ก่อน production
