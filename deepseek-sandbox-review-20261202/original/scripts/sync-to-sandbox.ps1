#requires -Version 5.1
<#
.SYNOPSIS
  Sync production CODE and SANITIZED base config into the isolated sandbox.
.DESCRIPTION
  - Source is READ-ONLY. This script never writes into D:\iT\dsh-im-bridge or D:\iT\dsh-home.
  - Target path is hard-locked to D:\iT\dsh-test-lab (no -Target parameter exists).
  - Real memory-hub / messages / chat logs are NEVER copied. Fake fixtures are generated instead.
  - -VerifyOnly checks path safety and prerequisites without writing anything.
.NOTES
  Does NOT start any process. Run manually ONLY after the owner approves the sandbox trial.
#>
[CmdletBinding()]
param(
    [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'

# ---------------- hard-locked paths (no override parameter by design) ----------------
$SourceRoot  = 'D:\iT\dsh-im-bridge'
$SourceData  = 'D:\iT\dsh-home\im-bridge'
$SandboxRoot = 'D:\iT\dsh-test-lab'
$SandboxSrc  = Join-Path $SandboxRoot 'src'
$SandboxData = Join-Path $SandboxRoot 'data'
$SandboxFixtures = Join-Path $SandboxRoot 'fixtures'
$ForbiddenMarkers = @('dsh-home', 'dsh-im-bridge')

function Assert-SafeTarget {
    param([Parameter(Mandatory=$true)][string]$Path)
    $full = [System.IO.Path]::GetFullPath($Path)
    $root = [System.IO.Path]::GetFullPath($SandboxRoot).TrimEnd('\') + '\'
    if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "BLOCKED: target outside sandbox: $full"
    }
    foreach ($marker in $ForbiddenMarkers) {
        if ($full -match ('(?i)' + [regex]::Escape($marker))) {
            throw "BLOCKED: target mentions forbidden path '$marker': $full"
        }
    }
    if ($full -ieq [System.IO.Path]::GetFullPath($SandboxRoot)) {
        throw 'BLOCKED: refusing to write to sandbox root itself'
    }
    return $full
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Text)
    $full = Assert-SafeTarget -Path $Path
    $dir = Split-Path -Parent $full
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $enc = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($full, $Text, $enc)
}

function Scrub-Value {
    param($Value)
    if ($Value -is [string]) {
        if ($Value -match '(?i)dsh-home') { return '' }
        return $Value
    }
    if ($Value -is [System.Array]) {
        $out = @($Value | ForEach-Object { Scrub-Value $_ })
        return $out
    }
    if ($null -eq $Value) { return $null }
    if ($Value -is [pscustomobject] -or $Value -is [System.Collections.Hashtable]) {
        foreach ($p in @($Value.PSObject.Properties)) {
            if ($p.Name -match '(?i)(key|token|secret|password|passwd|auth|credential|account|owner|basepersona|presetprompt|usernote|contact|whitelist|address|phone|email|nickname|speaker|friend|password)') {
                $Value.PSObject.Properties.Remove($p.Name)
                continue
            }
            $p.Value = Scrub-Value $p.Value
        }
    }
    return $Value
}

function Get-Sha256Short {
    param([string]$Path)
    try { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.Substring(0,16) } catch { return 'HASH_ERROR' }
}

# ---------------- preflight: always runs, including -VerifyOnly ----------------
Write-Output '=== SANDBOX SYNC PREFLIGHT ==='
Assert-SafeTarget -Path $SandboxSrc   | Out-Null
Assert-SafeTarget -Path $SandboxData  | Out-Null
Assert-SafeTarget -Path $SandboxFixtures | Out-Null
if (-not (Test-Path -LiteralPath $SourceRoot)) { throw "Source missing: $SourceRoot" }
if (-not (Test-Path -LiteralPath $SourceData)) { throw "Source data missing: $SourceData" }
$realData = [System.IO.Path]::GetFullPath($SourceData).TrimEnd('\') + '\'
$sData    = [System.IO.Path]::GetFullPath($SandboxData).TrimEnd('\') + '\'
if ($sData.StartsWith($realData, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'BLOCKED: sandbox data resolves inside production data' }
Write-Output "SOURCE (read-only) : $SourceRoot"
Write-Output "SOURCE data (never copied): $SourceData"
Write-Output "TARGET (locked)    : $SandboxRoot"
Write-Output 'PATH CHECK: PASS'

if ($VerifyOnly) {
    Write-Output 'VERIFYONLY: no files written, no process started. DONE.'
    return
}

# ---------------- 1. copy source CODE only (no .bak, no temp files, no data dir) ----------------
if (-not (Test-Path -LiteralPath $SandboxSrc)) { New-Item -ItemType Directory -Path $SandboxSrc -Force | Out-Null }
$codeFiles = Get-ChildItem -LiteralPath $SourceRoot -File | Where-Object {
    $_.Extension -in @('.js','.html','.svg','.yml','.json','.md') -and
    $_.Name -notlike '*.bak*' -and -not $_.Name.StartsWith('_')
}
$manifest = @()
foreach ($f in $codeFiles) {
    Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $SandboxSrc $f.Name) -Force
    $manifest += "CODE  $($f.Name)  sha256:$(Get-Sha256Short -Path $f.FullName)"
}
foreach ($asset in @('assets','vendor','tools','locale')) {
    $srcAsset = Join-Path $SourceRoot $asset
    if (Test-Path -LiteralPath $srcAsset) {
        Copy-Item -LiteralPath $srcAsset -Destination (Join-Path $SandboxSrc $asset) -Recurse -Force
        $manifest += "ASSET $asset (copied, no chat data)"
    }
}
Write-Output "COPIED: $($codeFiles.Count) code files + assets into $SandboxSrc"

# ---------------- 1b. neutralize hardcoded production paths in copied code ----------------
# Production index.js contains a WRITE_TOOL_WHITELIST pointing at dsh-home settings.json.
# Left untouched, a sandbox run could write into production. Redirect it to sandbox data.
$redirected = 0
foreach ($f in (Get-ChildItem -LiteralPath $SandboxSrc -File -Filter '*.js')) {
    $text = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
    if ($text -match '(?i)dsh-home') {
        $text = $text -replace '(?i)dsh-home', 'dsh-test-lab'
        $text = $text -replace 'dsh-test-lab\\\\im-bridge\\\\settings\.json', 'dsh-test-lab\\data\\settings.json'
        Write-Utf8NoBom -Path $f.FullName -Text $text
        $redirected++
    }
}
if ($redirected -gt 0) { $manifest += "REDIRECT $redirected source file(s): production paths -> sandbox paths (WRITE_TOOL_WHITELIST neutralized)" }
Write-Output "PATH REDIRECTION: $redirected source file(s) neutralized"

# ---------------- 2. plugin config: force dataDir into sandbox ----------------
$patchSource = Join-Path $SourceRoot 'cordis.patch.yml'
$patchText = Get-Content -LiteralPath $patchSource -Raw -Encoding UTF8
$line = "        dataDir: 'D:/iT/dsh-test-lab/data'"
if ($patchText -match '(?m)^\s*dataDir:') {
    $patchText = [regex]::Replace($patchText, '(?m)^(\s*)dataDir:.*$', $line)
} else {
    $patchText = [regex]::Replace($patchText, '(?m)^(\s*)(config:\s*)$', "`$2`n$line")
}
if ($patchText -notmatch '(?i)dsh-test-lab/data') { throw 'FAILED to inject sandbox dataDir into cordis.patch.yml' }
Write-Utf8NoBom -Path (Join-Path $SandboxSrc 'cordis.patch.yml') -Text $patchText
$manifest += 'PATCH cordis.patch.yml dataDir -> D:/iT/dsh-test-lab/data'

# ---------------- 3. settings: sanitized base config only ----------------
$rawSettings = Get-Content -LiteralPath (Join-Path $SourceData 'settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$cleanSettings = Scrub-Value $rawSettings
$cleanSettings | Add-Member -NotePropertyName 'basePersona' -NotePropertyValue '[SANDBOX_FAKE_PERSONA] fake persona for isolated testing only' -Force
$cleanSettings | Add-Member -NotePropertyName 'memoryDir' -NotePropertyValue '' -Force
$cleanSettings | Add-Member -NotePropertyName 'cacheDir' -NotePropertyValue '' -Force
$settingsText = $cleanSettings | ConvertTo-Json -Depth 60
Write-Utf8NoBom -Path (Join-Path $SandboxData 'settings.json') -Text $settingsText
$manifest += 'CONFIG settings.json SANITIZED (accounts/keys/owners/chat identity removed)'

# ---------------- 4. fake fixtures ONLY - never copy real memory ----------------
Write-Utf8NoBom -Path (Join-Path $SandboxData 'messages.json') -Text '[]'
Write-Utf8NoBom -Path (Join-Path $SandboxData 'features.json') -Text '{ "version": 1, "flags": {}, "note": "SANDBOX FAKE DATA" }'
Write-Utf8NoBom -Path (Join-Path (Join-Path $SandboxData 'memory-hub') 'fake-seed.json') -Text (@(
    '{',
    '  "version": 1,',
    '  "note": "SANDBOX FAKE DATA - no real chat content",',
    '  "memories": [',
    '    { "id": "fake:m:1", "level": "soul", "text": "[FAKE] 喜欢在深夜看星星", "quote": "[FAKE] 星星真好看", "sourceIds": ["fake:e:1"] },',
    '    { "id": "fake:m:2", "level": "day", "text": "[FAKE] 昨天聊了摄影", "quote": "[FAKE] 昨天拍了照片", "sourceIds": ["fake:e:2"] }',
    '  ]',
    '}'
) -join "`n")
Write-Utf8NoBom -Path (Join-Path (Join-Path $SandboxData 'persona-growth') 'fake-seed.json') -Text (@(
    '{',
    '  "version": 1,',
    '  "note": "SANDBOX FAKE DATA",',
    '  "history": [',
    '    { "id": "day:2000-01-01", "level": "day", "start": "2000-01-01", "changes": [ { "aspect": "expression", "text": "[FAKE] 偶尔用卡通语气", "quote": "[FAKE] 卡通语气真好玩", "sourceIds": ["fake:e:3"] } ], "reverted": false, "expiresAt": 0 }',
    '  ]',
    '}'
) -join "`n")
Write-Utf8NoBom -Path (Join-Path (Join-Path $SandboxData 'calendar-memory') 'fake-seed.json') -Text '{ "version": 1, "note": "SANDBOX FAKE DATA", "days": [] }'
Write-Utf8NoBom -Path (Join-Path (Join-Path $SandboxData 'learning-memory') 'fake-seed.json') -Text '{ "version": 1, "note": "SANDBOX FAKE DATA", "entries": [] }'
Write-Utf8NoBom -Path (Join-Path $SandboxFixtures 'fake-chat.jsonl') -Text (@(
    '{"id":"fake:e:1","at":946684800000,"speakerId":"100000001","speakerName":"[FAKE] tester","text":"[FAKE] 星星真好看"}',
    '{"id":"fake:e:2","at":946684860000,"speakerId":"100000001","speakerName":"[FAKE] tester","text":"[FAKE] 昨天拍了照片"}',
    '{"id":"fake:e:3","at":946684920000,"speakerId":"100000001","speakerName":"[FAKE] tester","text":"[FAKE] 卡通语气真好玩"}'
) -join "`n")
$manifest += 'FIXTURES generated: fake chat + fake memory seeds (NO real data copied)'

# ---------------- 5. post-write self-check: no real data path leaked ----------------
$leaks = @($SandboxSrc, $SandboxData, $SandboxFixtures) | ForEach-Object { Get-ChildItem -LiteralPath $_ -Recurse -File -ErrorAction SilentlyContinue } | Where-Object {
    $_.Extension -in @('.json','.jsonl','.yml','.js','.html','.md')
} | Select-String -SimpleMatch -Pattern 'dsh-home' -List
if ($leaks) {
    $leakPaths = ($leaks | ForEach-Object { $_.Path }) -join ', '
    throw "SELF-CHECK FAILED: sandbox files mention 'dsh-home': $leakPaths"
}
Write-Output 'SELF-CHECK PASS: no dsh-home reference in synced data/config'

$manifest += "SYNCED_AT: $((Get-Date).ToString('o'))"
Write-Utf8NoBom -Path (Join-Path $SandboxRoot 'sync-manifest.txt') -Text ($manifest -join "`n")
Write-Output "MANIFEST: $(Join-Path $SandboxRoot 'sync-manifest.txt')"
Write-Output 'DONE. No process started. Review sandbox before any trial run.'
