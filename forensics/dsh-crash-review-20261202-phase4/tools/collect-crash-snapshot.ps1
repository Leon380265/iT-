param(
  [string]$OutputDir = 'D:\iT\dsh-crash-review-20261202-phase4\observation\snapshot',
  [int]$EventHours = 2
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
$null = New-Item -ItemType Directory -Force -Path $OutputDir
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$outJson = Join-Path $OutputDir ('snapshot-' + $stamp + '.json')
$outTxt = Join-Path $OutputDir ('snapshot-' + $stamp + '.txt')

function Get-ProcType([string]$cmd) {
  if (-not $cmd) { return '' }
  $m = [regex]::Match($cmd, '--type=([^\s"]+)')
  if ($m.Success) { return $m.Groups[1].Value }
  return ''
}

$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
$page = Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue
$perf = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction SilentlyContinue
$all = @(Get-Process -ErrorAction SilentlyContinue)
$cim = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
$cimMap = @{}
foreach ($p in $cim) { $cimMap[[int]$p.ProcessId] = $p }

$interesting = @($all | Where-Object {
  try { ($_.Path -and $_.Path -like '*DeepSeek Harness*') -or ($_.ProcessName -match '^(DeepSeek|dsh)') } catch { $false }
})
$crashpad = @($cim | Where-Object { $_.CommandLine -match '--type=crashpad-handler' })

$rows = @()
foreach ($p in $all) {
  $path = ''
  try { $path = [string]$p.Path } catch {}
  $isInteresting = $false
  foreach ($i in $interesting) { if ($i.Id -eq $p.Id) { $isInteresting = $true; break } }
  $isCrashpad = $false
  foreach ($c in $crashpad) { if ([int]$c.ProcessId -eq $p.Id) { $isCrashpad = $true; break } }
  if (-not ($isInteresting -or $isCrashpad)) { continue }
  $meta = if ($cimMap.ContainsKey([int]$p.Id)) { $cimMap[[int]$p.Id] } else { $null }
  $rows += [ordered]@{
    pid = $p.Id
    parentPid = if ($meta) { [int]$meta.ParentProcessId } else { 0 }
    name = $p.ProcessName
    path = $path
    processType = if ($meta) { Get-ProcType $meta.CommandLine } else { '' }
    workingSetMB = [math]::Round([int64]$p.WorkingSet64 / 1MB, 2)
    privateMB = [math]::Round([int64]$p.PrivateMemorySize64 / 1MB, 2)
    handles = [int]$p.HandleCount
    threads = [int]$p.Threads.Count
    cpuSeconds = if ($p.CPU) { [math]::Round([double]$p.CPU, 2) } else { 0 }
    startTime = if ($p.StartTime) { $p.StartTime.ToString('o') } else { '' }
  }
}

$top = @($all | Sort-Object -Property PrivateMemorySize64 -Descending | Select-Object -First 15 | ForEach-Object {
  [ordered]@{ pid=$_.Id; name=$_.ProcessName; privateMB=[math]::Round([int64]$_.PrivateMemorySize64/1MB,2); workingSetMB=[math]::Round([int64]$_.WorkingSet64/1MB,2); handles=[int]$_.HandleCount; threads=[int]$_.Threads.Count }
})

$debugLog = 'C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\debug.log'
$debugTail = @()
if (Test-Path -LiteralPath $debugLog) { $debugTail = @(Get-Content -LiteralPath $debugLog -Tail 120 -ErrorAction SilentlyContinue) }

$hostLogDir = 'D:\iT\dsh-cache\roaming\@deepseek-ai\dsh-desktop\logs'
$hostLogs = @()
if (Test-Path -LiteralPath $hostLogDir) {
  $hostLogs = @(Get-ChildItem -LiteralPath $hostLogDir -Filter 'crash-*.log' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 3 | ForEach-Object {
    [ordered]@{ name=$_.Name; bytes=$_.Length; mtime=$_.LastWriteTime.ToString('o'); sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
  })
}

$events = @()
try {
  $start = (Get-Date).AddHours(-1 * [math]::Abs($EventHours))
  $events = @(Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1001; StartTime=$start} -MaxEvents 20 -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{ time=$_.TimeCreated.ToString('o'); id=$_.Id; provider=$_.ProviderName; level=$_.LevelDisplayName; message=([string]$_.Message).Substring(0,[math]::Min(400,[string]$_.Message.Length)) }
  })
  $system = @(Get-WinEvent -FilterHashtable @{LogName='System'; Id=26,41,1001; StartTime=$start} -MaxEvents 20 -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{ time=$_.TimeCreated.ToString('o'); id=$_.Id; provider=$_.ProviderName; level=$_.LevelDisplayName; message=([string]$_.Message).Substring(0,[math]::Min(400,[string]$_.Message.Length)) }
  })
  $events += $system
} catch {}

$envPipe = [Environment]::GetEnvironmentVariable('CHROME_CRASHPAD_PIPE_NAME','Process')
$snapshot = [ordered]@{
  capturedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
  capturedAtLocal = (Get-Date).ToString('o')
  host = [ordered]@{ computer=$env:COMPUTERNAME; user=$env:USERNAME; psVersion=$PSVersionTable.PSVersion.ToString(); pid=$PID }
  os = if ($os) { [ordered]@{ totalVisibleKB=[int64]$os.TotalVisibleMemorySize; freePhysicalKB=[int64]$os.FreePhysicalMemory; totalVirtualKB=[int64]$os.TotalVirtualMemorySize; freeVirtualKB=[int64]$os.FreeVirtualMemory; lastBoot=$os.LastBootUpTime.ToString('o') } } else { $null }
  pageFile = if ($page) { [ordered]@{ allocatedMB=[int64]$page.AllocatedBaseSize; currentMB=[int64]$page.CurrentUsage; peakMB=[int64]$page.PeakUsage } } else { $null }
  perf = if ($perf) { [ordered]@{ commitLimitKB=[int64]$perf.CommitLimit; committedKB=[int64]$perf.CommittedBytes/1024; commitPercent=[math]::Round(([int64]$perf.CommittedBytes/[int64]$perf.CommitLimit)*100,2); poolPagedMB=[math]::Round([int64]$perf.PoolPagedBytes/1MB,2); poolNonpagedMB=[math]::Round([int64]$perf.PoolNonpagedBytes/1MB,2) } } else { $null }
  crashpadEnv = [ordered]@{ name='CHROME_CRASHPAD_PIPE_NAME'; value=$envPipe; note='这是采集进程的环境，不是 12-02 DSH 父进程环境' }
  crashpadHandlers = @($crashpad | ForEach-Object { [ordered]@{ pid=[int]$_.ProcessId; parentPid=[int]$_.ParentProcessId; name=$_.Name; processType=(Get-ProcType $_.CommandLine) } })
  dshProcesses = $rows
  topMemoryProcesses = $top
  debugLogTail = $debugTail
  hostLogs = $hostLogs
  recentEvents = $events
}
$snapshot | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $outJson -Encoding UTF8

$lines = @()
$lines += "capturedAtUtc: $($snapshot.capturedAtUtc)"
$lines += "capturedAtLocal: $($snapshot.capturedAtLocal)"
$lines += "commitPercent: $($snapshot.perf.commitPercent)"
$lines += "freePhysicalKB: $($snapshot.os.freePhysicalKB)"
$lines += "pageFileAllocatedMB: $($snapshot.pageFile.allocatedMB) currentMB: $($snapshot.pageFile.currentMB) peakMB: $($snapshot.pageFile.peakMB)"
$lines += "CHROME_CRASHPAD_PIPE_NAME(process): $envPipe"
$lines += "crashpadHandlers: $($crashpad.Count)"
$lines += "dshProcesses: $($rows.Count)"
$lines += '--- dsh/crashpad processes ---'
foreach ($r in $rows) { $lines += ("pid={0} ppid={1} name={2} type={3} privateMB={4} wsMB={5} handles={6} threads={7}" -f $r.pid,$r.parentPid,$r.name,$r.processType,$r.privateMB,$r.workingSetMB,$r.handles,$r.threads) }
$lines += '--- top memory ---'
foreach ($r in $top) { $lines += ("pid={0} name={1} privateMB={2} wsMB={3} handles={4}" -f $r.pid,$r.name,$r.privateMB,$r.workingSetMB,$r.handles) }
$lines += '--- debug.log tail ---'
$lines += $debugTail
$lines | Set-Content -LiteralPath $outTxt -Encoding UTF8
"json=$outJson"
"txt=$outTxt"
"jsonBytes=$((Get-Item -LiteralPath $outJson).Length) txtBytes=$((Get-Item -LiteralPath $outTxt).Length)"
