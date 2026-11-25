<#
  Harness 迁移安装（在新电脑上运行，Windows PowerShell 5.1+）
  powershell -ExecutionPolicy Bypass -File install.ps1
  powershell -ExecutionPolicy Bypass -File install.ps1 -RepoDir D:\harness-local -SkipData

  做的事：装基础软件（Node、FFmpeg、Python，按原电脑版本）→ 解出仓库和项目数据 →
  恢复 Skill、Codex/Claude 配置与记忆 → 装 LibTV CLI（同版本）→ 重建 Python 工具环境 → 自检。
  已有的文件不会被直接覆盖：同名配置先备份成 *.bak-时间 再写入；仓库目录非空时停下。
#>
param(
  [string]$BundleDir = $PSScriptRoot,
  [string]$RepoDir = (Join-Path $env:USERPROFILE 'harness-local'),
  [switch]$SkipPrereqs,   # 不用 winget 装 Node/FFmpeg/Python
  [switch]$SkipData,      # 不解项目数据
  [switch]$SkipPython,    # 不重建 tools 下的 Python 环境
  [switch]$SkipLibtv,     # 不装 LibTV CLI、不改 PATH（自己装或测试时用）
  [switch]$Force          # 仓库目录已存在且非空时仍继续（只补缺失文件，不删除）
)
$ErrorActionPreference = 'Stop'
$HomeDir = $env:USERPROFILE
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
function Say($m) { Write-Host "[install] $m" }
function Warn($m) { Write-Host "[install] 注意：$m" -ForegroundColor Yellow }
. (Join-Path $BundleDir 'zip-tools.ps1')
$manifest = Get-Content (Join-Path $BundleDir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$todo = New-Object System.Collections.Generic.List[string]

# ---------- 0. 校验包完整 ----------
Say '校验包文件…'
foreach ($a in $manifest.archives) {
  $p = Join-Path $BundleDir $a.file
  if (-not (Test-Path $p)) { if ($a.file -in 'repo-data.zip', 'inbox-dnd.zip') { Warn "缺少 $($a.file)，跳过项目数据"; continue } else { throw "缺少 $($a.file)" } }
  if ((Get-FileHash $p -Algorithm SHA256).Hash.ToLower() -ne $a.sha256) { throw "$($a.file) 校验不通过，拷贝可能不完整" }
}

# ---------- 1. 基础软件 ----------
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function WingetInstall($id, $version) {
  $args2 = @('install', '--id', $id, '-e', '--accept-package-agreements', '--accept-source-agreements', '--silent')
  if ($version) { $args2 += @('--version', $version) }
  & winget @args2
  if ($LASTEXITCODE -ne 0 -and $version) { Warn "$id $version 装不上，改装最新版"; & winget install --id $id -e --accept-package-agreements --accept-source-agreements --silent }
}
function VerNum($s) { if ($s -match '(\d+\.\d+(\.\d+)?)') { $Matches[1] } }
if (-not $SkipPrereqs) {
  if (-not (Have winget)) { throw '没有 winget：先从微软商店装“应用安装程序”，或加 -SkipPrereqs 自己装 Node/FFmpeg/Python' }
  if (-not (Have node)) { Say '安装 Node.js…'; WingetInstall $manifest.winget.node (VerNum $manifest.versions.node) }
  if (-not (Have ffmpeg)) { Say '安装 FFmpeg…'; WingetInstall $manifest.winget.ffmpeg (VerNum $manifest.versions.ffmpeg) }
  if (-not (Have python)) { Say '安装 Python…'; WingetInstall $manifest.winget.python (VerNum $manifest.versions.python) }
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

# ---------- 2. 仓库与项目数据 ----------
if ((Test-Path $RepoDir) -and (Get-ChildItem $RepoDir -Force | Select-Object -First 1) -and -not $Force) {
  throw "$RepoDir 已存在且不是空的。换一个 -RepoDir，或确认后加 -Force（只补文件，不删除）"
}
New-Item -ItemType Directory -Force $RepoDir | Out-Null
Say "解出仓库到 $RepoDir …"
$r = Expand-ZipKeep (Join-Path $BundleDir 'repo-core.zip') $RepoDir; Say "  写入 $($r.written) 个文件，已存在跳过 $($r.skipped) 个"
if (-not $SkipData -and (Test-Path (Join-Path $BundleDir 'repo-data.zip'))) {
  Say '解出项目数据（体积大，需要几分钟）…'
  $r = Expand-ZipKeep (Join-Path $BundleDir 'repo-data.zip') $RepoDir; Say "  写入 $($r.written) 个文件，已存在跳过 $($r.skipped) 个"
}
if (-not $SkipData -and (Test-Path (Join-Path $BundleDir 'inbox-dnd.zip'))) {
  $inbox = Join-Path $RepoDir '_收件箱备份'
  New-Item -ItemType Directory -Force $inbox | Out-Null
  Expand-ZipKeep (Join-Path $BundleDir 'inbox-dnd.zip') $inbox | Out-Null
  Say "旧电脑拖拽收件箱里的文件放在 $inbox"
}

# ---------- 3. 用户目录配置 ----------
$tmp = Join-Path $env:TEMP "harness-install-$stamp"
New-Item -ItemType Directory -Force $tmp | Out-Null
Expand-ZipKeep (Join-Path $BundleDir 'home-config.zip') $tmp | Out-Null
$src = Join-Path $tmp 'home'
function Backup($p) { if (Test-Path $p) { Copy-Item $p "$p.bak-$stamp" -Recurse -Force; Say "已备份 $p → $p.bak-$stamp" } }
function Merge($from, $to) { if (Test-Path $from) { New-Item -ItemType Directory -Force $to | Out-Null; & robocopy.exe $from $to /E /XC /XN /XO /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null } }
# 已有的同名文件保留（/XC /XN /XO 只补缺失的）；Skill 目录整体补齐
Say '恢复 Codex 全局规则、Skill、记忆…'
New-Item -ItemType Directory -Force "$HomeDir\.codex" | Out-Null
if (Test-Path "$src\codex\AGENTS.md") { Backup "$HomeDir\.codex\AGENTS.md"; Copy-Item "$src\codex\AGENTS.md" "$HomeDir\.codex\AGENTS.md" -Force }
Merge "$src\codex\skills" "$HomeDir\.codex\skills"
Merge "$src\codex\rules" "$HomeDir\.codex\rules"
Merge "$src\codex\memories" "$HomeDir\.codex\memories"
$cfg = "$HomeDir\.codex\config.toml"
if (Test-Path "$src\codex\config.toml") {
  if (Test-Path $cfg) { Copy-Item "$src\codex\config.toml" "$cfg.from-migration" -Force; $todo.Add("对照 $cfg.from-migration 把需要的 MCP 段落合并进 $cfg") }
  else { Copy-Item "$src\codex\config.toml" $cfg }
  $text = Get-Content $cfg -Raw -Encoding UTF8
  $trustKey = "[projects.'$RepoDir']"
  if (-not $text.Contains($trustKey)) { Add-Content $cfg "`n$trustKey`ntrust_level = `"trusted`"" -Encoding UTF8 }
  if ($text -match '<请填写>') { $todo.Add("$cfg 里有 <请填写> 的密钥（dataPro、askecho 等 MCP），要用时填上并把 enabled 改成 true") }
}
Say '恢复 ~/.agents Skill 与 Agent 自动化中台程序…'
Merge "$src\agents" "$HomeDir\.agents"
Merge "$src\agent-autoloop\app" "$HomeDir\.agent-autoloop\app"
Say '恢复 Claude 设置、记忆和 Skill 链接…'
New-Item -ItemType Directory -Force "$HomeDir\.claude\skills" | Out-Null
if ((Test-Path "$src\claude\settings.json") -and -not (Test-Path "$HomeDir\.claude\settings.json")) { Copy-Item "$src\claude\settings.json" "$HomeDir\.claude\settings.json" }
Merge "$src\claude\skills" "$HomeDir\.claude\skills"
$memKey = ($RepoDir -replace '[:\\/]', '-')
Merge "$src\claude\memory" "$HomeDir\.claude\projects\$memKey\memory"
$links = Get-Content "$src\claude\skill-links.json" -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($l in @($links)) {
  $dst = Join-Path "$HomeDir\.claude\skills" $l.name
  if (Test-Path $dst) { continue }
  $target = switch ($l.kind) { 'codex' { Join-Path "$HomeDir\.codex\skills" $l.target } 'repo' { Join-Path $RepoDir $l.target } 'autoloop' { Join-Path "$HomeDir\.agent-autoloop" $l.target } default { $l.target } }
  if (Test-Path $target) { New-Item -ItemType Junction -Path $dst -Target $target | Out-Null } else { Warn "Skill 链接 $($l.name) 的目标不存在：$target" }
}

# ---------- 4. LibTV CLI ----------
$libtvHome = "$HomeDir\.libtv"; $libtvExe = "$libtvHome\libtv.exe"
$wantLibtv = VerNum $manifest.versions.libtv
if (-not $SkipLibtv -and -not (Test-Path $libtvExe)) {
  Say "安装 LibTV CLI $wantLibtv（官方安装脚本）…"
  $installer = "$HomeDir\.codex\skills\libtv-cli\scripts\install-libtv-cli.ps1"
  try { if ($wantLibtv) { $env:LIBTV_CLI_VERSION = $wantLibtv }; & powershell -ExecutionPolicy Bypass -File $installer }
  catch { Warn "官方安装脚本失败：$($_.Exception.Message)" }
  if (-not (Test-Path $libtvExe) -and (Test-Path "$src\libtv\libtv.exe") -and $env:PROCESSOR_ARCHITECTURE -eq $manifest.sourceArch) {
    New-Item -ItemType Directory -Force $libtvHome | Out-Null; Copy-Item "$src\libtv\libtv.exe" $libtvExe; Say '已用包里的 libtv.exe（与旧电脑同架构）'
  }
}
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $SkipLibtv -and $userPath -notlike "*$libtvHome*") { [Environment]::SetEnvironmentVariable('Path', "$userPath;$libtvHome", 'User'); $env:Path += ";$libtvHome" }
Remove-Item $tmp -Recurse -Force

# ---------- 5. Python 工具环境 ----------
if (-not $SkipPython -and (Get-Command python -ErrorAction SilentlyContinue)) {
  foreach ($t in 'asr-whisper', 'depth-onnx') {
    $dir = Join-Path $RepoDir "tools\$t"; $lock = Join-Path $dir 'requirements.lock.txt'
    if (-not (Test-Path $lock) -or (Test-Path "$dir\.venv")) { continue }
    Say "重建 tools\$t 的 Python 环境…"
    & python -m venv "$dir\.venv"
    & "$dir\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r $lock
    if ($LASTEXITCODE) { Warn "tools\$t 依赖没装全（看上面的 pip 报错）；这个工具只在本地转写/去字/本地深度时用" }
  }
}

# ---------- 6. 自检 ----------
Say '自检…'
$checks = [ordered]@{}
function Check($name, [scriptblock]$b) { try { $checks[$name] = (& $b | Select-Object -First 1).ToString().Trim() } catch { $checks[$name] = "失败：$($_.Exception.Message)" } }
Check 'node' { node --version }; Check 'ffmpeg' { ffmpeg -hide_banner -version }; Check 'python' { python --version }
Check 'libtv' { & $libtvExe --version }
Push-Location $RepoDir
Check 'film 命令' { if ((node src/cli.js film help | Out-String) -match 'film submit') { 'ok' } else { '异常' } }
Check '素材库' { "$(((node src/cli.js library list | ConvertFrom-Json).entries).Count) 个条目" }
& node --test tests/services/film-service.test.js tests/services/film-compare-service.test.js tests/rule-governance.test.js tests/domain/prompt-lint.test.js 2>&1 | Out-Null
$checks['关键测试'] = if ($LASTEXITCODE -eq 0) { '通过' } else { '有失败：在仓库里运行 npm test 查看' }
Pop-Location
foreach ($k in $checks.Keys) {
  $want = switch ($k) { 'node' { $manifest.versions.node } 'ffmpeg' { $manifest.versions.ffmpeg } 'python' { $manifest.versions.python } 'libtv' { $manifest.versions.libtv } default { $null } }
  $flag = if ($want -and (VerNum $checks[$k]) -ne (VerNum $want)) { "  ← 旧电脑是 $want" } else { '' }
  Write-Host ("  {0,-8} {1}{2}" -f $k, $checks[$k], $flag)
}

# ---------- 7. 需要人做的事 ----------
$todo.Insert(0, '登录 LibTV：libtv login（团队、画布与旧电脑同一个账号，素材和节点都在云端）')
$todo.Insert(1, '登录 Codex（codex login）和 Claude 桌面版；Claude 的连接器（Docs、浏览器等）在桌面版设置里重新打开')
$todo.Add("仓库里 .env.example 列的密钥（RUNNINGHUB_API_KEY、TYPESAFE_API_KEY 等）需要时写进 $RepoDir\.env.local")
if ($env:USERPROFILE -ne $manifest.sourceHome) { $todo.Add("新电脑的用户目录是 $env:USERPROFILE，旧电脑是 $($manifest.sourceHome)：项目卡和记忆里写死的旧路径只作参考，命令一律在仓库根目录用相对路径运行") }
Write-Host ''
Say '还需要你手动做：'
$i = 1; foreach ($t in $todo) { Write-Host "  $i. $t"; $i++ }
