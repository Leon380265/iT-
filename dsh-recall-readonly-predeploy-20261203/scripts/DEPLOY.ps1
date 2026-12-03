# R9 生产部署前准备脚本
# 默认拒绝执行；未来正式执行必须显式传入 -ConfirmProductionDeployment。
# 本阶段禁止运行本脚本。

param(
  [switch]$ConfirmProductionDeployment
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
    throw "检测到 DSH 仍在运行（PID: $($dsh.ProcessId -join ',')）。请先按获授权流程停止 DSH，再执行部署。"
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
$candidateRoot = 'D:\iT\dsh-recall-readonly-round9-patch-20261203'
$prodIndex = Join-Path $prodRoot 'index.js'
$prodConsole = Join-Path $prodRoot 'console.html'
$prodSettings = 'D:\iT\dsh-home\im-bridge\settings.json'
$prodLocalPersona = Join-Path $prodRoot 'local-persona-state.js'
$candIndex = Join-Path $candidateRoot 'index.js'
$candConsole = Join-Path $candidateRoot 'console.html'

$expectedProdIndex = '865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A'
$expectedProdConsole = 'EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126'
$expectedProdSettings = '1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B'
$expectedCandIndex = 'AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862'
$expectedCandConsole = '25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88'
$expectedLocalPersonaEvidence = 'D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43'

Write-Host 'R9 生产部署预检开始（只读检查 + 受控替换）'

if (-not $ConfirmProductionDeployment) {
  Stop-WithMessage '默认拒绝执行。必须显式传入 -ConfirmProductionDeployment；当前阶段不得运行本脚本。'
}

Assert-NoDshRunning

Assert-FileHash $prodIndex $expectedProdIndex '生产 index.js 基线'
Assert-FileHash $prodConsole $expectedProdConsole '生产 console.html 基线'
Assert-FileHash $prodSettings $expectedProdSettings '生产 settings.json 基线'
Assert-FileHash $candIndex $expectedCandIndex '候选 index.js'
Assert-FileHash $candConsole $expectedCandConsole '候选 console.html'

if (-not (Test-Path -LiteralPath $prodLocalPersona -PathType Leaf)) {
  throw "BLK-01：生产 local-persona-state.js 不存在，候选 index.js 的 persona 语义无法保证。"
}
$localActual = Get-Sha256 $prodLocalPersona
if ($localActual -ne $expectedLocalPersonaEvidence) {
  throw "BLK-01：生产 local-persona-state.js 与候选证据版本不一致，拒绝部署。`n  actual=$localActual`n  expect=$expectedLocalPersonaEvidence`n本阶段不得自行把该文件加入部署；需龙娘书面决定。"
}
Write-Host '[OK] local-persona-state.js 与候选证据版本一致'

$timestamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
$backupDir = Join-Path $root "deployment-backup-$timestamp"
$stageDir = Join-Path $root "deploy-stage-$timestamp"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

$backupRows = New-Object System.Collections.Generic.List[string]
$backupRows.Add('file_name,source_path,backup_path,source_bytes,source_sha256,backup_sha256,readonly')

function Backup-And-Verify([string]$source, [string]$name, [string]$expectedHash) {
  $dest = Join-Path $backupDir $name
  Copy-Item -LiteralPath $source -Destination $dest -Force
  (Get-Item -LiteralPath $dest).IsReadOnly = $true
  $sourceHash = Get-Sha256 $source
  $backupHash = Get-Sha256 $dest
  if ($sourceHash -ne $expectedHash -or $backupHash -ne $expectedHash) {
    throw "备份校验失败：$name`n  source=$sourceHash`n  backup=$backupHash`n  expect=$expectedHash"
  }
  $size = (Get-Item -LiteralPath $source).Length
  $backupRows.Add("$name,$source,$dest,$size,$sourceHash,$backupHash,True")
  Write-Host "[OK] 已备份 $name -> $dest"
}

function Restore-FromBackup {
  Write-Host '[WARN] 开始用部署前备份恢复生产文件'
  foreach ($item in @(
    @{ Name = 'index.js'; Target = $prodIndex; Expected = $expectedProdIndex },
    @{ Name = 'console.html'; Target = $prodConsole; Expected = $expectedProdConsole }
  )) {
    $backup = Join-Path $backupDir $item.Name
    if (Test-Path -LiteralPath $backup -PathType Leaf) {
      Copy-Item -LiteralPath $backup -Destination $item.Target -Force
      $restored = Get-Sha256 $item.Target
      if ($restored -ne $item.Expected) {
        throw "自动恢复后哈希仍不一致：$($item.Target) actual=$restored expect=$($item.Expected)"
      }
      Write-Host "[OK] 已恢复 $($item.Name)"
    } else {
      Write-Host "[ERROR] 缺少备份文件：$backup"
    }
  }
}

try {
  Backup-And-Verify $prodIndex 'index.js' $expectedProdIndex
  Backup-And-Verify $prodConsole 'console.html' $expectedProdConsole
  $backupManifest = Join-Path $backupDir 'BACKUP_MANIFEST.csv'
  Set-Content -LiteralPath $backupManifest -Value ($backupRows -join "`r`n") -Encoding UTF8

  Copy-Item -LiteralPath $candIndex -Destination (Join-Path $stageDir 'index.js') -Force
  Copy-Item -LiteralPath $candConsole -Destination (Join-Path $stageDir 'console.html') -Force
  Assert-FileHash (Join-Path $stageDir 'index.js') $expectedCandIndex '暂存 index.js'
  Assert-FileHash (Join-Path $stageDir 'console.html') $expectedCandConsole '暂存 console.html'

  Copy-Item -LiteralPath (Join-Path $stageDir 'index.js') -Destination $prodIndex -Force
  Assert-FileHash $prodIndex $expectedCandIndex '部署后 index.js'

  Copy-Item -LiteralPath (Join-Path $stageDir 'console.html') -Destination $prodConsole -Force
  Assert-FileHash $prodConsole $expectedCandConsole '部署后 console.html'

  Assert-FileHash $prodSettings $expectedProdSettings '部署后 settings.json（未改）'

  Write-Host ''
  Write-Host '[SUCCESS] 两个生产文件已替换并通过哈希校验。'
  Write-Host "[INFO] 部署前备份：$backupDir"
  Write-Host '[INFO] 本脚本未启动、停止或重启任何服务；请按受控流程重启 DSH 后做认证与 console 验收。'
  exit 0
} catch {
  Write-Host "[ERROR] 部署失败：$($_.Exception.Message)"
  try {
    Restore-FromBackup
  } catch {
    Write-Host "[ERROR] 自动恢复也失败：$($_.Exception.Message)"
    Write-Host "[ERROR] 保留现场：$backupDir"
    exit 2
  }
  exit 1
}
