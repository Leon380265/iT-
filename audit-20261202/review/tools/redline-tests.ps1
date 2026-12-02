#requires -Version 5.1
<#!
  redline-tests.ps1 —— 三条红线告警的「正向（应报警）+ 反向（不应误报）」离线测试
  做法：把 obs-probe.ps1 复制到临时沙箱，仅把 $base / $outDir 换到沙箱，其它逻辑逐字保留。
  不触碰 D:\iT\dsh-home 生产目录，不启动 DSH。
#>
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:TEMP 'redline-tests-20261202'
if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
New-Item -ItemType Directory -Path $root | Out-Null

$srcProbe = 'D:\iT\audit-archive-20261202\obs-probe.ps1'
$probeText = Get-Content -LiteralPath $srcProbe -Raw -Encoding utf8
$base = Join-Path $root 'base'
$outDir = Join-Path $root 'observation'
New-Item -ItemType Directory -Path $base, $outDir | Out-Null
$probeText = $probeText.Replace('$base = ''D:\iT\dsh-home\im-bridge''', '$base = ''' + $base + '''')
$probeText = $probeText.Replace('$outDir = ''D:\iT\audit-archive-20261202\observation''', '$outDir = ''' + $outDir + '''')
$probeSandbox = Join-Path $root 'obs-probe-sandbox.ps1'
[IO.File]::WriteAllText($probeSandbox, $probeText, (New-Object System.Text.UTF8Encoding($true)))

# 沙箱基线：索引=生产索引原件副本；settings 六开关全 false；无 install-journal
Copy-Item -LiteralPath 'D:\iT\dsh-home\im-bridge\importance-index.json' -Destination (Join-Path $base 'importance-index.json')
$settings = @'
{"agentIsolation":{"enabled":false},"handoffMemo":{"enabled":false},"soulDistill":{"enabled":false},"memory":{"importanceIndex":false,"importanceFilter":false},"reliability":{"unhandledGuard":false}}
'@
[IO.File]::WriteAllText((Join-Path $base 'settings.json'), $settings, (New-Object System.Text.UTF8Encoding($false)))

function Run-Probe([string]$tag) {
  & 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' -NoProfile -ExecutionPolicy Bypass -File $probeSandbox -Tag $tag | Out-Null
  $f = Get-ChildItem -LiteralPath $outDir -Filter "probe-$tag-*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  return (Get-Content -LiteralPath $f.FullName -Raw -Encoding utf8 | ConvertFrom-Json)
}

$results = @()
function Add-Result($name, $snap, $expectCount, $expectPattern) {
  $alerts = @($snap.alerts)
  $pass = ($alerts.Count -eq $expectCount)
  if ($expectPattern) { $pass = $pass -and (@($alerts | Where-Object { $_ -match $expectPattern }).Count -ge 1) }
  $script:results += [ordered]@{ case = $name; expectAlerts = $expectCount; actualAlerts = $alerts; pass = $pass }
}

# 反向：全部正常 → 0 告警
Add-Result 'R0 正常沙箱（不应误报）' (Run-Probe 'r0') 0 $null

# 红线一正向：索引内容被改 → 必须报警
$idx = Join-Path $base 'importance-index.json'
$bytes = [IO.File]::ReadAllBytes($idx); $bytes[$bytes.Length - 2] = [byte]([int]$bytes[$bytes.Length - 2] -bxor 1)
[IO.File]::WriteAllBytes($idx, $bytes)
Add-Result 'R1 索引被改（红线一，应报警）' (Run-Probe 'r1') 1 'importance-index'

# 恢复索引；红线二正向：开一个开关 → 必须报警
Copy-Item -LiteralPath 'D:\iT\dsh-home\im-bridge\importance-index.json' -Destination $idx -Force
$s2 = $settings.Replace('"importanceFilter":false', '"importanceFilter":true')
[IO.File]::WriteAllText((Join-Path $base 'settings.json'), $s2, (New-Object System.Text.UTF8Encoding($false)))
Add-Result 'R2 开关被开（红线二，应报警）' (Run-Probe 'r2') 1 '开关'

# 恢复开关；红线三正向：出现 install-journal 记录 → 必须报警
[IO.File]::WriteAllText((Join-Path $base 'settings.json'), $settings, (New-Object System.Text.UTF8Encoding($false)))
New-Item -ItemType Directory -Path (Join-Path $base 'install-journal') -Force | Out-Null
'{"changeId":"TEST","status":"completed"}' | Set-Content -LiteralPath (Join-Path $base 'install-journal\install-2026-12-02.jsonl') -Encoding utf8
Add-Result 'R3 装配日志出现（红线三，应报警）' (Run-Probe 'r3') 1 'install-journal'

# 反向：清空装配日志目录、索引/开关复原 → 0 告警
Remove-Item -LiteralPath (Join-Path $base 'install-journal') -Recurse -Force
Copy-Item -LiteralPath 'D:\iT\dsh-home\im-bridge\importance-index.json' -Destination $idx -Force
Add-Result 'R4 复原后（不应误报）' (Run-Probe 'r4') 0 $null

$summary = [ordered]@{ generatedAt = (Get-Date).ToString('o'); sandbox = $root; total = $results.Count; passed = @($results | Where-Object { $_.pass }).Count; results = $results }
$outFile = 'D:\iT\audit-archive-20261202\reports\redline-tests.json'
[IO.File]::WriteAllText($outFile, ($summary | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
$summary | ConvertTo-Json -Depth 8
if ($summary.passed -ne $summary.total) { exit 1 } else { exit 0 }
