# Phase 8 — Operations Automation

| ส่วน | สถานะ |
|---|---|
| CI/CD (GitHub Actions) | เพิ่ม workflow แล้ว |
| Automated daily backup | container + cron 02:15 UTC |
| Backup retention | 14 วัน (ตั้งค่าได้) |
| DR rehearsal | restore เข้า staging + login/API ผ่าน |
| Alert delivery | Alertmanager → local sink ผ่าน |
| Security scan | Trivy: API **0 critical / 0 high**; Web **0 critical / 0 high**; CI block critical+high |
| Performance | baseline p95 10.29 ms; stress 20 VUs 1,161 req/s p95 39.35 ms; 50 VUs p95 90.45 ms, 0 fail |
| Hardening | healthchecks, dependency order, non-root API, no-new-privileges, log rotation |
| Monitoring | Prometheus + Alertmanager + Node Exporter + Blackbox |
| Grafana | `127.0.0.1:3001` + dashboard provisioned |
| Metrics | `/internal/metrics` (internal only) |
| Alert rules | 8 rules |
| Production verification | ผ่าน |

เอกสารย่อย:
- [CI/CD](01-ci-cd.md)
- [Backup/Restore](02-backup.md)
- [Monitoring/Alerts](03-monitoring.md)
- [Verification evidence](04-verification.md)
- [Operations runbook](05-runbook.md)
- [DR restore rehearsal](06-dr-rehearsal.md)
- [Performance baseline](07-performance.md)
- [Production hardening](08-hardening.md)
- [Trivy baseline](09-trivy-baseline.md)
- [GitLab CI/CD](10-gitlab-ci.md)
- [app.ts Domain Refactor](11-refactor.md)
- [Security hardening fixes](12-security-fixes.md)
- [Server deployment](13-server-deployment.md)

## หลักการ

- CI รันทุก push/PR: typecheck → tests → web build → docker build
- CD จาก tag `v*` → push GHCR → SSH deploy → `migrate:deploy` อัตโนมัติ
- Backup เป็น sidecar container ไม่ผูกกับ process ของ API
- Monitoring แยก compose และ bind เฉพาะ `127.0.0.1`
- Metrics endpoint ไม่ถูก expose ผ่าน Caddy

## คำสั่งหลัก

```powershell
# production
docker compose -f deploy/docker-compose.prod.yml `
  -f deploy/docker-compose.prebuilt.yml `
  --env-file deploy/.env.production up -d --no-build

# backup sidecar
docker compose -f deploy/docker-compose.backup.yml `
  --env-file deploy/.env.production up -d

# monitoring
docker compose -f deploy/docker-compose.monitoring.yml --env-file deploy/.env.production up -d
```
