# Docker Image Rebuild — Phase 2 Features

| รายการ | ค่า |
|---|---|
| วันที่ | 29 พฤศจิกายน 2569 |
| API image | `mcru-nms-api:phase7` (`0f34751504e7`, 1.87 GB) |
| Web image | `mcru-nms-web:phase7` (`0216890eff31`, 361 MB) |
| Compose | `deploy/docker-compose.prod.yml` + `deploy/docker-compose.prebuilt.yml` |

## สิ่งที่รวมใน image

- Network Diagram: resize/group/auto-layout/PDF/live sync
- Migration `20261128160000_diagram_groups`
- Thai app source (ตรวจไม่พบ mojibake)
- Chromium + Thai fonts + `net-snmp` (API)
- Syslog TLS 6514
- Web bundle มี `Ungroup`, `Group label`, `Auto layout`, `PDF`

## คำสั่ง

```powershell
docker build -f deploy/Dockerfile.api -t mcru-nms-api:phase7 .
docker build -f deploy/Dockerfile.web -t mcru-nms-web:phase7 `
  --build-arg API_INTERNAL_URL=http://api:4000 .

docker compose -f deploy/docker-compose.prod.yml `
  -f deploy/docker-compose.prebuilt.yml `
  --env-file deploy/.env.production up -d --no-build
```

## ผลตรวจหลัง rebuild

- `Applying migration 20261128160000_diagram_groups` สำเร็จ
- `_prisma_migrations` = **2**
- `diagram_nodes.parentId` มีอยู่จริง
- HTTPS `/login` = 200, `/api/v1/health` = 200
- Syslog TLS listener 6514 เริ่มทำงาน
- API image มี `parentId` schema + `diagramPayload` SSE
- API image มี `/internal/metrics` (Prometheus)
- Prometheus scrape `mcru-api` = UP, `mcru_db_up` = 1
- Backup heartbeat scrape ผ่าน node-exporter

## Production UI UAT

ทดสอบบน `https://localhost` ด้วย Chrome (ignore self-signed):

- login production admin
- `/diagrams` → สร้าง diagram → เพิ่ม 2 nodes
- Auto layout → Group → Save (version 2)
- Export PDF → ได้ **3,228,920 bytes** `%PDF-`
- ลบ diagram → เหลือ 0 รายการ
- `_prisma_migrations` = 2, `parentId` พร้อมใช้

หลักฐาน:
- `docs/phase7/09-prod-uat-diagram.png`
- `docs/phase7/09-prod-uat-diagram.pdf`

> หลังตรวจได้หยุด stack Prod local (เก็บ volume) ตามเดิม
