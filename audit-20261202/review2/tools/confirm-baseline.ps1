#requires -Version 5.1
<#
  confirm-baseline.ps1 —— 合法装配后，人工确认新基线指纹
  规则（fail-closed）：
    - 必须显式给出 -ExpectedSha（当前索引真实哈希）且与磁盘一致，否则拒绝；
    - 必须给出 -ConfirmedBy（谁确认的）；
    - 只写审计目录的 baseline-approved.json，不改生产索引、不改探针脚本。
  用法：powershell -File confirm-baseline.ps1 -ExpectedSha <64位sha> -ConfirmedBy LongNiang [-IndexPath ...] [-BaselineFile ...]
#>
param(
  [Parameter(Mandatory = $true)][string]$ExpectedSha,
  [Parameter(Mandatory = $true)][string]$ConfirmedBy,
  [string]$IndexPath = 'D:\iT\dsh-home\im-bridge\importance-index.json',
  [string]$BaselineFile = 'D:\iT\audit-archive-20261202\observation\baseline-approved.json',
  [string]$JournalDir = 'D:\iT\dsh-home\im-bridge\install-journal',
  [string]$TrustStore = 'D:\iT\audit-archive-20261202\keys\trusted-approvers.json'
)
if (-not (Test-Path -LiteralPath $IndexPath)) { Write-Error '索引不存在'; exit 2 }
# 不依赖 Get-FileHash（受限环境下该命令可能不可用），改用 .NET 直接计算
function FSha($p) {
  $fs = [IO.File]::OpenRead($p)
  try {
    $h = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($h.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() }
    finally { $h.Dispose() }
  } finally { $fs.Dispose() }
}
$actual = (FSha $IndexPath)
if ($actual -ne $ExpectedSha.ToLower()) { Write-Error "指纹不符：期望 $ExpectedSha / 实际 $actual"; exit 3 }
$cnt = $null
try { $cnt = (Get-Content -LiteralPath $IndexPath -Raw -Encoding utf8 | ConvertFrom-Json).entries.PSObject.Properties.Name.Count } catch { Write-Error '索引无法解析'; exit 3 }
# 必须存在可验证的合法装配记录，才允许确认基线
$checker = 'D:\iT\audit-archive-20261202\tools\probe-approval-check.mjs'
$raw = & node $checker --journal-dir $JournalDir --trust-store $TrustStore --dst $IndexPath --current-sha $actual 2>$null | Out-String
$doc = $null
try { $doc = $raw.Trim() | ConvertFrom-Json } catch { Write-Error '审批校验器输出不可解析'; exit 4 }
if (-not $doc -or $doc.state -ne 'authorized') { Write-Error ("没有可验证的合法装配记录，拒绝确认基线（state=" + ($doc.state) + "）"); exit 5 }
$rec = [ordered]@{
  sha256 = $actual
  entries = $cnt
  bytes = (Get-Item -LiteralPath $IndexPath).Length
  confirmedBy = $ConfirmedBy
  confirmedAt = (Get-Date).ToString('o')
  basedOnApprovalId = $doc.details.approvalId
  basedOnApprovedBy = $doc.details.approvedBy
  journalId = $doc.details.journalId
}
$dir = Split-Path -Parent $BaselineFile
New-Item -ItemType Directory -Path $dir -Force | Out-Null
[IO.File]::WriteAllText($BaselineFile, ($rec | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
$rec | ConvertTo-Json -Depth 4
exit 0
