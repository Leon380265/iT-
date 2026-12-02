#requires -Version 5.1
<#
  probe-health.ps1 —— 探针「死掉」检测（元探针）
  目的：解决「没收到报警 = 没问题」的盲区。它检查的是「探针自己还活着吗」：
    1) 最新快照是否超时（默认 90 分钟）
    2) 计划任务 Last Result 是否为 0、是否在 Enabled
    3) 最新快照里 alerts 是否为空
    4) 快照目录是否连续（最近 3 个快照时间间隔是否异常）
  退出码：0 健康；1 有告警；2 无法判定
  用法：powershell -File probe-health.ps1 [-SnapshotDir <dir>] [-MaxAgeMinutes 90] [-OutFile <path>] [-FakeLastResult <int>]
#>
param(
  [string]$SnapshotDir = 'D:\iT\audit-archive-20261202\observation',
  [int]$MaxAgeMinutes = 90,
  [string]$OutFile = '',
  [int]$FakeLastResult = -1,
  [string]$TaskName = 'DSH-Baseline-Probe'
)

$alerts = @()
$facts = [ordered]@{ checkedAt = (Get-Date).ToString('o'); snapshotDir = $SnapshotDir; maxAgeMinutes = $MaxAgeMinutes }

$snaps = @()
if (Test-Path -LiteralPath $SnapshotDir) {
  $snaps = Get-ChildItem -LiteralPath $SnapshotDir -File -Filter 'probe-*.json' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
}
if ($snaps.Count -eq 0) {
  $alerts += 'ALERT: 找不到任何 probe-*.json 快照，探针可能从未运行或目录被清空'
  $facts['latest'] = $null
} else {
  $latest = $snaps[0]
  $ageMin = [int]((Get-Date) - $latest.LastWriteTime).TotalMinutes
  $facts['latest'] = [ordered]@{ file = $latest.Name; mtime = $latest.LastWriteTime.ToString('o'); ageMinutes = $ageMin }
  if ($ageMin -gt $MaxAgeMinutes) { $alerts += "ALERT: 最新快照已 $ageMin 分钟未更新（阈值 $MaxAgeMinutes），探针疑似停摆" }
  try {
    $doc = Get-Content -LiteralPath $latest.FullName -Raw -Encoding utf8 | ConvertFrom-Json
    $facts['latestAlerts'] = @($doc.alerts)
    if (@($doc.alerts).Count -gt 0) { $alerts += ('ALERT: 快照自带告警 → ' + (@($doc.alerts) -join ' | ')) }
  } catch { $alerts += 'ALERT: 最新快照无法解析（可能写坏）' }

  if ($snaps.Count -ge 3) {
    $gap1 = [int]((($snaps[0].LastWriteTime) - ($snaps[1].LastWriteTime)).TotalMinutes)
    $gap2 = [int]((($snaps[1].LastWriteTime) - ($snaps[2].LastWriteTime)).TotalMinutes)
    $facts['gapsMinutes'] = @($gap1, $gap2)
    if ($gap1 -gt ($MaxAgeMinutes * 2)) { $alerts += "ALERT: 最近两次快照间隔 $gap1 分钟，调度可能漏跑" }
  }
}

# 计划任务状态
if ($FakeLastResult -ge 0) {
  $facts['task'] = [ordered]@{ name = $TaskName; lastResult = $FakeLastResult; source = 'fake-for-test' }
  if ($FakeLastResult -ne 0) { $alerts += "ALERT: 计划任务 Last Result = $FakeLastResult（非 0 即失败）" }
} else {
  $out = & schtasks /Query /TN $TaskName /V /FO LIST 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) {
    $alerts += "ALERT: 计划任务 $TaskName 查询失败（可能被删除或权限不足）"
    $facts['task'] = [ordered]@{ name = $TaskName; queryExit = $LASTEXITCODE }
  } else {
    $lr = $null; $st = $null; $nr = $null
    foreach ($line in ($out -split "`r?`n")) {
      if ($line -match 'Last Result:\s*(\d+)') { $lr = [int]$Matches[1] }
      if ($line -match '^\s*Status:\s*(.+)$') { $st = $Matches[1].Trim() }
      if ($line -match 'Next Run Time:\s*(.+)$') { $nr = $Matches[1].Trim() }
    }
    $facts['task'] = [ordered]@{ name = $TaskName; lastResult = $lr; status = $st; nextRun = $nr }
    if ($null -eq $lr) { $alerts += 'ALERT: 解析不到 Last Result' }
    elseif ($lr -ne 0) { $alerts += "ALERT: 计划任务 Last Result = $lr（非 0 即失败）" }
    if ($st -and $st -ne 'Ready' -and $st -ne 'Running') { $alerts += "ALERT: 任务状态 $st" }
  }
}

$facts['alerts'] = $alerts
$facts['healthy'] = ($alerts.Count -eq 0)
if ($OutFile) { [IO.File]::WriteAllText($OutFile, ($facts | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false))) }
$facts | ConvertTo-Json -Depth 6
if ($alerts.Count -gt 0) { exit 1 } else { exit 0 }
