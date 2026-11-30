# app.ts Domain Refactor

## 1. ก่อน/หลัง

| รายการ | ก่อน | หลัง |
|---|---:|---:|
| `apps/api/src/app.ts` | 5,896 บรรทัด | **4,936 บรรทัด** |
| route modules | 0 | **4** |
| helper module | 0 | **1** |

## 2. Modules ที่แยกแล้ว

```
apps/api/src/
  app.ts                 # composition + hooks + remaining domains
  helpers.ts             # clientIp, pageParams, meta, cookies, auth helpers
  internalAuth.ts        # timing-safe Bearer token
  sessionCleanup.ts      # prune expired/revoked sessions
  routes/
    system.ts            # health, metrics, SSE, event status
    auth.ts              # login/logout/MFA/me
    diagrams.ts          # Network Diagram CRUD + graph/validate
    users.ts             # user/role administration
```

## 3. หลักการ

- Route module = `new Elysia({ name })` + domain routes
- app.ts ใช้ `.use(systemRoutes())`, `.use(authRoutes(...))`, `.use(diagramRoutes())`, `.use(userRoutes())`
- Parent hooks (`onBeforeHandle` CSRF, UUID guard, `onAfterResponse`) ยังมีผลกับ plugin routes
- Helper ที่ใช้ร่วมอยู่ใน `helpers.ts`
- Internal token ตรวจด้วย SHA-256 + `timingSafeEqual`
- Scheduler ลบ session หมดอายุ/revoked ทุก 6 ชั่วโมง (`SESSION_CLEANUP_INTERVAL_MS`)

## 4. การตรวจสอบ

- typecheck 4/4
- tests **94/94**
- GitHub Actions ผ่าน (run ล่าสุด)
- security smoke 20/20 (เพิ่ม web CSP แล้ว)
- Trivy API/Web 0 critical / 0 high

## 5. งานที่ยังเหลือ

`app.ts` ยังมี domain ใหญ่ที่ยังไม่แยก:

- incidents / alerts / rules
- discovery / topology
- IPAM / accounting
- reports / legal / security
- integrations / config / changes

แผนถัดไป: แยกตามลำดับความเสี่ยง โดยเริ่มจาก reports/legal (มี PDF/export) และ IPAM
