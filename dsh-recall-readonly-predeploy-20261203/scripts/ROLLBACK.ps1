# R9 生产回滚脚本
# 默认拒绝执行；未来正式执行必须显式传入 -ConfirmProductionDeployment。
# 本阶段禁止运行本脚本。

param(
  [switch]$ConfirmProductionDeployment,
  [string]$BackupDir = ''
)

$ErrorActionPreference = 'Stop'

function Stop-WithMessage([string]$message) {
  Write-Host "[FAIL] $message"
  exit 1
}

function Get-Sha256([string]$path) {
  return (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash
}

function Assert-FileHash([string]$path, [string]$expected, [string]$label) {
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "$label 文件不存在：$path"
  }
  $actual = Get-Sha256 $path
  if ($actual -ne $expected) {
    throw "$label 哈希不一致：$path`n  actual=$actual`n  expect=$expected"
  }
  Write-Host "[OK] $label $actual"
}

function Assert-NoDshRunning {
  $dsh = @(Get-CimInstance Win32_Process -ErrorAction Stop |
    Where-Object {
      $_.Name -eq 'DeepSeek Harness.exe' -and
      $_.CommandLine -and
      $_.CommandLine -like '*D:\iT\dsh-home\profiles\desktop*'
    })
  if ($dsh.Count -gt 0) {
    throw "检测到 DSH 仍在运行（PID: $($dsh.ProcessId -join ',')）。请先按获授权流程停止 DSH，再执行回滚。"
  }
  $ports = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in 55003, 54998, 19483 })
  if ($ports.Count -gt 0) {
    throw "DSH 端口仍在监听：$($ports.LocalPort -join ',')。拒绝在服务运行时替换文件。"
  }
  Write-Host '[OK] DSH 未运行，相关端口未监听'
}

$root = 'D:\iT\dsh-recall-readonly-predeploy-20261203'
$prodRoot = 'D:\iT\dsh-im-bridge'
$prodIndex = Join-Path $prodRoot 'index.js'
$prodConsole = Join-Path $prodRoot 'console.html'
$prodSettings = 'D:\iT\dsh-home\im-bridge\settings.json'

$expectedProdIndex = '865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A'
$expectedProdConsole = 'EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126'
$expectedProdSettings = '1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B'
$candidateIndex = 'AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862'
$candidateConsole = '25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88'

Write-Host 'R9 生产回滚预检开始（只读检查 + 受控恢复）'

if (-not $ConfirmProductionDeployment) {
  Stop-WithMessage '默认拒绝执行。必须显式传入 -ConfirmProductionDeployment；当前阶段不得运行本脚本。'
}

Assert-NoDshRunning

if ([string]::IsNullOrWhiteSpace($BackupDir)) {
  $latest = Get-ChildItem -LiteralPath $root -Directory -ErrorAction Stop |
    Where-Object { $_.Name -like 'deployment-backup-*' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latest) {
    Stop-WithMessage '未找到 deployment-backup-* 部署前备份；拒绝回滚。'
  }
  $BackupDir = $latest.FullName
}
if (-not (Test-Path -LiteralPath $BackupDir -PathType Container)) {
  Stop-WithMessage "备份目录不存在：$BackupDir"
}
Write-Host "[INFO] 使用备份目录：$BackupDir"

$backupIndex = Join-Path $BackupDir 'index.js'
$backupConsole = Join-Path $BackupDir 'console.html'

Assert-FileHash $backupIndex $expectedProdIndex '备份 index.js'
Assert-FileHash $backupConsole $expectedProdConsole '备份 console.html'
Assert-FileHash $prodSettings $expectedProdSettings '当前 settings.json（应未改）'

$currentIndex = Get-Sha256 $prodIndex
$currentConsole = Get-Sha256 $prodConsole
if ($currentIndex -ne $candidateIndex -or $currentConsole -ne $candidateConsole) {
  if ($currentIndex -eq $expectedProdIndex -and $currentConsole -eq $expectedProdConsole) {
    Write-Host '[INFO] 当前生产文件已经是原始基线，无需回滚。'
    exit 0
  }
  Stop-WithMessage "当前生产文件既不是候选版本，也不是完整原始基线，拒绝盲目回滚。`n  index=$currentIndex`n  console=$currentConsole"
}
Write-Host '[OK] 当前生产文件为候选版本，可回滚'

Copy-Item -LiteralPath $backupIndex -Destination $prodIndex -Force
Assert-FileHash $prodIndex $expectedProdIndex '回滚后 index.js'

Copy-Item -LiteralPath $backupConsole -Destination $prodConsole -Force
Assert-FileHash $prodConsole $expectedProdConsole '回滚后 console.html'

Assert-FileHash $prodSettings $expectedProdSettings '回滚后 settings.json（未改）'

Write-Host ''
Write-Host '[SUCCESS] 两个生产文件已恢复为部署前基线并通过哈希校验。'
Write-Host '[INFO] 本脚本未启动、停止或重启任何服务；请按受控流程重启 DSH 后做验收。'
exit 0
