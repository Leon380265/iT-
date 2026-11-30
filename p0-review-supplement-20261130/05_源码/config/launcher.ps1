# iT 三程序联动启动器 — Windows PowerShell 5.1
$ErrorActionPreference = 'Stop'

# ============ 全局崩溃捕获（诊断用，正常流程不受影响）============
trap {
    $crashDir = $PSScriptRoot
    if (-not $crashDir) { $crashDir = $PWD.Path }
    $crashLog = Join-Path $crashDir 'launcher.crash.log'
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'
    $msg = @"
[$ts] ⚠️ iT 启动器致命错误（已崩溃退出，下方即元凶）
异常信息 : $($_.Exception.Message)
异常类型 : $($_.Exception.GetType().FullName)
出错位置 : 第 $($_.InvocationInfo.ScriptLineNumber) 行, 第 $($_.InvocationInfo.OffsetInLine) 列
命令     : $($_.InvocationInfo.MyCommand)
上下文   :
$($_.InvocationInfo.PositionMessage)
调用堆栈 :
$($_.ScriptStackTrace)
"@
    try { Add-Content -LiteralPath $crashLog -Value $msg -Encoding UTF8 } catch {}
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
        [System.Windows.Forms.MessageBox]::Show($msg, 'iT 启动器崩溃', 'OK', 'Error') | Out-Null
    } catch {
        try { Write-Host $msg -ForegroundColor Red } catch {}
    }
    break
}
# ===============================================================

$cfgPath = Join-Path $PSScriptRoot 'launcher.json'
$cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Log([string]$m) {
    $line = ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'), $m)
    Add-Content -LiteralPath $cfg.logFile -Value $line -Encoding UTF8
    Write-Host $line
}

# ---------- 环境变量：指向 D 盘数据目录 ----------
$env:DSH_HOME        = 'D:\iT\dsh-home'
$env:DSH_AGENTS_HOME = 'D:\iT\dsh-home\agents'
$env:DL_STATE        = 'D:\iT\digital-life-state\state.json'
$env:DL_ORGANS       = 'D:\iT\digital-life-state\organs'
$env:DL_IM_DIR       = 'D:\iT\dsh-home\im-bridge'
$env:DL_FRIENDS      = 'D:\iT\dsh-home\im-bridge\friends.json'
$env:DL_SETTINGS     = 'D:\iT\dsh-home\im-bridge\settings.json'
$env:DL_PORT         = '8787'
$env:DSH_PROFILE     = 'desktop'

function Show-AdminHint {
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
        [System.Windows.Forms.MessageBox]::Show(
            "iT 启动器需要管理员权限，才能清理上一次卡住的进程。`n`n请右键「一键启动iT」选择「以管理员身份运行」，或在 UAC 弹窗中点击「是」。`n`n（无需去任务管理器手动杀进程）",
            "iT 启动器需要管理员权限",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning) | Out-Null
    } catch {
        try {
            $vbs = "MsgBox ""iT 启动器需要管理员权限：请右键「一键启动iT」以管理员身份运行。"", 48, ""iT 启动器"""
            $tmp = Join-Path $env:TEMP ('it_admin_hint_' + [guid]::NewGuid().ToString('N') + '.vbs')
            Set-Content -Path $tmp -Value $vbs -Encoding Default
            Start-Process -FilePath 'wscript.exe' -ArgumentList $tmp -WindowStyle Hidden
            Start-Sleep -Seconds 2; Remove-Item $tmp -Force -ErrorAction SilentlyContinue
        } catch {}
    }
}

# ---------- 自提权 ----------
function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $p  = New-Object Security.Principal.WindowsPrincipal($id)
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
if (-not (Test-Admin)) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName  = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""
    $psi.Verb      = 'RunAs'
    try { [Diagnostics.Process]::Start($psi) | Out-Null; exit 0 } catch { }
    Show-AdminHint
    exit 0
}

# ---------- 端口工具（必须在 Invoke-SuperSweep 之前定义）----------
function Get-PortOwners([int]$port) {
    try {
        $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if ($conns) { return @($conns | Select-Object -ExpandProperty OwningProcess -Unique) }
    } catch {}
    return @()
}

function Remove-StaleByPort([int[]]$ports) {
    foreach ($p in $ports) {
        foreach ($pid_ in (Get-PortOwners $p)) {
            try {
                $ci = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $pid_)
                if ($ci) {
                    Write-Log ('清理端口 {0} 残留 pid={1} {2} cmd={3}' -f $p, $pid_, $ci.Name, $ci.CommandLine)
                    Stop-Process -Id $pid_ -Force -ErrorAction Stop
                }
            } catch { Write-Log ('清理 pid={0} 失败: {1}' -f $pid_, $_.Exception.Message) }
        }
    }
}

# ---------- 超级清道夫 ----------
function Invoke-SuperSweep {
    $list = @('NapCatWinBootMain', 'NapCat', 'NapCatQQ', 'NapCatShell')
    foreach ($n in $list) {
        Get-Process -Name $n -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    # 防误杀：只杀 iT 目录下的 QQ，绝不碰系统/个人 QQ
    Get-CimInstance Win32_Process -Filter "Name='QQ.exe' OR Name='QQNT.exe'" |
      Where-Object { $_.ExecutablePath -and $_.ExecutablePath -like 'D:\iT\*' } |
      ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
    Remove-StaleByPort ([int[]]@(6099, 3000, 3001, 8787, 5173, 8777))
    Start-Sleep -Seconds 1
}

# ---------- 抢锁 ----------
New-Item -ItemType Directory -Path (Split-Path $cfg.logFile) -Force | Out-Null
$createdNew = $false
$mutex = $null
for ($try = 0; $try -lt 3; $try++) {
    $mutex = New-Object System.Threading.Mutex($true, $cfg.mutexName, [ref]$createdNew)
    if ($createdNew) { break }
    $stale = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*launcher.ps1*' -and $_.ProcessId -ne $PID })
    foreach ($p in $stale) {
        try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch {}
    }
    Start-Sleep -Seconds 1
    try { $mutex.ReleaseMutex() } catch {}
    try { $mutex.Dispose() } catch {}
    $mutex = $null
}
if (-not $createdNew) { Show-AdminHint; exit 0 }
Invoke-SuperSweep

# ★ 双击=重启：把还活着的 DSH 老大连同整串跟班一起清掉
# （只杀老大不够，后端 --expose-internals 会变孤儿继续占锁）
try {
    $script:existingDsh = @()
    try {
        $script:existingDsh = @(Get-CimInstance Win32_Process -Filter ("Name='{0}.exe'" -f $cfg.dsh.processName) -ErrorAction Stop |
            Where-Object {
                $_.CommandLine -and
                ($_.CommandLine -notmatch $cfg.dsh.mainExcludePattern) -and
                ($_.CommandLine -like ('*' + $cfg.dsh.workDir + '*'))
            })
    } catch {
        Write-Log ('[警告] 检测既有 DSH 失败：{0}' -f $_.Exception.Message)
    }

    if ($script:existingDsh.Count -gt 0) {
        Write-Log ('检测到 iT 已在运行（DSH 主进程 {0} 个）→ 按"双击=重启"清场' -f $script:existingDsh.Count)

        foreach ($e in $script:existingDsh) {
            $ep = [int]$e.ProcessId
            Write-Log ('  结束 DSH 进程树 pid={0}（含全部子进程）' -f $ep)
            try {
                $tk = Start-Process -FilePath "$env:SystemRoot\System32\taskkill.exe" -ArgumentList ('/PID {0} /T /F' -f $ep) -NoNewWindow -Wait -PassThru
                Write-Log ('    taskkill 退出码={0}' -f $tk.ExitCode)
            } catch {
                Write-Log ('    taskkill 失败，退回单杀：{0}' -f $_.Exception.Message)
                try { Stop-Process -Id $ep -Force -ErrorAction Stop } catch { }
            }
        }

        $sw2 = [Diagnostics.Stopwatch]::StartNew()
        while ($sw2.Elapsed.TotalSeconds -lt 20) {
            $left = @(Get-CimInstance Win32_Process -Filter ("Name='{0}.exe'" -f $cfg.dsh.processName) -ErrorAction SilentlyContinue |
                Where-Object { $_.CommandLine -and ($_.CommandLine -like ('*' + $cfg.dsh.workDir + '*')) })
            if ($left.Count -eq 0) { break }
            foreach ($r in $left) {
                try {
                    Write-Log ('  强杀残留 pid={0}' -f $r.ProcessId)
                    Stop-Process -Id ([int]$r.ProcessId) -Force -ErrorAction Stop
                } catch { }
            }
            Start-Sleep -Milliseconds 500
        }

        $final = @()
        for ($i = 0; $i -lt 10; $i++) {
            $final = @(Get-CimInstance Win32_Process -Filter ("Name='{0}.exe'" -f $cfg.dsh.processName) -ErrorAction SilentlyContinue |
                Where-Object {
                    $_.CommandLine -and
                    ($_.CommandLine -notmatch $cfg.dsh.mainExcludePattern) -and
                    ($_.CommandLine -like ('*' + $cfg.dsh.workDir + '*'))
                })
            if ($final.Count -eq 0) { break }
            Start-Sleep -Milliseconds 500
        }

        if ($final.Count -gt 0) {
            Write-Log ('[错误] 旧 DSH 主进程没退干净（{0} 个：{1}）：请手动重启电脑后再启动。' -f $final.Count, (($final | ForEach-Object { $_.ProcessId }) -join ','))
            exit 2
        }

        Write-Log '旧实例已清空，继续正常启动'
        Start-Sleep -Milliseconds 800
    }
} catch {
    Write-Log ('[警告] 双击重启清场环节异常，按原流程继续：{0}' -f $_.Exception.Message)
}
# ★ 双击=重启 补丁结束

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class JobNative {
    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct IO_COUNTERS {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CreateJobObject(IntPtr sa, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint len);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool IsProcessInJob(IntPtr proc, IntPtr job, out bool result);
}
'@

$KILL_ON_JOB_CLOSE = 0x2000
$JOB_OBJECT_EXTENDED_LIMIT_INFORMATION = 9
$job = [IntPtr]::Zero
$procs = @()

function New-JobObject {
    $h = [JobNative]::CreateJobObject([IntPtr]::Zero, $null)
    if ($h -eq [IntPtr]::Zero) { throw ('CreateJobObject 失败: {0}' -f [Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    $info = New-Object JobNative+JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    $info.BasicLimitInformation.LimitFlags = $KILL_ON_JOB_CLOSE
    $size = [Runtime.InteropServices.Marshal]::SizeOf($info)
    $ptr = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
    try {
        [Runtime.InteropServices.Marshal]::StructureToPtr($info, $ptr, $false)
        if (-not [JobNative]::SetInformationJobObject($h, $JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, $ptr, [uint32]$size)) {
            throw ('SetInformationJobObject 失败: {0}' -f [Runtime.InteropServices.Marshal]::GetLastWin32Error())
        }
    } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($ptr) }
    return $h
}

function Add-ToJob([System.Diagnostics.Process]$p) {
    try {
        $p.Refresh()
        if ($p.HasExited) { Write-Log ('进程已退出，跳过纳管 pid={0}' -f $p.Id); return }
        $ok = [JobNative]::AssignProcessToJobObject($script:job, $p.Handle)
        if ($ok) { Write-Log ('已纳管 pid={0} {1}' -f $p.Id, $p.ProcessName) }
        else { Write-Log ('[警告] 纳管失败 pid={0} err={1}（可能已被其他 Job 占用，靠端口兜底）' -f $p.Id, [Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    } catch { Write-Log ('[警告] 纳管异常 pid={0}: {1}' -f $p.Id, $_.Exception.Message) }
}

function Wait-PortReady([int]$port, [int]$timeoutSec) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $timeoutSec) {
        if ((Get-PortOwners $port).Count -gt 0) { return $true }
        Start-Sleep -Milliseconds $cfg.timing.pollMs
    }
    return $false
}

function Get-DshMainProcesses {
    $all = @(Get-CimInstance Win32_Process -Filter ("Name='{0}.exe'" -f $cfg.dsh.processName) -ErrorAction SilentlyContinue)
    return @($all | Where-Object {
        $_.CommandLine -and ($_.CommandLine -notmatch $cfg.dsh.mainExcludePattern) -and
        ($_.CommandLine -like ('*' + $cfg.dsh.workDir + '*'))
    })
}

function Test-DshAlive([int]$pid_) {
    $p = $null
    try   { $p = [Diagnostics.Process]::GetProcessById($pid_); return (-not $p.WaitForExit(0)) }
    catch { return $true }
    finally { if ($p) { $p.Dispose() } }
}
function Get-DshTrackedMains([datetime]$since) {
    $all = @(Get-CimInstance Win32_Process -Filter ("Name='{0}.exe'" -f $cfg.dsh.processName) -ErrorAction Stop)
    return @($all | Where-Object {
        $_.CommandLine -and
        ($_.CommandLine -notmatch $cfg.dsh.mainExcludePattern) -and
        ($_.CommandLine -like ('*' + $cfg.dsh.workDir + '*')) -and
        ([datetime]$_.CreationDate -ge $since)
    } | Where-Object { Test-DshAlive ([int]$_.ProcessId) })
}

function Start-Member([string]$file, [string]$args_, [string]$workDir, [string]$windowStyle) {
    $sp = @{
        FilePath = $file
        WorkingDirectory = $workDir
        PassThru = $true
        WindowStyle = $windowStyle
    }
    if ($args_) { $sp.ArgumentList = $args_ }
    $p = Start-Process @sp
    Add-ToJob $p
    $script:procs += $p
    return $p
}

try {
    Write-Log '===== Launcher 启动 ====='

    # ① 建 Job（KILL_ON_JOB_CLOSE：launcher 一退出，内核清空整窝）
    $script:job = New-JobObject
    Write-Log 'Job Object 已创建（KILL_ON_JOB_CLOSE）'

    # ② 启动前清残留：8787 与 5173 都要清
    Remove-StaleByPort ([int[]]$cfg.portsToCleanOnStart)
    Start-Sleep -Seconds 1

    # ③ 拉起 NapCat
    $nap = Start-Member $cfg.napcat.exe $cfg.napcat.args $cfg.napcat.workDir 'Minimized'
    Write-Log ('NapCat 已启动 pid={0}' -f $nap.Id)
    foreach ($p in $cfg.napcat.readyPorts) {
        if (-not (Wait-PortReady ([int]$p) ([int]$cfg.timing.portReadyTimeoutSec))) {
            Write-Log ('[警告] NapCat 端口 {0} 等待超时，继续' -f $p)
        }
    }

    # ④ 正确托管 bat
    $batArg = '/d /s /c ""' + $cfg.panel.bat + '""'
    $sp = @{
        FilePath = $env:ComSpec
        ArgumentList = $batArg
        WorkingDirectory = $cfg.panel.workDir
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = $cfg.panel.stdoutLog
        RedirectStandardError = $cfg.panel.stderrLog
    }
    $panel = Start-Process @sp
    Add-ToJob $panel
    $script:procs += $panel
    Write-Log ('面板 bat 已托管 pid={0}' -f $panel.Id)

    # 等 8787 真正就绪
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $bridgeReady = $false
    while ($sw.Elapsed.TotalSeconds -lt ([int]$cfg.timing.portReadyTimeoutSec)) {
        if ((Get-PortOwners 8787).Count -gt 0) {
            try {
                $r = Invoke-WebRequest -Uri $cfg.panel.healthUrl -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
                if ($r.StatusCode -eq 200) { $bridgeReady = $true; break }
            } catch { }
        }
        Start-Sleep -Milliseconds $cfg.timing.pollMs
    }
    if (-not $bridgeReady) { Write-Log '[警告] 8787 健康检查超时，仍继续启动 DSH' }

    # ⑤ 最后拉起 DSH
    $dsh = Start-Member $cfg.dsh.exe '' $cfg.dsh.workDir 'Normal'
    Write-Log ('DSH 已启动 pid={0}' -f $dsh.Id)
    Start-Sleep -Seconds ([int]$cfg.dsh.startupGraceSec)

    # ⑥ 终极版：锚点单调 + 启动基线过滤 + 一次性接管 + 状态去重 + 单出口休眠
    Write-Log '进入守护：等待 DSH 主进程消失…'
    try   { $bootBase = ([datetime]$dsh.StartTime).AddSeconds(-2) }
    catch { $bootBase = (Get-Date).AddSeconds(-([int]$cfg.dsh.startupGraceSec + 15)) }
    $watchProc      = $dsh
    $watchPid       = [int]$dsh.Id
    $knownPids      = @($watchPid)
    $confirmSec     = [int]$cfg.timing.shutdownConfirmSec
    $zombieGuardSec = 20
    $sleepMs        = [int]$cfg.timing.pollMs
    $exitAnchor     = $null
    $handoffUsed    = $false
    $absentSince    = $null
    $emptyStreak    = 0
    $goneSec        = 0
    $lastState      = ''

    while ($true) {
        $mains = $null
        $state = 'RUNNING'
        $msg   = ''
        $motherExited = $false
        try { $motherExited = $watchProc.WaitForExit(0) } catch { $state = 'PROC_ERR'; $msg = '母进程句柄读取失败，按未退出处理' }

        if ($motherExited -and $null -eq $exitAnchor) {
            $exitAnchor = Get-Date
            $sleepMs    = 1000
            $state      = 'ANCHOR'
            $msg        = ('母进程 pid={0} 已 signaled → 启动 {1}s 幽灵兜底（孤儿进程无法取消）' -f $watchPid, $zombieGuardSec)
        }

        try   { $mains = @(Get-DshTrackedMains $bootBase) }
        catch { $mains = $null; $state = 'WMI_ERR'; $msg = ('主进程查询失败，状态不重置: {0}' -f $_.Exception.Message) }

        if ($motherExited -and $mains -and -not $handoffUsed) {
            $cand = @($mains | Where-Object { ([int]$_.ProcessId -ne $watchPid) -and ($knownPids -notcontains [int]$_.ProcessId) })
            if ($cand.Count -gt 0) {
                try {
                    $newPid      = [int]$cand[0].ProcessId
                    $watchProc   = [Diagnostics.Process]::GetProcessById($newPid)
                    $watchPid    = $newPid
                    $knownPids  += $newPid
                    $handoffUsed = $true
                    $exitAnchor  = $null; $absentSince = $null; $emptyStreak = 0
                    $sleepMs     = [int]$cfg.timing.pollMs
                    $state       = 'TAKEOVER'
                    $msg         = ('DSH 真重启：接管新主进程 pid={0}，重新守护（接管仅此一次）' -f $newPid)
                } catch { }
            }
        }

        if ($state -ne 'TAKEOVER' -and $state -ne 'WMI_ERR' -and $state -ne 'PROC_ERR') {
            if (-not $motherExited) { $absentSince = $null; $emptyStreak = 0 }
            else {
                if ($null -eq $absentSince) { $absentSince = Get-Date; $msg = ('已无有效活主进程，进入 {0}s 同关确认窗口' -f $confirmSec) }
                $state = 'CONFIRM'
                $emptyStreak++
                $goneSec = ((Get-Date) - $absentSince).TotalSeconds
            }
        }

        if ($state -ne $lastState -and $msg) { Write-Log $msg; $lastState = $state }

        if ($state -ne 'WMI_ERR' -and $motherExited -and $null -ne $absentSince -and
            $goneSec -ge $confirmSec -and $emptyStreak -ge 3) {
            Write-Log ('DSH 已确认退出（{0}s 空窗）→ 开始同关清理' -f [int]$goneSec); break
        }
        if ($null -ne $exitAnchor -and (((Get-Date) - $exitAnchor).TotalSeconds -ge $zombieGuardSec)) {
            Write-Log ('[兜底] 母进程 pid={0} 已 signaled 满 {1}s，强制同关清理' -f $watchPid, $zombieGuardSec); break
        }
        Start-Sleep -Milliseconds $sleepMs
    }

    # ⑦ 优雅期
    Start-Sleep -Seconds ([int]$cfg.timing.graceSec)

    # ⑧ 精确兜底
    Remove-StaleByPort ([int[]]@(8787, 5173, 6099, 3000, 3001))
    foreach ($n in $cfg.napcat.processNames) {
        Get-Process -Name $n -ErrorAction SilentlyContinue | ForEach-Object {
            Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
        }
    }
} catch {
    Write-Log ('[异常] {0}' -f $_.Exception.Message)
} finally {
    if ($script:job -ne [IntPtr]::Zero) { [void][JobNative]::CloseHandle($script:job) }
    foreach ($n in @('NapCatWinBootMain')) {
        Get-Process -Name $n -ErrorAction SilentlyContinue |
            ForEach-Object { try { Stop-Process -Id $_.Id -Force } catch {} }
    }
    Get-CimInstance Win32_Process -Filter "Name='QQ.exe' OR Name='QQNT.exe'" |
      Where-Object { $_.ExecutablePath -and $_.ExecutablePath -like 'D:\iT\*' } |
      ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
    Start-Sleep -Seconds ([int]$cfg.timing.finalVerifySec)
    Write-Log '===== Launcher 退出（同关完成）====='
    [void]$mutex.ReleaseMutex()
    $mutex.Dispose()
}
