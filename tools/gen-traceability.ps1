$ErrorActionPreference = 'Stop'
$root = 'D:\NMS_MCRU_deepseek\greenfield\docs\phase1'
$spec = Get-Content -LiteralPath (Join-Path $root '01-requirement-specification.md') -Encoding UTF8

$rows = New-Object System.Collections.Generic.List[object]
$rx = [regex]'^\|\s*((?:INV|FM|PM|CM|AM|SM|ALR|CHK|DSH|TOP|RPT|INT|ADM)-\d{2})\s*\|'
foreach ($l in $spec) {
  if ($rx.IsMatch($l)) {
    $p = $l.Trim().Trim('|') -split '\|' | ForEach-Object { $_.Trim() }
    if ($p.Count -ge 5) {
      $rows.Add([pscustomobject]@{ ID = $p[0]; Req = $p[1]; Ref = $p[2]; Pri = $p[3]; Phase = $p[4] })
    }
  }
}
Write-Output ("parsed rows: {0}" -f $rows.Count)

$groups = $rows | Group-Object { ($_.ID -split '-')[0] } | Sort-Object Name
$summary = foreach ($g in $groups) {
  [pscustomobject]@{
    Group = $g.Name; Count = $g.Count
    Must = @($g.Group | Where-Object { $_.Pri -eq 'M' }).Count
    Should = @($g.Group | Where-Object { $_.Pri -eq 'S' }).Count
    Could = @($g.Group | Where-Object { $_.Pri -eq 'C' }).Count
    P2 = @($g.Group | Where-Object { $_.Phase -match 'P2' }).Count
    P3 = @($g.Group | Where-Object { $_.Phase -match 'P3' }).Count
    P4 = @($g.Group | Where-Object { $_.Phase -match 'P4' }).Count
  }
}
$summary | Format-Table -AutoSize

$csv = foreach ($r in $rows) {
  [pscustomobject]@{
    'รหัส'         = $r.ID
    'ข้อกำหนด'      = $r.Req
    'อ้างอิงคู่มือ'   = $r.Ref
    'Pri'          = $r.Pri
    'Phase'        = $r.Phase
    'หน้าจอ'        = ''
    'API'          = ''
    'ตารางฐานข้อมูล' = ''
    'กรณีทดสอบ'     = ''
    'สถานะ'         = 'รอออกแบบ'
  }
}
$csv | Export-Csv -LiteralPath (Join-Path $root '04-traceability.csv') -NoTypeInformation -Encoding UTF8

$sb = New-Object System.Text.StringBuilder
[string[]] $lines = @(
  '# MCRU-NMS — Traceability Matrix (Phase 1 → 6)'
  ''
  '| รายการ | ค่า |'
  '|---|---|'
  '| ที่มา | สกัดจากตาราง FR ใน `01-requirement-specification.md` |'
  ("| จำนวน FR | {0} |" -f $rows.Count)
  '| สถานะ | เริ่มต้น — คอลัมน์ หน้าจอ/API/DB/Test เว้นว่างให้เติมใน Phase 2–6 |'
  '| ไฟล์ CSV | `04-traceability.csv` (UTF-8 BOM สำหรับ Excel) |'
  ''
  '## สรุปตามกลุ่ม'
  ''
  '| กลุ่ม | จำนวน | M | S | C | P2 | P3 | P4 |'
  '|---|---|---|---|---|---|---|---|'
)
foreach ($ln in $lines) { [void]$sb.AppendLine($ln) }

foreach ($s in $summary) {
  [void]$sb.AppendLine(("| {0} | {1} | {2} | {3} | {4} | {5} | {6} | {7} |" -f $s.Group, $s.Count, $s.Must, $s.Should, $s.Could, $s.P2, $s.P3, $s.P4))
}
$tM = @($rows | Where-Object { $_.Pri -eq 'M' }).Count
$tS = @($rows | Where-Object { $_.Pri -eq 'S' }).Count
$tC = @($rows | Where-Object { $_.Pri -eq 'C' }).Count
[void]$sb.AppendLine(("| **รวม** | **{0}** | **{1}** | **{2}** | **{3}** | | | |" -f $rows.Count, $tM, $tS, $tC))
[void]$sb.AppendLine('')
[void]$sb.AppendLine('## ตาราง Traceability')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('| รหัส | ข้อกำหนด | อ้างอิงคู่มือ | Pri | Phase | หน้าจอ | API | ตาราง DB | กรณีทดสอบ | สถานะ |')
[void]$sb.AppendLine('|---|---|---|---|---|---|---|---|---|---|')
foreach ($r in $rows) {
  $req = $r.Req -replace '\|', '/'
  [void]$sb.AppendLine(("| {0} | {1} | {2} | {3} | {4} | — | — | — | — | รอออกแบบ |" -f $r.ID, $req, $r.Ref, $r.Pri, $r.Phase))
}
[void]$sb.AppendLine('')
[void]$sb.AppendLine('> **กติกา:** ห้ามมีหน้าจอ/API/ตาราง DB/กรณีทดสอบ ที่ไม่ผูกกับรหัสในตารางนี้ และห้ามมีรหัสที่ไม่ถูกทดสอบเมื่อจบ Phase 6')

$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $root '04-traceability.md'), $sb.ToString(), $utf8)
Write-Output ("written: 04-traceability.md ({0} FR) and .csv" -f $rows.Count)
