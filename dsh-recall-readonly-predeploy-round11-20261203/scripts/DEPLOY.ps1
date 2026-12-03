# 第十一阶段三文件部署脚本（默认拒绝执行）
# 只有未来获得龙娘书面生产部署授权、且显式传入 -ConfirmProductionDeployment 后才可运行。
# 本阶段禁止执行本脚本；本脚本不启动、停止或重启 DSH。

param(
  [switch]$ConfirmProductionDeployment
)

$ErrorActionPreference = 'Stop'

function Get-Sha256([string]$path) {
  return (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToUpper()
}

function Assert-FileHash([string]$path, [string]$expected, [string]$label) {
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "$label 文件不存在：$path"
  }
  $actual = Get-Sha256 $path
  if ($actual -ne $expected.ToUpper()) {
    throw "$label 哈希不一致：$path`n  actual=$actual`n  expect=$expected"
  }
  return $actual
}

function Assert-WritableTarget([string]$path) {
  $item = Get-Item -LiteralPath $path -Force
  if ($item.IsReadOnly) {
    throw "目标文件为只读，拒绝部署：$path"
  }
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

$root = 'D:\iT\dsh-recall-readonly-predeploy-round11-20261203'
$prodRoot = 'D:\iT\dsh-im-bridge'
$candidateRoot = Join-Path $root 'candidate'
$prodSettings = 'D:\iT\dsh-home\im-bridge\settings.json'

$prodIndex = Join-Path $prodRoot 'index.js'
$prodConsole = Join-Path $prodRoot 'console.html'
$prodLocalPersona = Join-Path $prodRoot 'local-persona-state.js'
$candIndex = Join-Path $candidateRoot 'index.js'
$candConsole = Join-Path $candidateRoot 'console.html'
$candLocalPersona = Join-Path $candidateRoot 'local-persona-state.js'

$expectedProdIndex = '865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A'
$expectedProdConsole = 'EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126'
$expectedProdLocalPersona = 'DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67'
$expectedProdSettings = '1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B'

$expectedCandIndex = 'AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862'
$expectedCandConsole = '25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88'
$expectedCandLocalPersona = 'D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43'

Write-Host '第十一阶段三文件部署预检开始'

if (-not $ConfirmProductionDeployment) {
  Write-Host '[FAIL] 默认拒绝执行。必须显式传入 -ConfirmProductionDeployment；当前阶段不得运行本脚本。'
  exit 1
}

Write-Host '[INFO] 已显式确认生产部署；开始只读预检与受控替换'
Assert-NoDshRunning

Assert-FileHash $prodIndex $expectedProdIndex '生产 index.js 基线' | Out-Null
Assert-FileHash $prodConsole $expectedProdConsole '生产 console.html 基线' | Out-Null
Assert-FileHash $prodLocalPersona $expectedProdLocalPersona '生产 local-persona-state.js 基线' | Out-Null
Assert-FileHash $prodSettings $expectedProdSettings '生产 settings.json 基线（不得修改）' | Out-Null
Assert-FileHash $candIndex $expectedCandIndex '候选 index.js' | Out-Null
Assert-FileHash $candConsole $expectedCandConsole '候选 console.html' | Out-Null
Assert-FileHash $candLocalPersona $expectedCandLocalPersona '候选 local-persona-state.js' | Out-Null

Assert-WritableTarget $prodIndex
Assert-WritableTarget $prodConsole
Assert-WritableTarget $prodLocalPersona
Write-Host '[OK] 三个目标文件均非只读'

$timestamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
$backupDir = Join-Path $root "deployment-backup-$timestamp"
$stageDir = Join-Path $root "deploy-stage-$timestamp"
$logPath = Join-Path $root "deployment-log-$timestamp.txt"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

function Write-Log([string]$message) {
  $line = "$(Get-Date -Format o) $message"
  Write-Host $message
  Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
}

$backupRows = New-Object System.Collections.Generic.List[string]
$backupRows.Add('file_name,source_path,backup_path,source_bytes,source_sha256,backup_sha256,readonly')

function Backup-And-Verify([string]$source, [string]$name, [string]$expectedHash) {
  $dest = Join-Path $backupDir $name
  Copy-Item -LiteralPath $source -Destination $dest -Force
  Set-ItemProperty -LiteralPath $dest -Name IsReadOnly -Value $true
  $sourceHash = Get-Sha256 $source
  $backupHash = Get-Sha256 $dest
  if ($sourceHash -ne $expectedHash.ToUpper() -or $backupHash -ne $expectedHash.ToUpper()) {
    throw "备份校验失败：$name`n  source=$sourceHash`n  backup=$backupHash`n  expect=$expectedHash"
  }
  $size = (Get-Item -LiteralPath $source).Length
  $backupRows.Add("$name,$source,$dest,$size,$sourceHash,$backupHash,True")
  Write-Log "[OK] 已备份 $name -> $dest"
}

function Restore-FromBackup {
  Write-Log '[WARN] 开始用部署前备份恢复三个生产文件'
  $restoreItems = @(
    @{ Name = 'local-persona-state.js'; Target = $prodLocalPersona; Expected = $expectedProdLocalPersona },
    @{ Name = 'index.js'; Target = $prodIndex; Expected = $expectedProdIndex },
    @{ Name = 'console.html'; Target = $prodConsole; Expected = $expectedProdConsole }
  )
  foreach ($item in $restoreItems) {
    $backup = Join-Path $backupDir $item.Name
    if (Test-Path -LiteralPath $backup -PathType Leaf) {
      Copy-Item -LiteralPath $backup -Destination $item.Target -Force
      $restored = Get-Sha256 $item.Target
      if ($restored -ne $item.Expected.ToUpper()) {
        throw "自动恢复后哈希仍不一致：$($item.Target) actual=$restored expect=$($item.Expected)"
      }
      Write-Log "[OK] 已恢复 $($item.Name)"
    } else {
      throw "缺少备份文件：$backup"
    }
  }
  Assert-FileHash $prodSettings $expectedProdSettings '恢复后 settings.json（应未改）' | Out-Null
}

try {
  Backup-And-Verify $prodLocalPersona 'local-persona-state.js' $expectedProdLocalPersona
  Backup-And-Verify $prodIndex 'index.js' $expectedProdIndex
  Backup-And-Verify $prodConsole 'console.html' $expectedProdConsole
  $backupManifest = Join-Path $backupDir 'BACKUP_MANIFEST.csv'
  Set-Content -LiteralPath $backupManifest -Value ($backupRows -join "`r`n") -Encoding UTF8

  Copy-Item -LiteralPath $candLocalPersona -Destination (Join-Path $stageDir 'local-persona-state.js') -Force
  Copy-Item -LiteralPath $candIndex -Destination (Join-Path $stageDir 'index.js') -Force
  Copy-Item -LiteralPath $candConsole -Destination (Join-Path $stageDir 'console.html') -Force
  Assert-FileHash (Join-Path $stageDir 'local-persona-state.js') $expectedCandLocalPersona '暂存 local-persona-state.js' | Out-Null
  Assert-FileHash (Join-Path $stageDir 'index.js') $expectedCandIndex '暂存 index.js' | Out-Null
  Assert-FileHash (Join-Path $stageDir 'console.html') $expectedCandConsole '暂存 console.html' | Out-Null
  Write-Log '[OK] 三份候选已进入暂存区并通过哈希校验'

  Copy-Item -LiteralPath (Join-Path $stageDir 'local-persona-state.js') -Destination $prodLocalPersona -Force
  Assert-FileHash $prodLocalPersona $expectedCandLocalPersona '部署后 local-persona-state.js' | Out-Null
  Write-Log '[OK] 已替换 local-persona-state.js'

  Copy-Item -LiteralPath (Join-Path $stageDir 'index.js') -Destination $prodIndex -Force
  Assert-FileHash $prodIndex $expectedCandIndex '部署后 index.js' | Out-Null
  Write-Log '[OK] 已替换 index.js'

  Copy-Item -LiteralPath (Join-Path $stageDir 'console.html') -Destination $prodConsole -Force
  Assert-FileHash $prodConsole $expectedCandConsole '部署后 console.html' | Out-Null
  Write-Log '[OK] 已替换 console.html'

  Assert-FileHash $prodSettings $expectedProdSettings '部署后 settings.json（未改）' | Out-Null
  Write-Log '[SUCCESS] 三个生产文件已替换并通过哈希校验'
  Write-Log "[INFO] 部署前备份：$backupDir"
  Write-Log '[INFO] 本脚本未启动、停止或重启任何服务；请按受控流程处理 DSH 生命周期并做认证与 console 验收。'
  exit 0
} catch {
  Write-Log "[ERROR] 部署失败：$($_.Exception.Message)"
  try {
    Restore-FromBackup
    Write-Log '[WARN] 已自动恢复三个生产文件；服务仍保持脚本运行前状态。'
  } catch {
    Write-Log "[ERROR] 自动恢复也失败：$($_.Exception.Message)"
    Write-Log "[ERROR] 保留现场：$backupDir"
    exit 2
  }
  exit 1
}
