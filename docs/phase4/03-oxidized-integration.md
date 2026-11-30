# การเชื่อม Oxidized → MCRU-NMS (P4f)

## ภาพรวม

```
อุปกรณ์ --SSH/SNMP--> Oxidized --hook (curl)--> POST /internal/configs/:deviceId
                                                    |
                                                    +--> ConfigBackup (DB, SHA-256)
                                                    +--> Git repo (commit ต่อครั้ง)
```

- Oxidized ยังไม่ถูกติดตั้งในชุดพัฒนา — ระบบรองรับทั้ง **อัปโหลด manual** (หน้า Change detail) และ **webhook ภายใน** สำหรับ Oxidized
- ทุกครั้งที่บันทึกจะได้ commit hash 1 ค่า เก็บใน `config_backups.git_commit`
- Git repo เริ่มต้นที่ `var/config-repo` (ตั้ง `CONFIG_REPO_PATH` ได้) และถูก ignore จาก Git ของโปรเจกต์

## สัญญา API

```http
POST /internal/configs/:deviceId
Authorization: Bearer <INTERNAL_TOKEN>
Content-Type: application/json

{ "filename": "sim-core-01.cfg", "content": "hostname sim-core-01\n...\n" }
```

- `deviceId` = UUID ของอุปกรณ์ในทะเบียน (ไม่ใช่ชื่อ)
- จำกัด `content` ≤ 200,000 ตัวอักษร, `filename` ≤ 200
- สำเร็จ → `{ data: { id, sha256, gitCommit, capturedAt } }`
- ผิดพลาด → 400/401/404/503 พร้อม `title`/`detail`

## ตัวอย่าง hook ของ Oxidized

สร้างสคริปต์ `~/.config/oxidized/hook/mcru_nms.rb`:

```ruby
require "net/http"
require "json"

class McruNms < Oxidized::Hook
  def run(node)
    device_id = ENV.fetch("MCRU_DEVICE_ID") # map จากชื่อ node → UUID ในทะเบียน
    uri = URI("http://127.0.0.1:4000/internal/configs/#{device_id}")
    req = Net::HTTP::Post.new(uri)
    req["Authorization"] = "Bearer #{ENV.fetch('INTERNAL_TOKEN')}"
    req["Content-Type"] = "application/json"
    req.body = JSON.generate(filename: "#{node.name}.cfg", content: node.output)
    Net::HTTP.start(uri.hostname, uri.port) { |http| http.request(req) }
  end
end
```

เปิดใช้ใน `~/.config/oxidized/config`:

```yaml
hooks:
  mcru_nms:
    type: mcru_nms
```

> ในระบบจริงควรมี mapping ชื่อ node → device UUID (เช่น ตาราง `devices.name`) และเรียกผ่าน reverse proxy/Caddy ที่ตรวจ token

## ความปลอดภัย

- endpoint `/internal/*` ยกเว้น CSRF แต่บังคับ Bearer `INTERNAL_TOKEN` — ห้ามเปิดพอร์ต API สู่อินเทอร์เน็ตโดยตรง
- Git repo อยู่นอก web root (`var/`), commit ด้วย identity คงที่ `MCRU-NMS Config Store`
- ยังไม่เข้ารหัส content at-rest และยังไม่มี retention/rotatation — งาน P4g/Phase 5

## ทดสอบด้วยมือ

```powershell
$device = (Invoke-RestMethod -Headers @{ cookie = $cookie } http://127.0.0.1:4000/api/v1/devices?search=sim-core-01).data[0]
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4000/internal/configs/$($device.id)" `
  -Headers @{ Authorization = 'Bearer dev-internal-token-change-me' } `
  -ContentType 'application/json' `
  -Body '{"filename":"sim-core-01.cfg","content":"hostname sim-core-01\nend\n"}'
```

จากนั้นดู `git -C var/config-repo log --oneline` และเปิด Change detail → Backup จะแสดง commit hash
