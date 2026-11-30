# Trivy Baseline & Security Policy

## 1. Initial baseline

Scan ด้วย `aquasec/trivy:0.58.0`, `CRITICAL,HIGH`, ignore unfixed:

| Image | CRITICAL | HIGH | รวม |
|---|---:|---:|---:|
| API ก่อนแก้ | 3 | 23 | 26 |
| Web ก่อนแก้ | 0 | 8 | 8 |

CRITICAL มาจาก `perl-base` (CVE-2026-13221 / 42496 / 8376)  
HIGH มาจาก `postcss`, `xlsx`, `deepmerge-ts`, `effect`, `undici`, `brace-expansion`

## 2. Remediation

1. **apt upgrade** ใน API image → ปิด `perl-base` critical
2. **xlsx 0.20.2** จาก SheetJS CDN → ปิด CVE-2023-30533 / CVE-2024-22363
3. **API image slim** — ไม่ติดตั้ง web workspace → เอา Next/postcss ออกจาก API
4. **Web image** — ลบ npm/npx/corepack ออกจาก runtime → เอา undici/brace-expansion ที่ bundled มากับ npm ออก
5. **Overrides** ที่ทดสอบ build/tests/Prisma/PDF ผ่าน:
   - `next.postcss = 8.5.18`
   - `effect = 3.22.1`
   - `deepmerge-ts = 8.0.0`

## 3. Final scan

| Image | ID | CRITICAL | HIGH | รวม |
|---|---|---:|---:|---:|
| API | `0f34751504e7` | **0** | **0** | **0** |
| Web | `0216890eff31` | **0** | **0** | **0** |

Image size:
- API: **1.87 GB** (จาก 2.6 GB)
- Web: **361 MB**

Regression ที่ตรวจหลังเปลี่ยน:
- typecheck 4/4
- API tests 94/94
- web production build ผ่าน
- `prisma generate` / `migrate status` ผ่าน
- production login 200 / health 200
- PDF report `%PDF-` 115,136 bytes

## 4. CI policy

`ci.yml` สแกน API/Web ด้วย Trivy:

- `severity: CRITICAL,HIGH`
- `ignore-unfixed: true`
- **`exit-code: 1`** → block merge ทั้ง critical และ high
- Baseline ปัจจุบัน 0/0 จึงไม่เกิด false block

## 5. คำสั่ง scan

```powershell
docker run --rm `
  -v //var/run/docker.sock:/var/run/docker.sock `
  -v trivy-cache:/root/.cache/trivy `
  -v "${PWD}\.tmp\trivy:/out" `
  aquasec/trivy:0.58.0 image `
  --severity CRITICAL,HIGH --ignore-unfixed `
  --format json --output /out/api.json `
  mcru-nms-api:phase7
```

## 6. ข้อจำกัด

- Trivy DB ณ 30 พ.ย. 2569
- Overrides เป็น pinned version; ต้องตรวจเมื่อ Next/Prisma อัปเกรด
- ควรสแกนซ้ำทุกสัปดาห์/ก่อน release
