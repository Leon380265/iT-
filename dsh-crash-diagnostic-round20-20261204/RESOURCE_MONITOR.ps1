<#
RESOURCE_MONITOR.ps1
Round 20 DSH diagnostic resource collector.

Design constraints:
- Read-only: Get-Process / Get-CimInstance / Get-Counter / Get-NetTCPConnection only.
- Never starts, stops, suspends, injects into, or attaches a debugger to any target.
- Appends one CSV row per observation. It never rewrites the whole CSV.
- Missing fields are written as UNAVAILABLE or ERROR:<message>; they are never written as fake zeroes.
- Targets are keyed by PID. Same-named processes with different PIDs are never merged.
- Ctrl+C is handled by try/finally and writes a best-effort META_END row.
- The collector records its own process resource usage in a MONITOR_SELF row.

Version: 1.2.0
#>
# Compatible with Windows PowerShell 5.1 and PowerShell 7.x.
[CmdletBinding()]
param(
    [int[]]$TargetPid = @(),
    [string[]]$TargetName = @(),
    [string[]]$TargetPathContains = @(),
    [int[]]$TargetPort = @(),
    [int]$SampleIntervalSeconds = 30,
    [int]$MaxSamples = 0,
    [int]$DurationSeconds = 0,
    [string]$StopFile = '',
    [string]$OutputCsv = (Join-Path $PSScriptRoot 'RESOURCE_MONITOR_SAMPLES.csv'),
    [switch]$AddDefaultTargets
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$script:Version = '1.2.0'
$script:RunId = [guid]::NewGuid().ToString('N')
$script:StartedAt = Get-Date
$script:StartedAtUtc = $script:StartedAt.ToUniversalTime()
$script:SampleIndex = 0
$script:StopReason = 'COMPLETED'
$script:OutputCsv = [System.IO.Path]::GetFullPath($OutputCsv)
$script:ScriptPath = if ($PSCommandPath) { $PSCommandPath } else { 'UNAVAILABLE' }
$script:ScriptSha256 = if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) { (Get-FileHash -Algorithm SHA256 -Path $PSCommandPath).Hash } else { 'UNAVAILABLE' }
$script:HostName = [Environment]::MachineName
$script:UserName = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$script:Columns = @(
    'RunId','RecordType','SampleIndex','TimestampLocal','TimestampUtc','HostName','UserName',
    'TargetLabel','MatchReason','ProcessId','ParentProcessId','ProcessName','ExecutablePath',
    'ProcessStartTimeLocal','ProcessStartTimeUtc',
    'WorkingSetBytes','PrivateBytes','CommitSizeBytes','HandleCount','ThreadCount','CpuTimeSeconds',
    'SystemTotalPhysicalBytes','SystemFreePhysicalBytes','SystemCommittedBytes','SystemCommitLimitBytes','SystemCommitPercent',
    'PagefileAllocatedBytes','PagefileCurrentBytes','PagefilePeakBytes',
    'MonitorPid','MonitorWorkingSetBytes','MonitorPrivateBytes','MonitorHandleCount','MonitorThreadCount','MonitorCpuTimeSeconds',
    'Status','Error','Notes'
)

function Format-Cell {
    param([object]$Value)
    if ($null -eq $Value) { return 'UNAVAILABLE' }
    if ($Value -is [string]) {
        if ([string]::IsNullOrWhiteSpace($Value)) { return 'UNAVAILABLE' }
        return $Value
    }
    if ($Value -is [bool]) { return $Value.ToString().ToLowerInvariant() }
    if ($Value -is [double] -or $Value -is [single] -or $Value -is [decimal]) {
        return ([double]$Value).ToString('0.###', [Globalization.CultureInfo]::InvariantCulture)
    }
    return [string]$Value
}

function Write-MonitorRow {
    param([hashtable]$Values)
    $obj = [ordered]@{}
    foreach ($col in $script:Columns) {
        $obj[$col] = if ($Values.ContainsKey($col)) { Format-Cell $Values[$col] } else { 'UNAVAILABLE' }
    }
    $row = [pscustomobject]$obj
    try {
        $row | Export-Csv -Path $script:OutputCsv -Append -NoTypeInformation -Encoding utf8
    } catch {
        # The collector must fail without touching the target. Report to stderr and stop.
        Write-Error ("RESOURCE_MONITOR CSV WRITE FAILED: " + $_.Exception.Message)
        throw
    }
}

function Get-SystemSnapshot {
    $result = @{
        SystemTotalPhysicalBytes = 'UNAVAILABLE'
        SystemFreePhysicalBytes = 'UNAVAILABLE'
        SystemCommittedBytes = 'UNAVAILABLE'
        SystemCommitLimitBytes = 'UNAVAILABLE'
        SystemCommitPercent = 'UNAVAILABLE'
        PagefileAllocatedBytes = 'UNAVAILABLE'
        PagefileCurrentBytes = 'UNAVAILABLE'
        PagefilePeakBytes = 'UNAVAILABLE'
        Status = 'OK'
        Error = ''
    }
    $errs = @()
    try {
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
        if ($null -ne $os.TotalVisibleMemorySize) { $result.SystemTotalPhysicalBytes = [int64]$os.TotalVisibleMemorySize * 1KB }
        if ($null -ne $os.FreePhysicalMemory) { $result.SystemFreePhysicalBytes = [int64]$os.FreePhysicalMemory * 1KB }
    } catch { $errs += ('Win32_OperatingSystem:' + $_.Exception.Message) }

    try {
        $page = @(Get-CimInstance Win32_PageFileUsage -ErrorAction Stop)
        if ($page.Count -gt 0) {
            $result.PagefileAllocatedBytes = [int64](($page | Measure-Object -Property AllocatedBaseSize -Sum).Sum) * 1MB
            $result.PagefileCurrentBytes = [int64](($page | Measure-Object -Property CurrentUsage -Sum).Sum) * 1MB
            $result.PagefilePeakBytes = [int64](($page | Measure-Object -Property PeakUsage -Sum).Sum) * 1MB
        }
    } catch { $errs += ('Win32_PageFileUsage:' + $_.Exception.Message) }

    try {
        $ctr = Get-Counter '\Memory\Committed Bytes','\Memory\Commit Limit','\Memory\Available Bytes' -ErrorAction Stop
        foreach ($s in $ctr.CounterSamples) {
            $p = $s.Path.ToLowerInvariant()
            if ($p -match 'committed bytes$') { $result.SystemCommittedBytes = [double]$s.CookedValue }
            elseif ($p -match 'commit limit$') { $result.SystemCommitLimitBytes = [double]$s.CookedValue }
        }
        if (($result.SystemCommittedBytes -is [double]) -and ($result.SystemCommitLimitBytes -is [double]) -and $result.SystemCommitLimitBytes -gt 0) {
            $result.SystemCommitPercent = [math]::Round(($result.SystemCommittedBytes / $result.SystemCommitLimitBytes) * 100, 2)
        }
    } catch { $errs += ('Get-Counter:' + $_.Exception.Message) }

    if ($errs.Count -gt 0) { $result.Status = 'PARTIAL'; $result.Error = ($errs -join ' | ') }
    return $result
}

function Get-SelfSnapshot {
    $result = @{
        MonitorPid = $PID
        MonitorWorkingSetBytes = 'UNAVAILABLE'
        MonitorPrivateBytes = 'UNAVAILABLE'
        MonitorHandleCount = 'UNAVAILABLE'
        MonitorThreadCount = 'UNAVAILABLE'
        MonitorCpuTimeSeconds = 'UNAVAILABLE'
        ProcessName = 'UNAVAILABLE'
        ExecutablePath = 'UNAVAILABLE'
        ProcessStartTimeLocal = 'UNAVAILABLE'
        ProcessStartTimeUtc = 'UNAVAILABLE'
        Error = ''
    }
    try {
        $g = Get-Process -Id $PID -ErrorAction Stop
        $result.MonitorWorkingSetBytes = $g.WorkingSet64
        $result.MonitorPrivateBytes = $g.PrivateMemorySize64
        $result.MonitorHandleCount = $g.HandleCount
        $result.MonitorThreadCount = $g.Threads.Count
        $result.MonitorCpuTimeSeconds = [math]::Round($g.TotalProcessorTime.TotalSeconds, 3)
    } catch { $result.Error = ('Get-Process: ' + $_.Exception.Message) }
    try {
        $c = Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction Stop
        if ($c) {
            $result.ProcessName = $c.Name
            $result.ExecutablePath = if ($c.ExecutablePath) { $c.ExecutablePath } else { 'UNAVAILABLE' }
            if ($c.CreationDate) {
                $dt = [datetime]$c.CreationDate
                $result.ProcessStartTimeLocal = $dt.ToString('o')
                $result.ProcessStartTimeUtc = $dt.ToUniversalTime().ToString('o')
            }
        }
    } catch { if ($result.Error) { $result.Error += ' | ' } ; $result.Error += ('Win32_Process: ' + $_.Exception.Message) }
    return $result
}

function Add-TargetLabel {
    param([hashtable]$Map, [int]$ProcessId, [string]$Label)
    if (-not $Map.ContainsKey($ProcessId)) { $Map[$ProcessId] = @() }
    if ($Map[$ProcessId] -notcontains $Label) { $Map[$ProcessId] += $Label }
}

function Get-TargetMap {
    $map = @{}
    $matchedDescriptors = @{}
    $descriptors = @()
    foreach ($id in @($TargetPid)) { if ($null -ne $id) { $descriptors += ("pid:$id") } }
    foreach ($n in @($TargetName)) { if (-not [string]::IsNullOrWhiteSpace($n)) { $descriptors += ("name:$n") } }
    foreach ($pth in @($TargetPathContains)) { if (-not [string]::IsNullOrWhiteSpace($pth)) { $descriptors += ("path:$pth") } }
    foreach ($port in @($TargetPort)) { if ($null -ne $port) { $descriptors += ("port:$port") } }

    $processes = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,ExecutablePath,CreationDate,PageFileUsage -ErrorAction Stop)

    foreach ($p in $processes) {
        $pidValue = [int]$p.ProcessId
        foreach ($id in @($TargetPid)) {
            if ($null -ne $id -and $pidValue -eq [int]$id) {
                $label = "pid:$id"; Add-TargetLabel -Map $map -ProcessId $pidValue -Label $label; $matchedDescriptors[$label] = $true
            }
        }
        foreach ($n in @($TargetName)) {
            if ([string]::IsNullOrWhiteSpace($n)) { continue }
            $name = [string]$p.Name
            $hit = $false
            if ($name -ieq $n) { $hit = $true }
            elseif ($name -ieq ($n + '.exe')) { $hit = $true }
            elseif ($name -like $n) { $hit = $true }
            if ($hit) {
                $label = "name:$n"; Add-TargetLabel -Map $map -ProcessId $pidValue -Label $label; $matchedDescriptors[$label] = $true
            }
        }
        $exe = [string]$p.ExecutablePath
        if (-not [string]::IsNullOrWhiteSpace($exe)) {
            foreach ($pth in @($TargetPathContains)) {
                if ([string]::IsNullOrWhiteSpace($pth)) { continue }
                if ($exe.IndexOf($pth, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
                    $label = "path:$pth"; Add-TargetLabel -Map $map -ProcessId $pidValue -Label $label; $matchedDescriptors[$label] = $true
                }
            }
        }
    }

    try {
        $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop)
        foreach ($port in @($TargetPort)) {
            if ($null -eq $port) { continue }
            $label = "port:$port"
            $hits = @($listeners | Where-Object { $_.LocalPort -eq [int]$port })
            if ($hits.Count -gt 0) {
                foreach ($h in $hits) {
                    Add-TargetLabel -Map $map -ProcessId ([int]$h.OwningProcess) -Label $label
                    $matchedDescriptors[$label] = $true
                }
            }
        }
    } catch {
        foreach ($port in @($TargetPort)) { if ($null -ne $port) { $descriptors += ("port-error:" + $port + ":" + $_.Exception.Message) } }
    }

    $missing = @($descriptors | Where-Object { -not $matchedDescriptors.ContainsKey($_) })
    return @{ Map = $map; Missing = $missing; Processes = $processes; Descriptors = $descriptors }
}

function Export-TargetRows {
    param([hashtable]$TargetData, [int]$SampleIndex, [string]$TimestampLocal, [string]$TimestampUtc, [hashtable]$SystemData)
    $processMap = $TargetData.Map
    $procById = @{}
    foreach ($p in $TargetData.Processes) { $procById[[int]$p.ProcessId] = $p }
    $statusAll = 'OK'

    foreach ($pidValue in @($processMap.Keys | Sort-Object)) {
        $labels = @($processMap[$pidValue] | Sort-Object)
        $p = if ($procById.ContainsKey([int]$pidValue)) { $procById[[int]$pidValue] } else { $null }
        $row = @{
            RunId = $script:RunId; RecordType = 'PROCESS'; SampleIndex = $SampleIndex
            TimestampLocal = $TimestampLocal; TimestampUtc = $TimestampUtc; HostName = $script:HostName; UserName = $script:UserName
            TargetLabel = ($labels -join ';'); MatchReason = ($labels -join ';')
            ProcessId = $pidValue
            ParentProcessId = if ($p) { $p.ParentProcessId } else { 'UNAVAILABLE' }
            ProcessName = if ($p) { $p.Name } else { 'UNAVAILABLE' }
            ExecutablePath = if ($p -and $p.ExecutablePath) { $p.ExecutablePath } else { 'UNAVAILABLE' }
            ProcessStartTimeLocal = if ($p -and $p.CreationDate) { ([datetime]$p.CreationDate).ToString('o') } else { 'UNAVAILABLE' }
            ProcessStartTimeUtc = if ($p -and $p.CreationDate) { ([datetime]$p.CreationDate).ToUniversalTime().ToString('o') } else { 'UNAVAILABLE' }
            WorkingSetBytes = 'UNAVAILABLE'; PrivateBytes = 'UNAVAILABLE'; CommitSizeBytes = 'UNAVAILABLE'
            HandleCount = 'UNAVAILABLE'; ThreadCount = 'UNAVAILABLE'; CpuTimeSeconds = 'UNAVAILABLE'
            Status = 'OK'; Error = ''
        }
        # Merge system metrics into every process row so the row is self-contained.
        foreach ($k in @('SystemTotalPhysicalBytes','SystemFreePhysicalBytes','SystemCommittedBytes','SystemCommitLimitBytes','SystemCommitPercent','PagefileAllocatedBytes','PagefileCurrentBytes','PagefilePeakBytes')) { $row[$k] = $SystemData[$k] }
        try {
            $g = Get-Process -Id ([int]$pidValue) -ErrorAction Stop
            $row.WorkingSetBytes = $g.WorkingSet64
            $row.PrivateBytes = $g.PrivateMemorySize64
            $row.HandleCount = $g.HandleCount
            $row.ThreadCount = $g.Threads.Count
            $row.CpuTimeSeconds = [math]::Round($g.TotalProcessorTime.TotalSeconds, 3)
            if ($p -and $null -ne $p.PageFileUsage) { $row.CommitSizeBytes = [int64]$p.PageFileUsage * 1KB }
            else { $row.CommitSizeBytes = 'UNAVAILABLE' }
        } catch {
            $row.Status = 'PROCESS_EXITED_OR_INACCESSIBLE'
            $row.Error = $_.Exception.Message
            $statusAll = 'PARTIAL'
        }
        Write-MonitorRow -Values $row
    }

    foreach ($missingLabel in @($TargetData.Missing)) {
        $row = @{
            RunId = $script:RunId; RecordType = 'PROCESS'; SampleIndex = $SampleIndex
            TimestampLocal = $TimestampLocal; TimestampUtc = $TimestampUtc; HostName = $script:HostName; UserName = $script:UserName
            TargetLabel = $missingLabel; MatchReason = $missingLabel
            ProcessId = 'UNAVAILABLE'; ParentProcessId = 'UNAVAILABLE'; ProcessName = 'UNAVAILABLE'; ExecutablePath = 'UNAVAILABLE'
            ProcessStartTimeLocal = 'UNAVAILABLE'; ProcessStartTimeUtc = 'UNAVAILABLE'
            WorkingSetBytes = 'UNAVAILABLE'; PrivateBytes = 'UNAVAILABLE'; CommitSizeBytes = 'UNAVAILABLE'
            HandleCount = 'UNAVAILABLE'; ThreadCount = 'UNAVAILABLE'; CpuTimeSeconds = 'UNAVAILABLE'
            Status = 'NOT_FOUND'; Error = 'NO_MATCHING_PROCESS_OR_LISTENER'
        }
        foreach ($k in @('SystemTotalPhysicalBytes','SystemFreePhysicalBytes','SystemCommittedBytes','SystemCommitLimitBytes','SystemCommitPercent','PagefileAllocatedBytes','PagefileCurrentBytes','PagefilePeakBytes')) { $row[$k] = $SystemData[$k] }
        Write-MonitorRow -Values $row
    }
    return $statusAll
}

# Create output directory only. No system state is modified.
$outDir = Split-Path -Parent $script:OutputCsv
if ($outDir -and -not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

if ($SampleIntervalSeconds -lt 1) { throw 'SampleIntervalSeconds must be >= 1.' }
if ($MaxSamples -lt 0) { throw 'MaxSamples must be >= 0.' }
if ($DurationSeconds -lt 0) { throw 'DurationSeconds must be >= 0.' }

# Defaults cover the production chat stack. Explicit target switches replace defaults unless -AddDefaultTargets is set.
$hasExplicitTargets = ($PSBoundParameters.ContainsKey('TargetPid') -or $PSBoundParameters.ContainsKey('TargetName') -or $PSBoundParameters.ContainsKey('TargetPathContains') -or $PSBoundParameters.ContainsKey('TargetPort'))
if (-not $hasExplicitTargets -or $AddDefaultTargets) {
    $TargetName += @('DeepSeek Harness.exe','electron.exe','node.exe','Doubao.exe','local-model-server.exe','crashpad_handler.exe')
    $TargetPathContains += @('DeepSeek Harness','\Doubao\','dsh-im-bridge','local-model-server')
    $TargetPort += @(8777,8787)
}

$sys0 = Get-SystemSnapshot
$self0 = Get-SelfSnapshot
Write-MonitorRow -Values @{
    RunId=$script:RunId; RecordType='META_START'; SampleIndex=0; TimestampLocal=$script:StartedAt.ToString('o'); TimestampUtc=$script:StartedAtUtc.ToString('o')
    HostName=$script:HostName; UserName=$script:UserName; TargetLabel='MONITOR'; MatchReason='START'
    Status='STARTED'; Error=''; Notes=('Version=' + $script:Version + '; Script=' + $script:ScriptPath + '; SHA256=' + $script:ScriptSha256 + '; Output=' + $script:OutputCsv + '; IntervalSeconds=' + $SampleIntervalSeconds + '; MaxSamples=' + $MaxSamples + '; DurationSeconds=' + $DurationSeconds + '; StopFile=' + $StopFile)
    SystemTotalPhysicalBytes=$sys0.SystemTotalPhysicalBytes; SystemFreePhysicalBytes=$sys0.SystemFreePhysicalBytes; SystemCommittedBytes=$sys0.SystemCommittedBytes; SystemCommitLimitBytes=$sys0.SystemCommitLimitBytes; SystemCommitPercent=$sys0.SystemCommitPercent
    PagefileAllocatedBytes=$sys0.PagefileAllocatedBytes; PagefileCurrentBytes=$sys0.PagefileCurrentBytes; PagefilePeakBytes=$sys0.PagefilePeakBytes
    MonitorPid=$self0.MonitorPid; MonitorWorkingSetBytes=$self0.MonitorWorkingSetBytes; MonitorPrivateBytes=$self0.MonitorPrivateBytes; MonitorHandleCount=$self0.MonitorHandleCount; MonitorThreadCount=$self0.MonitorThreadCount; MonitorCpuTimeSeconds=$self0.MonitorCpuTimeSeconds
}

try {
    while ($true) {
        if ($StopFile -and (Test-Path -LiteralPath $StopFile)) { $script:StopReason = 'STOP_FILE'; break }
        if ($MaxSamples -gt 0 -and $script:SampleIndex -ge $MaxSamples) { break }
        if ($DurationSeconds -gt 0 -and ((Get-Date) - $script:StartedAt).TotalSeconds -ge $DurationSeconds) { break }

        $cycleStart = Get-Date
        $now = $cycleStart
        $nowUtc = $now.ToUniversalTime()
        $script:SampleIndex++
        $sys = Get-SystemSnapshot
        $self = Get-SelfSnapshot

        Write-MonitorRow -Values @{
            RunId=$script:RunId; RecordType='SYSTEM'; SampleIndex=$script:SampleIndex; TimestampLocal=$now.ToString('o'); TimestampUtc=$nowUtc.ToString('o')
            HostName=$script:HostName; UserName=$script:UserName; TargetLabel='SYSTEM'; MatchReason='SYSTEM'
            Status=$sys.Status; Error=$sys.Error
            SystemTotalPhysicalBytes=$sys.SystemTotalPhysicalBytes; SystemFreePhysicalBytes=$sys.SystemFreePhysicalBytes; SystemCommittedBytes=$sys.SystemCommittedBytes; SystemCommitLimitBytes=$sys.SystemCommitLimitBytes; SystemCommitPercent=$sys.SystemCommitPercent
            PagefileAllocatedBytes=$sys.PagefileAllocatedBytes; PagefileCurrentBytes=$sys.PagefileCurrentBytes; PagefilePeakBytes=$sys.PagefilePeakBytes
            MonitorPid=$self.MonitorPid; MonitorWorkingSetBytes=$self.MonitorWorkingSetBytes; MonitorPrivateBytes=$self.MonitorPrivateBytes; MonitorHandleCount=$self.MonitorHandleCount; MonitorThreadCount=$self.MonitorThreadCount; MonitorCpuTimeSeconds=$self.MonitorCpuTimeSeconds
        }

        Write-MonitorRow -Values @{
            RunId=$script:RunId; RecordType='MONITOR_SELF'; SampleIndex=$script:SampleIndex; TimestampLocal=$now.ToString('o'); TimestampUtc=$nowUtc.ToString('o')
            HostName=$script:HostName; UserName=$script:UserName; TargetLabel='MONITOR_SELF'; MatchReason='MONITOR_SELF'
            ProcessId=$self.MonitorPid; ProcessName=$self.ProcessName; ExecutablePath=$self.ExecutablePath; ProcessStartTimeLocal=$self.ProcessStartTimeLocal; ProcessStartTimeUtc=$self.ProcessStartTimeUtc
            WorkingSetBytes=$self.MonitorWorkingSetBytes; PrivateBytes=$self.MonitorPrivateBytes; CommitSizeBytes='UNAVAILABLE'; HandleCount=$self.MonitorHandleCount; ThreadCount=$self.MonitorThreadCount; CpuTimeSeconds=$self.MonitorCpuTimeSeconds
            MonitorPid=$self.MonitorPid; MonitorWorkingSetBytes=$self.MonitorWorkingSetBytes; MonitorPrivateBytes=$self.MonitorPrivateBytes; MonitorHandleCount=$self.MonitorHandleCount; MonitorThreadCount=$self.MonitorThreadCount; MonitorCpuTimeSeconds=$self.MonitorCpuTimeSeconds
            Status=if ($self.Error) { 'PARTIAL' } else { 'OK' }; Error=$self.Error
            SystemTotalPhysicalBytes=$sys.SystemTotalPhysicalBytes; SystemFreePhysicalBytes=$sys.SystemFreePhysicalBytes; SystemCommittedBytes=$sys.SystemCommittedBytes; SystemCommitLimitBytes=$sys.SystemCommitLimitBytes; SystemCommitPercent=$sys.SystemCommitPercent
            PagefileAllocatedBytes=$sys.PagefileAllocatedBytes; PagefileCurrentBytes=$sys.PagefileCurrentBytes; PagefilePeakBytes=$sys.PagefilePeakBytes
        }

        try {
            $targets = Get-TargetMap
            Export-TargetRows -TargetData $targets -SampleIndex $script:SampleIndex -TimestampLocal $now.ToString('o') -TimestampUtc $nowUtc.ToString('o') -SystemData $sys | Out-Null
        } catch {
            Write-MonitorRow -Values @{
                RunId=$script:RunId; RecordType='ERROR'; SampleIndex=$script:SampleIndex; TimestampLocal=$now.ToString('o'); TimestampUtc=$nowUtc.ToString('o')
                HostName=$script:HostName; UserName=$script:UserName; TargetLabel='TARGET_ENUMERATION'; MatchReason='ERROR'
                Status='TARGET_ENUMERATION_ERROR'; Error=$_.Exception.Message
                SystemTotalPhysicalBytes=$sys.SystemTotalPhysicalBytes; SystemFreePhysicalBytes=$sys.SystemFreePhysicalBytes; SystemCommittedBytes=$sys.SystemCommittedBytes; SystemCommitLimitBytes=$sys.SystemCommitLimitBytes; SystemCommitPercent=$sys.SystemCommitPercent
                PagefileAllocatedBytes=$sys.PagefileAllocatedBytes; PagefileCurrentBytes=$sys.PagefileCurrentBytes; PagefilePeakBytes=$sys.PagefilePeakBytes
                MonitorPid=$self.MonitorPid; MonitorWorkingSetBytes=$self.MonitorWorkingSetBytes; MonitorPrivateBytes=$self.MonitorPrivateBytes; MonitorHandleCount=$self.MonitorHandleCount; MonitorThreadCount=$self.MonitorThreadCount; MonitorCpuTimeSeconds=$self.MonitorCpuTimeSeconds
            }
        }

        if ($MaxSamples -gt 0 -and $script:SampleIndex -ge $MaxSamples) { break }
        if ($DurationSeconds -gt 0 -and ((Get-Date) - $script:StartedAt).TotalSeconds -ge $DurationSeconds) { break }
        if ($StopFile -and (Test-Path -LiteralPath $StopFile)) { $script:StopReason = 'STOP_FILE'; break }
        $elapsed = ((Get-Date) - $cycleStart).TotalSeconds
        $remainingMs = [int][math]::Max(0, (($SampleIntervalSeconds - $elapsed) * 1000))
        if ($remainingMs -gt 0) { Start-Sleep -Milliseconds $remainingMs }
    }
} catch [System.Management.Automation.PipelineStoppedException] {
    $script:StopReason = 'INTERRUPTED'
} catch {
    $script:StopReason = 'ERROR'
    Write-MonitorRow -Values @{
        RunId=$script:RunId; RecordType='ERROR'; SampleIndex=$script:SampleIndex; TimestampLocal=(Get-Date).ToString('o'); TimestampUtc=(Get-Date).ToUniversalTime().ToString('o')
        HostName=$script:HostName; UserName=$script:UserName; TargetLabel='MONITOR'; MatchReason='FATAL'
        Status='MONITOR_ERROR'; Error=$_.Exception.Message
    }
} finally {
    $end = Get-Date
    $selfEnd = Get-SelfSnapshot
    Write-MonitorRow -Values @{
        RunId=$script:RunId; RecordType='META_END'; SampleIndex=$script:SampleIndex; TimestampLocal=$end.ToString('o'); TimestampUtc=$end.ToUniversalTime().ToString('o')
        HostName=$script:HostName; UserName=$script:UserName; TargetLabel='MONITOR'; MatchReason='END'
        Status=$script:StopReason; Error=''; Notes=('Samples=' + $script:SampleIndex + '; DurationSeconds=' + [math]::Round(($end - $script:StartedAt).TotalSeconds, 3) + '; ScriptSHA256=' + $script:ScriptSha256)
        MonitorPid=$selfEnd.MonitorPid; MonitorWorkingSetBytes=$selfEnd.MonitorWorkingSetBytes; MonitorPrivateBytes=$selfEnd.MonitorPrivateBytes; MonitorHandleCount=$selfEnd.MonitorHandleCount; MonitorThreadCount=$selfEnd.MonitorThreadCount; MonitorCpuTimeSeconds=$selfEnd.MonitorCpuTimeSeconds
    }
}

