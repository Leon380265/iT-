# 观察期只读探针（不写配置、不删日志、不启停组件）
# 用法: pwsh -File obs-probe.ps1 -Tag "prelaunch|hourly|postlaunch"
param([string]$Tag = 'hourly')
$ErrorCooldown = 0
$base = 'D:\iT\dsh-home\im-bridge'
$outDir = 'D:\iT\audit-archive-20261202\observation'
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$now = Get-Date
$stamp = $now.ToString('yyyyMMdd-HHmmss')

function FSize($p) { if (Test-Path -LiteralPath $p) { (Get-Item -LiteralPath $p).Length } else { $null } }
function FMtime($p) { if (Test-Path -LiteralPath $p) { (Get-Item -LiteralPath $p).LastWriteTime.ToString('o') } else { $null } }

# 1) 进程
$proc = Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='pwsh.exe' OR Name='NapCatWinBootMain.exe'" -ErrorAction SilentlyContinue |
  Select-Object ProcessId, Name, CreationDate, @{n = 'Cmd'; e = { if ($_.CommandLine) { $_.CommandLine.Substring(0, [Math]::Min(160, $_.CommandLine.Length)) } else { '' } } }

# 2) 配置指纹
$setPath = Join-Path $base 'settings.json'
$setHash = if (Test-Path -LiteralPath $setPath) { (Get-FileHash -LiteralPath $setPath -Algorithm SHA256).Hash.ToLower() } else { $null }

# 3) 六个开关原值（只读 JSON）
$sw = [ordered]@{}
try {
  $json = Get-Content -LiteralPath $setPath -Raw -Encoding utf8 | ConvertFrom-Json
  $sw['agentIsolation'] = [bool]($json.agentIsolation.enabled -eq $true)
  $sw['handoffMemo'] = [bool]($json.handoffMemo.enabled -eq $true)
  $sw['soulDistill'] = [bool]($json.soulDistill.enabled -eq $true)
  $sw['importanceIndex'] = [bool]($json.memory.importanceIndex -eq $true)
  $sw['importanceFilter'] = [bool]($json.memory.importanceFilter -eq $true)
  $sw['unhandledGuard'] = [bool]($json.reliability.unhandledGuard -eq $true)
  $anyOn = ($sw.Values -contains $true)
} catch { $anyOn = 'PARSE_FAIL' }

# 4) 关键数据文件（记忆/备忘录/状态）
$files = @(
  @{n = 'bridge.log'; p = Join-Path $base 'bridge.log' },
  @{n = 'state.json'; p = Join-Path $base 'state.json' },
  @{n = 'messages.json'; p = Join-Path $base 'messages.json' },
  @{n = 'features.json'; p = Join-Path $base 'features.json' },
  @{n = 'importance-index.json'; p = Join-Path $base 'importance-index.json' },
  @{n = 'memory-hub'; p = Join-Path $base 'memory-hub' },
  @{n = 'learning-memory'; p = Join-Path $base 'learning-memory' },
  @{n = 'persona-growth'; p = Join-Path $base 'persona-growth' },
  @{n = 'operation-journal'; p = Join-Path $base 'operation-journal' }
) | ForEach-Object {
  $p = $_.p
  if (Test-Path -LiteralPath $p -PathType Container) {
    $st = Get-ChildItem -LiteralPath $p -File -Recurse -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    [ordered]@{ name = $_.n; kind = 'dir'; files = $st.Count; bytes = $st.Sum; mtime = (Get-Item -LiteralPath $p).LastWriteTime.ToString('o') }
  } else {
    [ordered]@{ name = $_.n; kind = 'file'; files = $null; bytes = (FSize $p); mtime = (FMtime $p) }
  }
}

# 5) 交接备忘录（新功能物料，正常应始终为空/不存在）
$handoffDir = Join-Path $base 'handoff-memo'
$handoff = [ordered]@{
  dirExists = (Test-Path -LiteralPath $handoffDir)
  files      = if (Test-Path -LiteralPath $handoffDir) { (Get-ChildItem -LiteralPath $handoffDir -File -Recurse -ErrorAction SilentlyContinue | Measure-Object).Count } else { 0 }
}

# 5b) 索引红线盯防：哈希/条目数一变即为「有写入者」
$idxPath = Join-Path $base 'importance-index.json'
$idxExpected = '8b815d4988c8f61714decc801e5b67a347cef8ca19dc97369fa12a1141da075f'
$idx = [ordered]@{ path = $idxPath; exists = $false; sha256 = $null; entries = $null; ctime = $null; mtime = $null; changed = $null }
if (Test-Path -LiteralPath $idxPath) {
  $i = Get-Item -LiteralPath $idxPath
  $ih = (Get-FileHash -LiteralPath $idxPath -Algorithm SHA256).Hash.ToLower()
  $cnt = $null
  try { $cnt = (Get-Content -LiteralPath $idxPath -Raw -Encoding utf8 | ConvertFrom-Json).entries.PSObject.Properties.Name.Count } catch {}
  $idx = [ordered]@{ path = $idxPath; exists = $true; sha256 = $ih; entries = $cnt; ctime = $i.CreationTime.ToString('o'); mtime = $i.LastWriteTime.ToString('o'); changed = ($ih -ne $idxExpected) }
}

# 5c) 生产装配日志：install-journal 是否存在新条目
$ijDir = Join-Path $base 'install-journal'
$ij = [ordered]@{ dirExists = (Test-Path -LiteralPath $ijDir); files = 0; lastLine = $null }
if ($ij.dirExists) {
  $fs = Get-ChildItem -LiteralPath $ijDir -File -ErrorAction SilentlyContinue
  $ij.files = ($fs | Measure-Object).Count
  if ($ij.files -gt 0) { $ij.lastLine = (Get-Content -LiteralPath ($fs | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName -Tail 1 -Encoding utf8) }
}

# 6) 日志尾部异常关键字（只读 tail，不清理）
$errHits = @()
if (Test-Path -LiteralPath (Join-Path $base 'bridge.log')) {
  $tail = Get-Content -LiteralPath (Join-Path $base 'bridge.log') -Tail 400 -Encoding utf8
  $errHits = $tail | Where-Object { $_ -match 'ERROR|错误|Exception|Unhandled|unhandledRejection|ECONNRESET|EACCES|FATAL' } | Select-Object -Last 12
}

$snap = [ordered]@{
  tag       = $Tag
  at        = $now.ToString('o')
  switches  = $sw
  anyNewOn  = $anyOn
  settings  = [ordered]@{ sha256 = $setHash; bytes = (FSize $setPath); mtime = (FMtime $setPath) }
  processes = $proc
  files     = $files
  handoff   = $handoff
  importanceIndex = $idx
  installJournal  = $ij
  logTailErrors = $errHits
}
# 红线告警（唯一允许的主动出声：索引被人动过 / 新开关被开 / 出现装配日志）
$alerts = @()
if ($idx.exists -and $idx.changed) { $alerts += "ALERT: importance-index.json 哈希变化（entries=$($idx.entries)）" }
if ($anyOn -eq $true) { $alerts += 'ALERT: 有新开关为 true' }
if ($ij.files -gt 0) { $alerts += "ALERT: install-journal 出现 $($ij.files) 份装配记录" }
$snap['alerts'] = $alerts
if ($alerts.Count -gt 0) { $alerts | ForEach-Object { Write-Warning $_ } }
$snap | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $outDir ("probe-$Tag-$stamp.json")) -Encoding utf8
$snap | ConvertTo-Json -Depth 6
