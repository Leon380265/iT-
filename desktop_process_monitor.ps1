<#
================================================================================
 L0 只读外置进程监视器 —— desktop_process_monitor.ps1
 归属：Watchdog 第一轮补丁 · 宿主运行时受控观测方案 v3 配套监视器
 状态：L0 准备阶段【仅生成脚本，未运行】。未经龙娘进一步明确批准，不得运行本脚本。

 授权边界（强制）：
   - 本脚本只做只读枚举与记录；不包含任何进程清理 / 终止动作。
   - 不调用 Stop-Process、taskkill、kill、Remove-Item 进程终止路径；不扩大匹配范围。
   - 进程清理须在后续单独批准的清理流程中，按四要素归属核验后执行，不在本脚本内。
   - 不读取、不落盘环境变量；不记录 stdin/stdout/stderr 正文；命令行只存脱敏摘要。

 观测口径：
   - 纳入本次样本的前提：按参数边界分词后，明确的 -TestTag 参数值与本次标记逐字
     相等；引号内部出现的 -TestTag 文本属于其他参数值，不作为独立参数识别。
     无法无歧义识别标记归属时记 uncertain，不纳入样本。
   - 采样间隔为计划值（默认 300ms）；相邻采样间隔 gapMs 以单调时钟（Stopwatch）
     实测为准，计划间隔不构成实际误差上限；可读墙钟时间戳单独保留。
   - 时间口径区分：采样窗口截止（WindowSeconds）、单次 CIM 操作超时
     （OperationTimeoutSec）、窗口结束（windowEnd）、summary 写完（summaryWriteEnd）、
     脚本退出（scriptExit，通常不可在自身记录中可靠落盘）。
   - 产物完整性状态：complete / incomplete / partial-failure / marker-unwritable；
     缺少 summary 的 JSONL 不得视为完整观测。
   - T2 退出时间只能得到区间 [lastSeen, firstGone]，本脚本不输出精确 exit/close 时刻。

 参数：
   -TestTag          本次测试唯一标记（必填；字符集 A-Z a-z 0-9 _ -，长度 3-40）
   -SampleIntervalMs 计划采样间隔，默认 300，硬范围 50-10000 ms
   -WindowSeconds    采样窗口截止，默认 120，硬范围 1-120 秒（不得突破 120）
   -CimTimeoutSec    单次 CIM 操作超时（-OperationTimeoutSec），默认 10，范围 1-60 秒；
                     该超时仅约束与 CIM 服务的单次请求交互，不是本地整个枚举/遍历
                     的绝对墙钟硬超时，也不保证中断本地后续处理。
   -OutputDir        观测产物目录，规范化后必须位于 D:\iT\ 内，且不得经过
                     junction / 符号链接 / reparse point；越界或无法确认即拒绝
   -AttributionRefJson 可选；既有测试进程四要素基线 JSON；路径必须位于 D:\iT\ 内

 输出（运行时生成，本轮未生成）：
   - <OutputDir>\monitor_<TestTag>_<yyyyMMdd-HHmmss>.jsonl 逐采样事件
   - <OutputDir>\monitor_<TestTag>_<yyyyMMdd-HHmmss>_summary.json 窗口汇总
   - 文件以 CreateNew 原子方式创建；目标已存在即失败，禁止覆盖；关键写入失败
     必须标记不完整，不得报告完整成功。
================================================================================
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$TestTag,

    [int]$SampleIntervalMs = 300,

    [int]$WindowSeconds = 120,

    [int]$CimTimeoutSec = 10,

    [string]$OutputDir = (Join-Path $PSScriptRoot '..\logs'),

    [string]$AttributionRefJson = ''
)

# ---------------------------------------------------------------------------
# 0. 纯函数（隔离可单测；不含进程枚举与主流程写入副作用）
# ---------------------------------------------------------------------------

$script:AllowedTagPattern = '^[A-Za-z0-9_-]{3,40}$'
$script:ITRoot = 'D:\iT'
$script:SecretPattern = '(?i)(api[_-]?key|secret|token|password|passwd|cookie|sessionid|access[_-]?key|AKIA|sk-)'

function Test-TestTag {
    <# 校验 TestTag 字符集与长度，防文件名/路径注入。 #>
    param([string]$Tag)
    if ([string]::IsNullOrWhiteSpace($Tag)) { return $false }
    return ($Tag -match $script:AllowedTagPattern)
}

function Test-ReparseComponent {
    <#
      检查单个已存在路径组件是否为 reparse point / junction / symbolic link。
      不存在的组件返回 $false（交由父级链校验）；无法可靠确认时按不安全处理。
    #>
    param([string]$ComponentPath)

    if (-not (Test-Path -LiteralPath $ComponentPath)) { return $false }
    try {
        $item = Get-Item -LiteralPath $ComponentPath -Force -ErrorAction Stop
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { return $true }
        if (-not [string]::IsNullOrWhiteSpace($item.LinkType)) { return $true }
        return $false
    } catch {
        # 无法可靠确认组件类型：按不安全处理，交由调用方拒绝。
        throw "无法确认路径组件类型，已拒绝: $ComponentPath"
    }
}

function Test-PathReparseChain {
    <#
      逐级复查已存在路径组件是否命中 reparse point / junction / symbolic link。
      返回 [pscustomobject]@{ Safe=$bool; HitComponent=''; Reason='' }。
      用于目录创建后、文件创建前的 TOCTOU 复查；该复查只能缩小检查与创建之间的
      窗口，不能在并发文件系统变化下完全消除 TOCTOU 风险。
    #>
    param([string]$FullPath)

    if ([string]::IsNullOrWhiteSpace($FullPath)) {
        return [pscustomobject]@{ Safe = $false; HitComponent = ''; Reason = '路径为空' }
    }
    $parts = $FullPath.Split('\')
    $cur = ''
    foreach ($part in $parts) {
        if ([string]::IsNullOrEmpty($part)) { continue }
        $cur = if ([string]::IsNullOrEmpty($cur)) { $part + '\' } else { Join-Path $cur $part }
        if (Test-ReparseComponent -ComponentPath $cur) {
            return [pscustomobject]@{ Safe = $false; HitComponent = $cur; Reason = '路径组件为联接/符号链接/reparse point' }
        }
    }
    return [pscustomobject]@{ Safe = $true; HitComponent = ''; Reason = '' }
}

function Resolve-SafePath {
    <#
      规范化路径；强制位于 D:\iT\ 内；逐级检查现有组件不得为 junction / 符号链接 /
      reparse point。前缀越界、命中联接点或无法确认时立即拒绝。返回全路径。
    #>
    param([string]$Path)

    if ([string]::IsNullOrWhiteSpace($Path)) { throw '路径为空，已拒绝。' }
    $full = [IO.Path]::GetFullPath($Path)

    $inRoot = $full.Equals($script:ITRoot, [StringComparison]::OrdinalIgnoreCase) -or
              $full.StartsWith($script:ITRoot + '\', [StringComparison]::OrdinalIgnoreCase)
    if (-not $inRoot) {
        throw ("路径越界：{0} 不在 {1}\ 内，已拒绝。" -f $full, $script:ITRoot)
    }

    $chain = Test-PathReparseChain -FullPath $full
    if (-not $chain.Safe) { throw ($chain.Reason + ': ' + $chain.HitComponent) }
    return $full
}

function Try-ParseLong {
    <# 安全转换为 long；失败返回 Ok=$false，不抛出异常。 #>
    param($Value)
    if ($null -eq $Value) { return [pscustomobject]@{ Ok = $false; Value = 0L } }
    $v = 0L
    if ([long]::TryParse([string]$Value, [ref]$v)) {
        return [pscustomobject]@{ Ok = $true; Value = $v }
    }
    return [pscustomobject]@{ Ok = $false; Value = 0L }
}

function Test-NonNegInteger {
    <# 判断值是否为可安全转换的非负整数（long 范围）；转换异常返回 $false，不抛出。 #>
    param($Value)
    $p = Try-ParseLong -Value $Value
    return ($p.Ok -and $p.Value -ge 0)
}

function Test-CimCreationDate {
    <#
      判断 CreationDate 是否为可成功解析的日期：接受 DateTime 对象、标准 ISO 字符串、
      或 WMI/CIM 原始日期（yyyyMMddHHmmss.ffffff[+/-UUU]）。解析异常返回 $false，不抛出。
    #>
    param($Value)
    if ($null -eq $Value) { return $false }
    if ($Value -is [DateTime]) { return $true }
    $s = [string]$Value
    if ([string]::IsNullOrWhiteSpace($s)) { return $false }

    $d = [DateTime]::MinValue
    if ([DateTime]::TryParse($s, [ref]$d)) { return $true }

    if ($s -match '^\d{14}(\.\d{1,7})?([+-]\d{3})?$') {
        try {
            [DateTime]::ParseExact($s.Substring(0, 14), 'yyyyMMddHHmmss', [Globalization.CultureInfo]::InvariantCulture) | Out-Null
            return $true
        } catch { return $false }
    }
    return $false
}

function Split-CommandLineArgs {
    <#
      按 PowerShell 命令行参数边界做分词（字符扫描器），正确处理单/双引号、
      反引号与引号转义；引号内部的文本并入所属参数值，不会被切成独立参数。
      返回 Tokens（去引号后的字面量数组）、Closed（引号是否闭合）、Reason。
      不使用简单引号计数代替参数解析。
    #>
    param([string]$Line)

    $tokens = New-Object System.Collections.Generic.List[string]
    if ([string]::IsNullOrWhiteSpace($Line)) {
        return [pscustomobject]@{ Tokens = @(); Closed = $true; Reason = '' }
    }

    $cur = New-Object System.Text.StringBuilder
    $i = 0; $n = $Line.Length
    $inDq = $false; $inSq = $false; $closed = $true

    while ($i -lt $n) {
        $ch = $Line[$i]

        if ($inDq) {
            if ($ch -eq '`') {
                if ($i + 1 -lt $n) { [void]$cur.Append($Line[$i + 1]); $i += 2; continue }
                $closed = $false; break
            }
            if ($ch -eq '"') {
                if ($i + 1 -lt $n -and $Line[$i + 1] -eq '"') { [void]$cur.Append('"'); $i += 2; continue }
                $inDq = $false; $i++; continue
            }
            [void]$cur.Append($ch); $i++; continue
        }

        if ($inSq) {
            if ($ch -eq "'") {
                if ($i + 1 -lt $n -and $Line[$i + 1] -eq "'") { [void]$cur.Append("'"); $i += 2; continue }
                $inSq = $false; $i++; continue
            }
            [void]$cur.Append($ch); $i++; continue
        }

        if ($ch -eq ' ') {
            if ($cur.Length -gt 0) { $tokens.Add($cur.ToString()); [void]$cur.Clear() }
            $i++; continue
        }
        if ($ch -eq '"') { $inDq = $true; $i++; continue }
        if ($ch -eq "'") { $inSq = $true; $i++; continue }
        if ($ch -eq '`') {
            if ($i + 1 -lt $n) { [void]$cur.Append($Line[$i + 1]); $i += 2; continue }
            $closed = $false; break
        }
        [void]$cur.Append($ch); $i++
    }

    if ($inDq -or $inSq) { $closed = $false }
    if ($cur.Length -gt 0) { $tokens.Add($cur.ToString()) }

    return [pscustomobject]@{ Tokens = $tokens.ToArray(); Closed = $closed; Reason = $(if (-not $closed) { '引号未闭合' } else { '' }) }
}

function Resolve-TestTagFromCmdLine {
    <#
      基于参数边界分词结果识别明确的 -TestTag 参数及其值。
      支持前缀 - / -- / –（en-dash）/ —（em-dash），形式 -TestTag <v>、-TestTag=<v>、
      –TestTag=<v>；支持引号包裹与值内含空格。引号内部出现的 -TestTag 属于其他参数值，
      不会被当作独立参数。
      返回三态：
        match    —— 仅识别到一个明确参数，其值与 ExpectedTag 逐字（大小写敏感）相等；
        nomatch  —— 未识别到 TestTag 参数，或唯一值与 ExpectedTag 不等；
        uncertain —— 引号未闭合、重复参数值冲突、空值、转义/分词无法无歧义识别；
                     此时不纳入样本。
    #>
    param([string]$CommandLine, [string]$ExpectedTag)

    $nomatch = [pscustomobject]@{ status = 'nomatch'; value = ''; reason = '' }
    if ([string]::IsNullOrWhiteSpace($CommandLine) -or [string]::IsNullOrWhiteSpace($ExpectedTag)) {
        return $nomatch
    }

    $parts = Split-CommandLineArgs -Line $CommandLine
    if (-not $parts.Closed) {
        return [pscustomobject]@{ status = 'uncertain'; value = ''; reason = $parts.Reason }
    }
    $tokens = $parts.Tokens

    $tagValues = New-Object System.Collections.Generic.List[string]
    for ($k = 0; $k -lt $tokens.Count; $k++) {
        $tok = $tokens[$k]
        if ([string]::IsNullOrWhiteSpace($tok)) { continue }

        $eqIdx = $tok.IndexOf('=')
        $left = if ($eqIdx -ge 0) { $tok.Substring(0, $eqIdx) } else { $tok }
        $right = if ($eqIdx -ge 0) { $tok.Substring($eqIdx + 1) } else { $null }

        # 去掉前导 ASCII 连字符 / en-dash / em-dash 后做参数名比较。
        $normName = $left -replace '^[-–—]+', ''
        if ($normName -ne 'TestTag') { continue }

        if ($null -ne $right) {
            $tagValues.Add($right)
        } else {
            # -TestTag 形式：取下一 token 作为值；无下一 token 记空值。
            if ($k + 1 -lt $tokens.Count) { $tagValues.Add($tokens[$k + 1]) }
            else { $tagValues.Add('') }
        }
    }

    if ($tagValues.Count -eq 0) { return $nomatch }

    $distinct = $tagValues | Select-Object -Unique
    if ($distinct.Count -gt 1) {
        return [pscustomobject]@{ status = 'uncertain'; value = ''; reason = '重复 -TestTag 参数值冲突' }
    }

    $only = [string]($distinct | Select-Object -First 1)
    if ([string]::IsNullOrWhiteSpace($only)) {
        return [pscustomobject]@{ status = 'uncertain'; value = ''; reason = 'TestTag 值为空' }
    }

    if ($only -ceq $ExpectedTag) {
        return [pscustomobject]@{ status = 'match'; value = $only; reason = '' }
    }
    return [pscustomobject]@{ status = 'nomatch'; value = $only; reason = '值与本次标记不等' }
}

function Redact-CmdLineSummary {
    <#
      命令行最小化脱敏：只保留脚本名是否存在、测试标记解析状态、参数个数；
      不保留完整命令行正文；命中敏感片段替换为 <redacted>。
    #>
    param([string]$CommandLine, [string]$Tag)

    if ([string]::IsNullOrWhiteSpace($CommandLine)) {
        return [pscustomobject]@{ hasScriptName = $false; scriptName = ''; tagStatus = 'nomatch'; tagReason = ''; argCount = 0; redacted = $true }
    }

    $line = $CommandLine
    if ($line -match $script:SecretPattern) {
        $line = [regex]::Replace($line, $script:SecretPattern, '<redacted>')
    }

    $scriptName = ''
    if ($line -match 'desktop-action\.ps1') { $scriptName = 'desktop-action.ps1' }

    $tagRes = Resolve-TestTagFromCmdLine -CommandLine $line -ExpectedTag $Tag
    $argCount = ($line -split '\s+' | Where-Object { $_ }).Count

    return [pscustomobject]@{
        hasScriptName = [bool]$scriptName
        scriptName    = $scriptName
        tagStatus     = $tagRes.status
        tagReason     = $tagRes.reason
        argCount      = $argCount
        redacted      = $true
    }
}

function Redact-Error {
    <#
      异常信息收紧脱敏：不保存原始 Exception.Message；只保留异常类型名与固定
      错误类别，避免路径、凭据、命令行参数等敏感内容进入观测产物。
      类别固定枚举：enumeration / filesystem / parameter / unknown。
    #>
    param($Exception, [string]$Category = 'unknown')

    $type = if ($Exception) { $Exception.GetType().Name } else { 'UnknownError' }
    $allowed = @('enumeration', 'filesystem', 'parameter', 'unknown')
    $cat = if ($allowed -contains $Category) { $Category } else { 'unknown' }

    return [pscustomobject]@{ errorType = $type; category = $cat }
}

function Test-BaselineValid {
    <#
      校验四要素基线是否完整且格式有效：
        PID               —— 可安全转换的非负整数（long 范围）；
        CreationDate      —— 可按 CIM/标准日期格式成功解析；
        ParentProcessId   —— 可安全转换的非负整数（long 范围）；
        TestTag           —— 非空有效字符串。
      任一字段缺失、类型错误、格式错误或数值越界整体返回 $false（调用方标 unknown）；
      所有转换均在 TryParse 内完成，不因类型转换异常中断监视器。
    #>
    param($Ref)

    if ($null -eq $Ref) { return $false }
    if (-not (Test-NonNegInteger -Value $Ref.PID)) { return $false }
    if (-not (Test-CimCreationDate -Value $Ref.CreationDate)) { return $false }
    if (-not (Test-NonNegInteger -Value $Ref.ParentProcessId)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$Ref.TestTag)) { return $false }
    return $true
}

function Get-AttributionCheck {
    <#
      四要素归属只读核验：ProcessId / CreationDate / ParentProcessId / TestTag。
      PID/PPID 统一按 long 比较；无效数值不进入 match 判定。
      三态：match / mismatch / unknown（无基线、字段缺失或格式无效）。本函数不执行终止动作。
    #>
    param(
        [long]$ProcessId,
        [string]$CreationDate,
        [long]$ParentProcessId,
        [string]$TagStatus,
        [string]$ExpectedTag,
        $Ref
    )

    if (-not (Test-BaselineValid -Ref $Ref)) {
        $reasons = @()
        if ($null -eq $Ref) { $reasons += '无归属基线' }
        else { $reasons += '基线字段缺失或格式无效，未进入逐项比对' }
        if ($TagStatus -ne 'match') { $reasons += '命令行缺少或无法确认本次测试标记' }
        return [pscustomobject]@{
            fourElementStatus = 'unknown'
            checks = [ordered]@{
                processId      = 'unknown'
                creationDate   = 'unknown'
                parentProcessId = 'unknown'
                testTag        = $TagStatus
            }
            reasons = $reasons
        }
    }

    $pidRef = (Try-ParseLong -Value $Ref.PID).Value
    $parentRef = (Try-ParseLong -Value $Ref.ParentProcessId).Value
    $pidMatch = $pidRef -eq $ProcessId
    $creationMatch = [string]$Ref.CreationDate -eq $CreationDate
    $parentMatch = $parentRef -eq $ParentProcessId
    $tagMatch = ($TagStatus -eq 'match') -and ([string]$Ref.TestTag -ceq $ExpectedTag)

    $reasons = @()
    if (-not $pidMatch) { $reasons += 'ProcessId 与基线不一致（可能 PID 重用）' }
    if (-not $creationMatch) { $reasons += 'CreationDate 与基线不一致' }
    if (-not $parentMatch) { $reasons += 'ParentProcessId 与基线不一致' }
    if (-not $tagMatch) { $reasons += 'TestTag 与基线不一致或命令行缺标记/标记不确定' }

    $status = if ($pidMatch -and $creationMatch -and $parentMatch -and $tagMatch) { 'match' } else { 'mismatch' }

    return [pscustomobject]@{
        fourElementStatus = $status
        checks = [ordered]@{
            processId      = $(if ($pidMatch) { 'match' } else { 'mismatch' })
            creationDate   = $(if ($creationMatch) { 'match' } else { 'mismatch' })
            parentProcessId = $(if ($parentMatch) { 'match' } else { 'mismatch' })
            testTag        = $(if ($tagMatch) { 'match' } else { 'mismatch' })
        }
        reasons = $reasons
    }
}

function Resolve-ObservabilityStatus {
    <#
      依据产物落盘情况与枚举成败推导完整性状态（纯函数，可隔离单测）：
        complete         —— JSONL 与 summary 均落盘，且枚举全成功；
        incomplete       —— JSONL 与 summary 均落盘，但枚举存在失败；
        partial-failure  —— JSONL 已留，但 summary 创建/写入失败，仅留部分产物，
                            且失败标记已写入 JSONL；
        marker-unwritable —— summary 未写成，且失败标记自身也无法写入；
        no-product       —— JSONL 未创建，无任何产物。
      缺少 summary 的 JSONL 不得视为 complete。
    #>
    param(
        [bool]$JsonlCreated,
        [bool]$SummaryCreated,
        [bool]$MarkerWritten,
        [int]$EnumFailCount
    )
    if (-not $JsonlCreated) { return 'no-product' }
    if (-not $SummaryCreated) {
        if (-not $MarkerWritten) { return 'marker-unwritable' }
        return 'partial-failure'
    }
    if ($EnumFailCount -gt 0) { return 'incomplete' }
    return 'complete'
}

function Get-StatSet {
    param($List)
    if ($null -eq $List -or $List.Count -eq 0) {
        return [pscustomobject]@{ count = 0; min = $null; avg = $null; max = $null }
    }
    $vals = $List.ToArray()
    return [pscustomobject]@{
        count = $vals.Count
        min   = [math]::Round(($vals | Measure-Object -Minimum).Minimum, 3)
        avg   = [math]::Round(($vals | Measure-Object -Average).Average, 3)
        max   = [math]::Round(($vals | Measure-Object -Maximum).Maximum, 3)
    }
}

# ---------------------------------------------------------------------------
# 1. 参数校验（先于任何枚举/写入）
# ---------------------------------------------------------------------------
function Invoke-ValidateParameters {
    if (-not (Test-TestTag -Tag $TestTag)) {
        throw 'TestTag 非法：仅允许 A-Z、a-z、0-9、下划线、连字符，长度 3-40；禁止路径分隔符、点、空格或引号。'
    }
    if ($WindowSeconds -lt 1 -or $WindowSeconds -gt 120) {
        throw 'WindowSeconds 必须在 1-120 秒之间；120 秒为采样窗口硬上限，不得通过参数突破。'
    }
    if ($SampleIntervalMs -lt 50 -or $SampleIntervalMs -gt 10000) {
        throw 'SampleIntervalMs 必须在 50-10000 ms 之间。'
    }
    if ($CimTimeoutSec -lt 1 -or $CimTimeoutSec -gt 60) {
        throw 'CimTimeoutSec 必须在 1-60 秒之间（映射为 -OperationTimeoutSec，单次 CIM 操作超时）。'
    }

    $safeOut = Resolve-SafePath -Path $OutputDir
    $safeRef = ''
    if (-not [string]::IsNullOrWhiteSpace($AttributionRefJson)) {
        $safeRef = Resolve-SafePath -Path $AttributionRefJson
        if (-not (Test-Path -LiteralPath $safeRef)) { $safeRef = '' }
    }

    return [pscustomobject]@{ SafeOutDir = $safeOut; SafeRefPath = $safeRef }
}

# ---------------------------------------------------------------------------
# 2. 主流程（仅直接执行本脚本时调用；隔离单测不进入此段）
# ---------------------------------------------------------------------------
function Invoke-MonitorMain {
    $ErrorActionPreference = 'Stop'
    $securityGuard = 'READONLY-OBSERVATION-ONLY: no terminate/kill/cleanup in this script'

    $validated = Invoke-ValidateParameters
    $outputDir = $validated.SafeOutDir
    $refPath = $validated.SafeRefPath

    # 目录创建失败立即停止，不继续产生不完整观测报告。
    if (-not (Test-Path -LiteralPath $outputDir)) {
        try { New-Item -ItemType Directory -Path $outputDir -Force -ErrorAction Stop | Out-Null }
        catch { throw "观测目录创建失败，已停止: $outputDir" }
    }

    # TOCTOU 复查：目录创建后、文件创建前，再次逐级检查路径组件不得为联接点。
    # 该复查只能缩小检查与创建之间的窗口，不能在并发文件系统变化下完全消除 TOCTOU。
    $dirChain = Test-PathReparseChain -FullPath $outputDir
    if (-not $dirChain.Safe) {
        throw ("输出目录路径复查命中联接/符号链接/reparse point，已停止: {0}" -f $dirChain.HitComponent)
    }

    # 可选归属基线（四要素），仅做只读比对；读取失败按无基线处理（unknown 三态）。
    $attributionRef = $null
    if (-not [string]::IsNullOrWhiteSpace($refPath)) {
        try {
            $attributionRef = Get-Content -LiteralPath $refPath -Raw -ErrorAction Stop | ConvertFrom-Json
        } catch {
            $attributionRef = $null
        }
    }

    # 进程名匹配口径（仅作为枚举过滤，不作为清理依据）
    $targetNames = @('pwsh.exe', 'powershell.exe', 'pwsh')

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $jsonlPath = Join-Path $outputDir ("monitor_{0}_{1}.jsonl" -f $TestTag, $stamp)
    $summaryPath = Join-Path $outputDir ("monitor_{0}_{1}_summary.json" -f $TestTag, $stamp)

    # 产物落盘状态标记（完整性状态机输入）。
    $jsonlCreated = $false
    $summaryCreated = $false
    $markerWritten = $false
    $enumSuccessCount = 0
    $enumFailCount = 0
    $enumErrorList = New-Object System.Collections.Generic.List[object]

    # 窗口启动：可读墙钟时间戳 + 单调时钟起点
    $windowStartIso = (Get-Date).ToString('o')
    $windowStartEpoch = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())

    $header = [pscustomobject]@{
        eventType               = 'header'
        testTag                 = $TestTag
        windowStartIso          = $windowStartIso
        windowStartEpoch        = $windowStartEpoch
        plannedIntervalMs       = $SampleIntervalMs
        windowSeconds           = $WindowSeconds
        cimOperationTimeoutSec  = $CimTimeoutSec
        monotonicClock          = 'Stopwatch'
        securityGuard           = $securityGuard
        note                    = 'gapMs 由单调时钟实测；计划间隔不等于实际误差上限。T2 为区间估计，无精确 exit 时刻。'
    }

    # 原子 CreateNew 创建 JSONL：目标已存在即抛 IOException，杜绝竞争窗口下的覆盖。
    $jsonlWriter = $null
    try {
        $jsonlFs = New-Object IO.FileStream($jsonlPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        $jsonlWriter = New-Object IO.StreamWriter($jsonlFs, (New-Object Text.UTF8Encoding($false)))
        $jsonlWriter.WriteLine(($header | ConvertTo-Json -Compress -Depth 4))
        $jsonlWriter.Flush()
        $jsonlCreated = $true
    } catch {
        throw '观测 JSONL 原子创建/初始化写入失败，已停止（未覆盖既有文件）。'
    }

    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $prevMonotonicStartMs = $null
    $sampleIndex = 0
    $gapMsList = New-Object System.Collections.Generic.List[double]
    $elapsedMsList = New-Object System.Collections.Generic.List[double]

    while ($stopwatch.Elapsed.TotalSeconds -lt $WindowSeconds) {

        # 采样开始：可读时间戳 + 单调时钟读数
        $sampleStartIso = (Get-Date).ToString('o')
        $sampleStartEpoch = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        $monotonicStartMs = [math]::Round($stopwatch.Elapsed.TotalMilliseconds, 3)
        $enumStopwatch = [System.Diagnostics.Stopwatch]::StartNew()

        $processes = @()
        $enumOk = $false
        try {
            # 仅取必要属性；-OperationTimeoutSec 为单次 CIM 操作超时（CIM 服务请求交互），
            # 不是本地整个枚举/遍历的绝对墙钟硬超时。
            $cim = Get-CimInstance -ClassName Win32_Process -Property `
                ProcessId, ParentProcessId, CreationDate, Name, CommandLine `
                -OperationTimeoutSec ([uint32]$CimTimeoutSec) -ErrorAction Stop
            foreach ($p in $cim) {
                if ($targetNames -notcontains $p.Name) { continue }
                $cmdLine = [string]$p.CommandLine

                # 归属明确性：仅当命令行分词后明确解析出本次 TestTag（status=match）才纳入。
                $tagRes = Resolve-TestTagFromCmdLine -CommandLine $cmdLine -ExpectedTag $TestTag
                if ($tagRes.status -ne 'match') { continue }

                # PID/PPID 安全转 long；转换失败则该进程记无效，不纳入、不中断采样。
                $procIdP = Try-ParseLong -Value $p.ProcessId
                $parentIdP = Try-ParseLong -Value $p.ParentProcessId
                if (-not $procIdP.Ok -or -not $parentIdP.Ok) {
                    $processes += [pscustomobject]@{ invalidIdentifiers = $true; commandLineSummary = (Redact-CmdLineSummary -CommandLine $cmdLine -Tag $TestTag) }
                    continue
                }

                $creationIso = ''
                if ($p.CreationDate) { $creationIso = $p.CreationDate.ToString('o') }

                $attr = Get-AttributionCheck -ProcessId $procIdP.Value `
                    -CreationDate $creationIso `
                    -ParentProcessId $parentIdP.Value `
                    -TagStatus $tagRes.status -ExpectedTag $TestTag -Ref $attributionRef

                $processes += [pscustomobject]@{
                    processId          = $procIdP.Value
                    parentProcessId    = $parentIdP.Value
                    creationDate       = $creationIso
                    commandLineSummary = (Redact-CmdLineSummary -CommandLine $cmdLine -Tag $TestTag)
                    attribution        = $attr
                }
            }
            $enumOk = $true
        } catch {
            $enumFailCount++
            $enumErrorList.Add((Redact-Error -Exception $_.Exception -Category 'enumeration'))
        }
        if ($enumOk) { $enumSuccessCount++ }

        $enumStopwatch.Stop()
        $enumerateElapsedMs = [math]::Round($enumStopwatch.Elapsed.TotalMilliseconds, 3)

        # 采样结束：可读时间戳 + 单调时钟读数（枚举耗时不等于采样结束时刻）
        $sampleEndIso = (Get-Date).ToString('o')
        $sampleEndEpoch = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        $monotonicEndMs = [math]::Round($stopwatch.Elapsed.TotalMilliseconds, 3)

        # 相邻采样间隔：单调时钟差值，不受系统时间调整影响
        $gapMs = $null
        if ($null -ne $prevMonotonicStartMs) {
            $gapMs = [math]::Round(($monotonicStartMs - $prevMonotonicStartMs), 3)
            $gapMsList.Add($gapMs)
        }
        $elapsedMsList.Add($enumerateElapsedMs)

        $sampleEvent = [pscustomobject]@{
            eventType            = 'sample'
            sampleIndex          = $sampleIndex
            sampleStartIso       = $sampleStartIso
            sampleStartEpoch     = $sampleStartEpoch
            monotonicStartMs     = $monotonicStartMs
            enumerateElapsedMs   = $enumerateElapsedMs
            sampleEndIso         = $sampleEndIso
            sampleEndEpoch       = $sampleEndEpoch
            monotonicEndMs       = $monotonicEndMs
            prevMonotonicStartMs = $prevMonotonicStartMs
            gapMs                = $gapMs
            processes            = $processes
        }
        try {
            $jsonlWriter.WriteLine(($sampleEvent | ConvertTo-Json -Compress -Depth 6))
            $jsonlWriter.Flush()
        } catch {
            throw '观测 JSONL 追加写入失败，已停止（产物不完整）。'
        }

        $prevMonotonicStartMs = $monotonicStartMs
        $sampleIndex++

        if ($stopwatch.Elapsed.TotalSeconds -lt $WindowSeconds) {
            Start-Sleep -Milliseconds $SampleIntervalMs
        }
    }

    $stopwatch.Stop()

    # windowEnd：采样窗口循环结束时刻（不等于脚本退出时刻）。
    $windowEndIso = (Get-Date).ToString('o')
    $windowEndEpoch = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
    $actualWindowMonotonicMs = [math]::Round($stopwatch.Elapsed.TotalMilliseconds, 3)

    $summary = [pscustomobject]@{
        eventType               = 'summary'
        testTag                 = $TestTag
        windowStartIso          = $windowStartIso
        windowEndIso            = $windowEndIso
        windowStartEpoch        = $windowStartEpoch
        windowEndEpoch          = $windowEndEpoch
        actualWindowMonotonicMs = $actualWindowMonotonicMs
        sampleCount             = $sampleIndex
        plannedIntervalMs       = $SampleIntervalMs
        cimOperationTimeoutSec  = $CimTimeoutSec
        enumSuccessCount        = $enumSuccessCount
        enumFailCount           = $enumFailCount
        enumErrors              = $enumErrorList
        gapMsStat               = (Get-StatSet -List $gapMsList)
        enumerateElapsedMsStat  = (Get-StatSet -List $elapsedMsList)
        timeModelNote            = '时间口径相互独立：windowEnd=采样窗口循环结束；summaryWriteEnd=summary 落盘关闭；scriptExit 发生在本流程返回之后，通常无法在自身记录中可靠落盘，标记 unobservable。OperationTimeoutSec 仅约束 CIM 服务单次请求交互，不是本地整个枚举的绝对墙钟硬超时。'
        intervalNote             = 'gapMs 为单调时钟实测相邻采样间隔；enumerateElapsedMs 仅为枚举阶段耗时，不等于采样结束时刻。T2 为区间估计 [lastSeen, firstGone]，无精确 exit 时刻。'
        cleanupAction            = 'NONE: 本脚本未执行任何进程清理或终止；归属存疑进程须停止并转人工。'
        securityGuard            = $securityGuard
    }

    # summary 以 CreateNew 原子方式创建；写入失败不伪装成功，进入部分产物分支。
    $summaryWriteError = $null
    try {
        $summaryFs = New-Object IO.FileStream($summaryPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        $summaryWriter = New-Object IO.StreamWriter($summaryFs, (New-Object Text.UTF8Encoding($false)))
        $summaryWriter.WriteLine(($summary | ConvertTo-Json -Compress -Depth 6))
        $summaryWriter.Flush()
        $summaryWriter.Close()
        $summaryFs.Close()
        $summaryCreated = $true
    } catch {
        $summaryWriteError = Redact-Error -Exception $_.Exception -Category 'filesystem'
    }

    $jsonlWriter.Close()

    # summaryWriteEnd：summary 文件落盘关闭时刻；scriptExit 不可在自身记录中可靠落盘。
    $summaryWriteEndIso = (Get-Date).ToString('o')
    $summaryWriteEndEpoch = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
    $scriptExitObservability = 'unobservable'

    # 依据落盘情况与枚举成败推导完整性状态。
    $observabilityStatus = Resolve-ObservabilityStatus -JsonlCreated $jsonlCreated `
        -SummaryCreated $summaryCreated -MarkerWritten $false -EnumFailCount $enumFailCount

    # 尝试把失败/收尾标记写入 JSONL；若连标记都写不进去，状态降级为 marker-unwritable。
    $exitNote = [pscustomobject]@{
        eventType               = 'exit-note'
        summaryWriteEndIso      = $summaryWriteEndIso
        summaryWriteEndEpoch    = $summaryWriteEndEpoch
        scriptExitObservability = $scriptExitObservability
        observabilityStatus     = $observabilityStatus
        summaryWriteError       = $summaryWriteError
    }
    try {
        $appendFs = New-Object IO.FileStream($jsonlPath, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None)
        $appendWriter = New-Object IO.StreamWriter($appendFs, (New-Object Text.UTF8Encoding($false)))
        $appendWriter.WriteLine(($exitNote | ConvertTo-Json -Compress -Depth 6))
        $appendWriter.Flush()
        $appendWriter.Close()
        $appendFs.Close()
        $markerWritten = $true
    } catch {
        $markerWritten = $false
    }

    # 重新推导最终状态（标记是否写入影响 partial-failure / marker-unwritable）。
    $observabilityStatus = Resolve-ObservabilityStatus -JsonlCreated $jsonlCreated `
        -SummaryCreated $summaryCreated -MarkerWritten $markerWritten -EnumFailCount $enumFailCount

    # 退出信息：无论标记是否落盘，都在控制台退出信息中明确说明完整性状态。
    Write-Output ("[observability] status={0}; jsonlCreated={1}; summaryCreated={2}; markerWritten={3}; enumSuccess={4}; enumFail={5}" -f `
        $observabilityStatus, $jsonlCreated, $summaryCreated, $markerWritten, $enumSuccessCount, $enumFailCount)

    # 若 summary 未写成或标记未写入，以非零退出码结束，便于外层识别不完整观测；不执行清理。
    if ($observabilityStatus -eq 'partial-failure' -or $observabilityStatus -eq 'marker-unwritable' -or $observabilityStatus -eq 'no-product') {
        exit 2
    }
}

# 直接执行本脚本时才进入主流程；dot-source / 隔离加载时不触发枚举与写入。
if ($MyInvocation.InvocationName -ne '.') {
    Invoke-MonitorMain
}
