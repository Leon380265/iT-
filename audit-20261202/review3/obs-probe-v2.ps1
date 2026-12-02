#requires -Version 5.1
<#
  obs-probe-v2.ps1 —— 观察期探针（v2：区分「合法装配」与「非法篡改」）
  相对 v1 的变化：
   1) 索引变化不再一律报警：先让 probe-approval-check.mjs 验签 journal 里的装配记录与审批原件；
      验签通过且哈希匹配 = 合法装配；否则 = 非法篡改（ALERT）。
   2) 合法装配仍需「基线确认」：baseline-approved.json 与当前哈希一致才算已确认，否则出 ACTION 提示。
   3) 校验器本身失败 / journal 损坏 → 一律 fail-closed 报警，不静默。
  用法：powershell -File obs-probe-v2.ps1 -Tag hourly [-Base <dir>] [-OutDir <dir>] [-JournalDir <dir>] [-TrustStore <file>] [-BaselineFile <file>]
#>
param(
  [string]$Tag = 'hourly',
  [string]$Base = 'D:\iT\dsh-home\im-bridge',
  [string]$OutDir = 'D:\iT\audit-archive-20261202\observation',
  [string]$JournalDir = 'D:\iT\dsh-home\im-bridge\install-journal',
  [string]$TrustStore = 'D:\iT\audit-archive-20261202\keys\trusted-approvers.json',
  [string]$BaselineFile = ''
)
$ErrorCooldown = 0
if (-not $BaselineFile) { $BaselineFile = Join-Path $OutDir 'baseline-approved.json' }
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
$now = Get-Date
$stamp = $now.ToString('yyyyMMdd-HHmmss')

function FSize($p) { if (Test-Path -LiteralPath $p) { (Get-Item -LiteralPath $p).Length } else { $null } }
function FMtime($p) { if (Test-Path -LiteralPath $p) { (Get-Item -LiteralPath $p).LastWriteTime.ToString('o') } else { $null } }
# 不依赖 Get-FileHash 命令（受限环境下该命令可能不可用），改用 .NET 直接计算
function FSha($p) {
  $fs = [IO.File]::OpenRead($p)
  try {
    $h = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($h.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() }
    finally { $h.Dispose() }
  } finally { $fs.Dispose() }
}

# 用 Get-Process 代替 Win32_Process：受限环境下 WMI 可能长时间挂起，且 CimInstance 转 JSON 有懒加载风险
$procRaw = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -in @('node','pwsh','powershell','NapCatWinBootMain','DeepSeek Harness') }
$proc = @($procRaw | ForEach-Object {
  [ordered]@{
    ProcessId    = $_.Id
    Name         = $_.ProcessName
    CreationDate = if ($_.StartTime) { $_.StartTime.ToString('o') } else { $null }
    Cmd          = ''
  }
})


$setPath = Join-Path $Base 'settings.json'
$setHash = if (Test-Path -LiteralPath $setPath) { (FSha $setPath) } else { $null }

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

$files = @(
  @{n = 'bridge.log'; p = Join-Path $Base 'bridge.log' },
  @{n = 'state.json'; p = Join-Path $Base 'state.json' },
  @{n = 'messages.json'; p = Join-Path $Base 'messages.json' },
  @{n = 'features.json'; p = Join-Path $Base 'features.json' },
  @{n = 'importance-index.json'; p = Join-Path $Base 'importance-index.json' },
  @{n = 'memory-hub'; p = Join-Path $Base 'memory-hub' },
  @{n = 'learning-memory'; p = Join-Path $Base 'learning-memory' },
  @{n = 'persona-growth'; p = Join-Path $Base 'persona-growth' },
  @{n = 'operation-journal'; p = Join-Path $Base 'operation-journal' }
) | ForEach-Object {
  $p = $_.p
  if (Test-Path -LiteralPath $p -PathType Container) {
    $st = Get-ChildItem -LiteralPath $p -File -Recurse -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    [ordered]@{ name = $_.n; kind = 'dir'; files = $st.Count; bytes = $st.Sum; mtime = (Get-Item -LiteralPath $p).LastWriteTime.ToString('o') }
  } else {
    [ordered]@{ name = $_.n; kind = 'file'; files = $null; bytes = (FSize $p); mtime = (FMtime $p) }
  }
}


$handoffDir = Join-Path $Base 'handoff-memo'
$handoff = [ordered]@{
  dirExists = (Test-Path -LiteralPath $handoffDir)
  files     = if (Test-Path -LiteralPath $handoffDir) { (Get-ChildItem -LiteralPath $handoffDir -File -Recurse -ErrorAction SilentlyContinue | Measure-Object).Count } else { 0 }
}

$idxPath = Join-Path $Base 'importance-index.json'
$idxExpected = '8b815d4988c8f61714decc801e5b67a347cef8ca19dc97369fa12a1141da075f'
$idx = [ordered]@{ path = $idxPath; exists = $false; sha256 = $null; entries = $null; ctime = $null; mtime = $null; changed = $null; approval = $null }
if (Test-Path -LiteralPath $idxPath) {
  $i = Get-Item -LiteralPath $idxPath
  $ih = (FSha $idxPath)
  $cnt = $null
  try { $cnt = (Get-Content -LiteralPath $idxPath -Raw -Encoding utf8 | ConvertFrom-Json).entries.PSObject.Properties.Name.Count } catch {}
  $idx = [ordered]@{ path = $idxPath; exists = $true; sha256 = $ih; entries = $cnt; ctime = $i.CreationTime.ToString('o'); mtime = $i.LastWriteTime.ToString('o'); changed = ($ih -ne $idxExpected); approval = $null }
  # 合法性判定（只在变化时执行；校验器失败=不放过）
  if ($idx.changed) {
    $checker = 'D:\iT\audit-archive-20261202\tools\probe-approval-check.mjs'
    $raw = ''
    try {
      $raw = & node $checker --journal-dir $JournalDir --trust-store $TrustStore --dst $idxPath --current-sha $ih --baseline-file $BaselineFile 2>$null | Out-String
      if ($LASTEXITCODE -ne 0 -or -not $raw.Trim()) { throw "checker exit=$LASTEXITCODE" }
      $idx.approval = $raw.Trim() | ConvertFrom-Json
    } catch {
      $idx.approval = [ordered]@{ state = 'checker-failed'; authorized = $false; baselineConfirmed = $false; details = [ordered]@{ reason = $_.Exception.Message } }
    }
  }
}


$ijDir = $JournalDir
$ij = [ordered]@{ dirExists = (Test-Path -LiteralPath $ijDir); files = 0; lastLine = $null }
if ($ij.dirExists) {
  $fs = Get-ChildItem -LiteralPath $ijDir -File -ErrorAction SilentlyContinue
  $ij.files = ($fs | Measure-Object).Count
  if ($ij.files -gt 0) {
    # 用 .NET 读文本取最后一行：Get-Content -Tail 1 返回的对象带 ReadCount/value 包装，
    # 直接送 ConvertTo-Json 会被展开成巨大嵌套结构（实测 1KB 行膨胀到 400KB+ 并卡死）
    $lastFile = ($fs | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
    $txt = [IO.File]::ReadAllText($lastFile)
    $parts = $txt -split "`r?`n"
    for ($k = $parts.Count - 1; $k -ge 0; $k--) {
      if ($parts[$k].Trim()) { $ij.lastLine = [string]$parts[$k].Substring(0, [Math]::Min(500, $parts[$k].Length)); break }
    }
  }
}


$errHits = @()
if (Test-Path -LiteralPath (Join-Path $Base 'bridge.log')) {
  # Windows PowerShell 5.1 的 Get-Content -Tail 会返回带 ReadCount/value 的包装对象，
  # 直接进 ConvertTo-Json 会膨胀到 MB 级并卡死；改为 .NET 读文本后切行，只保留纯字符串。
  $txt = [IO.File]::ReadAllText((Join-Path $Base 'bridge.log'))
  $tail = @($txt -split "`r?`n" | Select-Object -Last 400)
  $errHits = @($tail | Where-Object { $_ -match 'ERROR|错误|Exception|TypeError|Unhandled|unhandledRejection|ECONNRESET|EACCES|FATAL|rename skipped|session pin skipped|turn/end kind=blocked|event dropped' } | Select-Object -Last 12)
}


$snap = [ordered]@{
  tag       = $Tag
  probe     = 'v2'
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

$alerts = @()
$actions = @()
if ($idx.exists -and $idx.changed) {
  $st = if ($idx.approval) { [string]$idx.approval.state } else { 'unauthorized' }
  if ($st -eq 'authorized') {
    if ($idx.approval.baselineConfirmed -eq $true) {
      $actions += "INFO: 索引变化为合法装配（approval=$($idx.approval.details.approvalId)，approvedBy=$($idx.approval.details.approvedBy)），基线已确认"
    } else {
      $actions += "ACTION: 索引发生合法装配（approval=$($idx.approval.details.approvalId)，approvedBy=$($idx.approval.details.approvedBy)），基线指纹待人工确认：运行 confirm-baseline.ps1"
    }
  } elseif ($st -eq 'corrupt' -or $st -eq 'checker-failed') {
    $alerts += "ALERT: 装配日志或审批校验器异常，无法判定索引变化合法性（fail-closed）：$($idx.approval.details.reason)"
  } else {
    $alerts += "ALERT: importance-index.json 发生变化且无有效签名审批（疑似非法篡改，entries=$($idx.entries)）"
  }
}
if ($anyOn -eq $true) { $alerts += 'ALERT: 有新开关为 true' }
if ($ij.files -gt 0 -and -not ($idx.approval -and $idx.approval.authorized -eq $true)) { $alerts += "ALERT: install-journal 出现 $($ij.files) 份装配记录，且未通过审批验签" }
$snap['actions'] = $actions
$snap['alerts'] = $alerts
if ($alerts.Count -gt 0) { $alerts | ForEach-Object { Write-Warning $_ } }
if ($actions.Count -gt 0) { $actions | ForEach-Object { Write-Host $_ } }
$jsonText = $snap | ConvertTo-Json -Depth 8
[IO.File]::WriteAllText((Join-Path $OutDir ("probe-$Tag-$stamp.json")), $jsonText, (New-Object Text.UTF8Encoding($true))); exit 0
$snap | ConvertTo-Json -Depth 8
