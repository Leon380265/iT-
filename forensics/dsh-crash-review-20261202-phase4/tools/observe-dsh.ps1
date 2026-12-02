param(
  [string]$OutputDir = 'D:\iT\dsh-crash-review-20261202-phase4\observation',
  [int]$IntervalSeconds = 5,
  [int]$SystemIntervalSeconds = 30,
  [int]$DurationMinutes = 0,
  [switch]$Once
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$dshInstall = 'C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness'
$debugLog = Join-Path $dshInstall 'debug.log'
$logDir = Join-Path $dshInstall 'resources'
$hostLogDir = 'D:\iT\dsh-cache\roaming\@deepseek-ai\dsh-desktop\logs'
$null = New-Item -ItemType Directory -Force -Path $OutputDir
$sampleCsv = Join-Path $OutputDir 'system-samples.csv'
$procCsv = Join-Path $OutputDir 'dsh-processes.csv'
$eventJsonl = Join-Path $OutputDir 'events.jsonl'
$seenCrashpad = [System.Collections.Generic.HashSet[string]]::new()
# 基线：脚本启动前已有的 crashpad 日志不当作新事件，避免首次采样误触发。
if (Test-Path -LiteralPath $debugLog) {
  Get-Content -LiteralPath $debugLog -Tail 500 -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_ -match 'crashpad') {
      $h = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($_))).Substring(0, 16)
      $null = $seenCrashpad.Add($h)
    }
  }
}
$started = Get-Date
$lastSystem = [datetime]::MinValue
$sys = $null
$page = $null
$perf = $null
$procMeta = @{}
$lastTriggerAt = [datetime]::MinValue

function Write-CsvRow([string]$path, [object]$row, [string[]]$columns) {
  $exists = Test-Path -LiteralPath $path
  if (-not $exists) {
    ($columns -join ',') | Set-Content -LiteralPath $path -Encoding UTF8
  }
  $line = ($columns | ForEach-Object { [string]$row.$_ }) -join ','
  Add-Content -LiteralPath $path -Value $line -Encoding UTF8
}

function Get-DshProcesses {
  $all = Get-Process -ErrorAction SilentlyContinue
  $dsh = $all | Where-Object {
    try {
      ($_.Path -and $_.Path -like '*DeepSeek Harness*') -or ($_.ProcessName -match '^(DeepSeek|dsh)')
    } catch { $false }
  }
  return $dsh
}

function Get-ProcessType([string]$commandLine) {
  if (-not $commandLine) { return '' }
  $m = [regex]::Match($commandLine, '--type=([^\s"]+)')
  if ($m.Success) { return $m.Groups[1].Value }
  return ''
}

$sysCols = @('tsUtc','tsLocal','totalVisibleKB','freePhysicalKB','totalVirtualKB','freeVirtualKB','commitLimitKB','committedKB','commitPercent','pageFileAllocatedMB','pageFileCurrentMB','pageFilePeakMB','processCount','dshProcessCount','dshWorkingSetMB','dshPrivateMB','dshHandles','dshThreads','newNotConnected','newMoreData','trigger')
$procCols = @('tsUtc','pid','parentPid','name','processType','workingSetMB','privateMB','handleCount','threadCount','cpuSeconds','startTime')

while ($true) {
  $now = Get-Date
  $utc = $now.ToUniversalTime().ToString('o')
  $local = $now.ToString('o')

  if (($now - $lastSystem).TotalSeconds -ge $SystemIntervalSeconds -or $null -eq $sys) {
    $sys = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    $page = Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue
    $perf = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction SilentlyContinue
    $procMeta = @{}
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'DeepSeek|dsh|crashpad' } | ForEach-Object {
      $procMeta[[int]$_.ProcessId] = @{ ParentProcessId = [int]$_.ParentProcessId; ProcessType = (Get-ProcessType $_.CommandLine) }
    }
    $lastSystem = $now
  }

  $totalVisibleKB = if ($sys) { [int64]$sys.TotalVisibleMemorySize } else { 0 }
  $freePhysicalKB = if ($sys) { [int64]$sys.FreePhysicalMemory } else { 0 }
  $totalVirtualKB = if ($sys) { [int64]$sys.TotalVirtualMemorySize } else { 0 }
  $freeVirtualKB = if ($sys) { [int64]$sys.FreeVirtualMemory } else { 0 }
  $commitLimitKB = if ($perf) { [int64]$perf.CommitLimit } else { 0 }
  $committedKB = if ($perf) { [int64]$perf.CommittedBytes / 1024 } else { 0 }
  $commitPercent = if ($perf -and [int64]$perf.CommitLimit -gt 0) { [math]::Round(([int64]$perf.CommittedBytes / [int64]$perf.CommitLimit) * 100, 2) } else { 0 }
  $pageAlloc = if ($page) { [int64]$page.AllocatedBaseSize } else { 0 }
  $pageCurrent = if ($page) { [int64]$page.CurrentUsage } else { 0 }
  $pagePeak = if ($page) { [int64]$page.PeakUsage } else { 0 }

  $dsh = @(Get-DshProcesses)
  $dshWs = 0; $dshPriv = 0; $dshHandles = 0; $dshThreads = 0
  foreach ($p in $dsh) {
    try {
      $dshWs += [int64]$p.WorkingSet64 / 1MB
      $dshPriv += [int64]$p.PrivateMemorySize64 / 1MB
      $dshHandles += [int]$p.HandleCount
      $dshThreads += [int]$p.Threads.Count
      $meta = if ($procMeta.ContainsKey([int]$p.Id)) { $procMeta[[int]$p.Id] } else { @{ ParentProcessId = ''; ProcessType = '' } }
      Write-CsvRow $procCsv ([ordered]@{
        tsUtc = $utc; pid = $p.Id; parentPid = $meta.ParentProcessId; name = $p.ProcessName; processType = $meta.ProcessType
        workingSetMB = [math]::Round([int64]$p.WorkingSet64 / 1MB, 2)
        privateMB = [math]::Round([int64]$p.PrivateMemorySize64 / 1MB, 2)
        handleCount = [int]$p.HandleCount; threadCount = [int]$p.Threads.Count
        cpuSeconds = if ($p.CPU) { [math]::Round([double]$p.CPU, 2) } else { 0 }
        startTime = if ($p.StartTime) { $p.StartTime.ToString('o') } else { '' }
      }) $procCols
    } catch {}
  }

  $newNotConnected = $false; $newMoreData = 0
  if (Test-Path -LiteralPath $debugLog) {
    $tail = Get-Content -LiteralPath $debugLog -Tail 200 -ErrorAction SilentlyContinue
    foreach ($line in $tail) {
      if ($line -notmatch 'crashpad') { continue }
      $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($line))).Substring(0, 16)
      if (-not $seenCrashpad.Add($hash)) { continue }
      if ($line -match 'not connected') { $newNotConnected = $true }
      if ($line -match 'TransactNamedPipe') { $newMoreData++ }
      $evt = [ordered]@{ tsUtc = $utc; tsLocal = $local; kind = 'crashpad_log'; line = $line }
      Add-Content -LiteralPath $eventJsonl -Value ($evt | ConvertTo-Json -Compress) -Encoding UTF8
    }
  }

  $trigger = ''
  if ($commitPercent -ge 85) { $trigger += 'commit>=85%;' }
  if ($freePhysicalKB -gt 0 -and $freePhysicalKB -lt 1572864) { $trigger += 'freePhysical<1.5GB;' }
  if ($dshPriv -gt 1536) { $trigger += 'dshPrivate>1.5GB;' }
  if ($dshHandles -gt 10000) { $trigger += 'dshHandles>10k;' }
  if ($newNotConnected) { $trigger += 'crashpadNotConnected;' }
  if ($newMoreData -ge 5) { $trigger += 'crashpadMoreData>=5;' }

  Write-CsvRow $sampleCsv ([ordered]@{
    tsUtc = $utc; tsLocal = $local
    totalVisibleKB = $totalVisibleKB; freePhysicalKB = $freePhysicalKB
    totalVirtualKB = $totalVirtualKB; freeVirtualKB = $freeVirtualKB
    commitLimitKB = $commitLimitKB; committedKB = $committedKB; commitPercent = $commitPercent
    pageFileAllocatedMB = $pageAlloc; pageFileCurrentMB = $pageCurrent; pageFilePeakMB = $pagePeak
    processCount = @(Get-Process -ErrorAction SilentlyContinue).Count
    dshProcessCount = $dsh.Count
    dshWorkingSetMB = [math]::Round($dshWs, 2); dshPrivateMB = [math]::Round($dshPriv, 2)
    dshHandles = $dshHandles; dshThreads = $dshThreads
    newNotConnected = [int]$newNotConnected; newMoreData = $newMoreData; trigger = $trigger
  }) $sysCols

  if ($trigger -and ($now - $lastTriggerAt).TotalSeconds -ge 30) {
    $lastTriggerAt = $now
    $snap = [ordered]@{
      tsUtc = $utc; tsLocal = $local; trigger = $trigger
      system = [ordered]@{ totalVisibleKB=$totalVisibleKB; freePhysicalKB=$freePhysicalKB; commitLimitKB=$commitLimitKB; committedKB=$committedKB; commitPercent=$commitPercent; pageFileAllocatedMB=$pageAlloc; pageFileCurrentMB=$pageCurrent; pageFilePeakMB=$pagePeak }
      dshProcesses = @($dsh | ForEach-Object { [ordered]@{ pid=$_.Id; name=$_.ProcessName; privateMB=[math]::Round([int64]$_.PrivateMemorySize64/1MB,2); workingSetMB=[math]::Round([int64]$_.WorkingSet64/1MB,2); handles=[int]$_.HandleCount; threads=[int]$_.Threads.Count } })
    }
    $snapPath = Join-Path $OutputDir ('trigger-' + $now.ToString('yyyyMMdd-HHmmss') + '.json')
    $snap | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $snapPath -Encoding UTF8
    Add-Content -LiteralPath $eventJsonl -Value (([ordered]@{ tsUtc=$utc; kind='trigger'; trigger=$trigger; snapshot=$snapPath }) | ConvertTo-Json -Compress) -Encoding UTF8
  }

  if ($Once) { break }
  if ($DurationMinutes -gt 0 -and ((Get-Date) - $started).TotalMinutes -ge $DurationMinutes) { break }
  Start-Sleep -Seconds $IntervalSeconds
}

