# GitLab CI/CD

GitLab project: `https://gitlab.mcru.ac.th/network/MCRU-NMS`  
GitLab user: `chonlati`

> URL ตอบ `404` เมื่อยังไม่ authenticate — เป็นพฤติกรรมปกติของ private project
> ยังไม่มี git repo/remote ภายใน `greenfield`; ต้อง init/push ก่อน pipeline ทำงาน

## 1. Pipeline `.gitlab-ci.yml`

| Stage | Job | รายละเอียด |
|---|---|---|
| verify | `verify` | PostgreSQL service + Bun; migrate/seed/typecheck/tests/web build |
| build | `build-api`, `build-web` | Docker-in-Docker build → GitLab Registry |
| scan | `scan-api`, `scan-web` | Trivy CRITICAL/HIGH → block |
| deploy | `deploy` | manual, SSH ไป production |

Image path ถูก lowercase อัตโนมัติ (`MCRU-NMS` → `mcru-nms`) เพราะ Docker registry ต้องเป็นตัวพิมพ์เล็ก

## 2. CI/CD Variables ที่ต้องตั้ง

ไปที่ **Settings → CI/CD → Variables**:

| Variable | Type | หมายเหตุ |
|---|---|---|
| `DEPLOY_HOST` | Variable | hostname/IP production |
| `DEPLOY_USER` | Variable | ssh user |
| `DEPLOY_SSH_KEY` | **File** / Variable | private key (masked) |
| `DEPLOY_PATH` | Variable | path ที่มี compose |
| `DEPLOY_REGISTRY_TOKEN` | Variable (masked) | token สำหรับ `docker login` บน server |

`CI_REGISTRY_USER`, `CI_REGISTRY_PASSWORD`, `CI_REGISTRY_IMAGE`, `CI_COMMIT_SHA` GitLab ให้อัตโนมัติ

## 3. GitLab Runner

ต้องใช้ runner ที่:

- Docker executor
- privileged = true (สำหรับ dind)
- network เข้า GitLab + registry + production SSH

ตัวอย่าง `config.toml`:

```toml
[[runners]]
  name = "mcru-nms-docker"
  executor = "docker"
  [runners.docker]
    image = "docker:27"
    privileged = true
    volumes = ["/certs/client", "/cache"]
```

## 4. Push ครั้งแรก

```powershell
cd D:\NMS_MCRU_deepseek\greenfield
git init
git add .
git commit -m "MCRU-NMS Phase 1-8 + GitLab CI"
git branch -M main
git remote add origin https://gitlab.mcru.ac.th/network/MCRU-NMS.git
git push -u origin main
```

> ก่อน push ตรวจว่า `deploy/.env.production`, `deploy/certs/*.key`, `.tmp/`, `backups/` ไม่ถูก track (มีใน `.gitignore` แล้ว)
> ต้องมี GitLab Personal Access Token หรือใช้ credential manager; ไม่ควรใส่ password/token ใน chat หรือ commit

## 5. Deploy

1. pipeline บน `main` ผ่าน verify/build/scan
2. กด **deploy** แบบ manual
3. ตรวจ:
   - `https://<domain>/login` 200
   - API healthy
   - Trivy 0/0

## 6. ข้อจำกัด

- ยังไม่ได้ push ขึ้น GitLab จากเครื่องนี้ (ไม่มี credential)
- URL 404 ต้องยืนยันว่า project มีอยู่และ user `chonlati` มีสิทธิ์
- Runner ต้องมี privileged mode สำหรับ Docker build
- Production ต้อง login GitLab Registry ได้
