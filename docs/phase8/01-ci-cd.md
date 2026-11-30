# CI/CD

## 1. CI — `.github/workflows/ci.yml`

Trigger: push `main/develop`, pull request

ขั้นตอน:

1. PostgreSQL 16 service (`nms_test`)
2. Bun 1.4.2 + `bun install --frozen-lockfile`
3. `prisma generate` + `migrate deploy` (2 migrations)
4. Seed ข้อมูลทดสอบ
5. Typecheck 4 packages
6. Unit/API tests
7. Web production build
8. Docker build API/Web (ไม่ push)
9. Trivy scan API/Web (`CRITICAL,HIGH`, block merge)

> Baseline 30 พ.ย. 2569: API 0/0, Web 0/0 — ดู [09-trivy-baseline.md](09-trivy-baseline.md)

ใช้ฟรีบน GitHub-hosted runner ไม่ต้องมี secret

### รันแทน CI บนเครื่อง

```powershell
$env:DATABASE_URL='postgresql://nms:nms@127.0.0.1:55432/nms_test?schema=public'
$env:INTERNAL_TOKEN='test-token'
$env:MASTER_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
$env:NODE_ENV='test'
bun run db:migrate
bun run db:seed
bun run typecheck
bun test --timeout 30000 packages apps/api
bun run --cwd apps/web build
```

## 2. CD — `.github/workflows/deploy.yml`

Trigger: tag `v*` หรือ `workflow_dispatch`

1. Build/push:
   - `ghcr.io/<owner>/<repo>/api:<tag>`
   - `ghcr.io/<owner>/<repo>/web:<tag>`
2. SSH ไป production:
   - `docker compose pull`
   - `up -d --no-build`
   - API `migrate:deploy` อัตโนมัติตอน start

### Secrets ที่ต้องตั้ง

| Secret | ใช้ |
|---|---|
| `DEPLOY_HOST` | hostname/IP |
| `DEPLOY_USER` | ssh user |
| `DEPLOY_SSH_KEY` | private key |
| `DEPLOY_PATH` | path compose บน server |
| `GHCR_TOKEN` | token อ่าน GHCR (read:packages) |

`GITHUB_TOKEN` ใช้ push GHCR ภายใน workflow

### Release

```bash
git tag v0.2.0
git push origin v0.2.0
```

> ถ้า repo หลักอยู่ที่ `D:\NMS_MCRU_deepseek` ให้ย้าย `.github/workflows/` ไปที่ root ของ repo หรือใช้ greenfield เป็น repo แยก

## 3. Rollback

```bash
export API_IMAGE=ghcr.io/.../api:v0.1.0
export WEB_IMAGE=ghcr.io/.../web:v0.1.0
docker compose ... up -d --no-build api web
```

Migration group เป็น additive (เพิ่ม column) → image เก่ายังอ่าน schema ใหม่ได้
