<#
  Harness 迁移打包（Windows PowerShell 5.1+）
  把这台电脑上做视频需要的一切打成可搬走的包：仓库（代码、规则、知识库、素材库）、
  项目数据、Skill、Codex/Claude 配置与记忆、LibTV CLI，以及一份版本清单。
  不打包任何登录凭据和密钥（LibTV/Codex 登录、API Key），新电脑上重新登录。

  用法：
    powershell -ExecutionPolicy Bypass -File scripts\migration\pack.ps1
    powershell -ExecutionPolicy Bypass -File scripts\migration\pack.ps1 -OutRoot D:\harness-迁移包 -SkipData
#>
param(
  [string]$RepoDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [string]$OutRoot = 'D:\harness-迁移包',
  [switch]$SkipData,          # 不打项目数据（projects/outputs/交付打包/拖拽收件箱），只打环境
  [string]$InboxDir = (Join-Path $env:LOCALAPPDATA "Temp\vmware-$env:USERNAME\VMwareDnD")
)
$ErrorActionPreference = 'Stop'
$HomeDir = $env:USERPROFILE
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$out = Join-Path $OutRoot "harness-migration-$stamp"
$stage = Join-Path $env:TEMP "harness-pack-$stamp"
New-Item -ItemType Directory -Force $out, $stage | Out-Null
function Say($m) { Write-Host "[pack] $m" }

# ---------- 1. 版本清单 ----------
function Ver($cmd, $args2) { try { (& $cmd @args2 2>$null | Select-Object -First 1).ToString().Trim() } catch { $null } }
$manifest = [ordered]@{
  kind = 'harness_migration_bundle_v1'; createdAt = (Get-Date).ToString('o'); sourceHome = $HomeDir; sourceRepo = $RepoDir
  sourceArch = $env:PROCESSOR_ARCHITECTURE
  versions = [ordered]@{
    node = Ver node @('--version'); npm = Ver npm.cmd @('--version'); ffmpeg = Ver ffmpeg @('-hide_banner', '-version'); python = Ver python @('--version')
    libtv = Ver (Join-Path $HomeDir '.libtv\libtv.exe') @('--version'); git = Ver git @('--version')
  }
  winget = [ordered]@{ node = 'OpenJS.NodeJS.LTS'; ffmpeg = 'Gyan.FFmpeg'; python = 'Python.Python.3.12'; git = 'Git.Git' }
  archives = @(); excluded = @(
    '登录凭据：~/.libtv/credentials.json、~/.codex/auth.json（新电脑重新登录）',
    'config.toml 里的密钥值（已替换成 <请填写>）',
    '~/.agent-autoloop 的 master.key、hub.db、logs（运行状态与密钥，新电脑重新配置）',
    'tools/vendor（Mac 专用深度运行时）、tools/*/.venv（新电脑按 requirements.lock.txt 重建）',
    '交付打包-*.zip（与同名文件夹重复）'
  )
}

# ---------- 2. 仓库核心 ----------
. (Join-Path $PSScriptRoot 'zip-tools.ps1')
$counts = [ordered]@{}
Say '打包仓库核心（代码、规则、知识库、素材库、工具源码）…'
$coreExclude = '^(projects|outputs|交付打包-[^/]*)(/|$)|^tools/vendor/|^tools/[^/]+/\.venv/|(^|/)node_modules/|(^|/)__pycache__/|\.tmp$|^\.review-mutation\.lock$|^(\.harness-studio|\.playwright-mcp|tmp|\.tmp[^/]*)/'
$counts['repo-core.zip'] = Add-DirToZip -Root $RepoDir -ZipPath (Join-Path $out 'repo-core.zip') -Exclude $coreExclude

# ---------- 3. 项目数据（可选） ----------
if (-not $SkipData) {
  Say '打包项目数据（projects、outputs、交付打包文件夹；体积大，需要较长时间）…'
  $counts['repo-data.zip'] = Add-DirToZip -Root $RepoDir -ZipPath (Join-Path $out 'repo-data.zip') -Include '^(projects|outputs|交付打包-[^/]*)/'
  if (Test-Path -LiteralPath $InboxDir) {
    Say '打包拖拽收件箱（VMware 拖进来的原片、产品图等临时文件）…'
    $counts['inbox-dnd.zip'] = Add-DirToZip -Root $InboxDir -ZipPath (Join-Path $out 'inbox-dnd.zip')
  }
}
# ---------- 4. 用户目录配置（Skill、Codex、Claude、LibTV CLI） ----------
Say '整理 Skill 与配置…'
$h = Join-Path $stage 'home'
function Mirror($src, $dst, [string[]]$xd = @(), [string[]]$xf = @()) {
  if (-not (Test-Path $src)) { return }
  $a = @($src, $dst, '/E', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP')
  if ($xd) { $a += '/XD'; $a += $xd }
  if ($xf) { $a += '/XF'; $a += $xf }
  & robocopy.exe @a | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $src" }
}
# Codex：全局规则、技能、记忆；配置去掉密钥
Mirror (Join-Path $HomeDir '.codex\skills') (Join-Path $h 'codex\skills') @('node_modules', '__pycache__')
Mirror (Join-Path $HomeDir '.codex\rules') (Join-Path $h 'codex\rules')
Mirror (Join-Path $HomeDir '.codex\memories') (Join-Path $h 'codex\memories')
foreach ($f in 'AGENTS.md') { if (Test-Path "$HomeDir\.codex\$f") { Copy-Item "$HomeDir\.codex\$f" (Join-Path $h 'codex') } }
$cfg = Join-Path $HomeDir '.codex\config.toml'
if (Test-Path $cfg) {
  $clean = (Get-Content $cfg -Raw -Encoding UTF8) -replace '(?im)^(\s*[A-Za-z0-9_\-\.]*(key|token|secret|password|cookie)[A-Za-z0-9_\-\.]*\s*=\s*).+$', '$1"<请填写>"'
  New-Item -ItemType Directory -Force (Join-Path $h 'codex') | Out-Null
  [IO.File]::WriteAllText((Join-Path $h 'codex\config.toml'), $clean, (New-Object Text.UTF8Encoding $false))
}
# ~/.agents（arkcli 等 Skill）
Mirror (Join-Path $HomeDir '.agents') (Join-Path $h 'agents') @('node_modules')
# Agent 自动化中台：只带程序，不带密钥和运行数据
Mirror (Join-Path $HomeDir '.agent-autoloop\app') (Join-Path $h 'agent-autoloop\app') @('node_modules', '.git')
# Claude：设置、本仓库记忆、~/.claude/skills（实体目录直接带，链接记成清单）
New-Item -ItemType Directory -Force (Join-Path $h 'claude\skills') | Out-Null
if (Test-Path "$HomeDir\.claude\settings.json") { Copy-Item "$HomeDir\.claude\settings.json" (Join-Path $h 'claude') }
$memKey = ($RepoDir -replace '[:\\/]', '-')
Mirror (Join-Path $HomeDir ".claude\projects\$memKey\memory") (Join-Path $h 'claude\memory')
$links = @()
foreach ($s in Get-ChildItem (Join-Path $HomeDir '.claude\skills') -Force) {
  if ($s.LinkType) {
    $t = @($s.Target)[0]
    $kind = if ($t -like "$HomeDir\.codex\skills\*") { 'codex' } elseif ($t -like "$RepoDir\*") { 'repo' } elseif ($t -like "$HomeDir\.agent-autoloop\*") { 'autoloop' } else { 'other' }
    $rel = switch ($kind) { 'codex' { $t.Substring("$HomeDir\.codex\skills\".Length) } 'repo' { $t.Substring("$RepoDir\".Length) } 'autoloop' { $t.Substring("$HomeDir\.agent-autoloop\".Length) } default { $t } }
    $links += [ordered]@{ name = $s.Name; kind = $kind; target = $rel }
  } elseif ($s.PSIsContainer) { Mirror $s.FullName (Join-Path $h "claude\skills\$($s.Name)") }
  else { Copy-Item $s.FullName (Join-Path $h 'claude\skills') }
}
$links | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $h 'claude\skill-links.json') -Encoding UTF8
# LibTV CLI（同架构电脑可直接用；不同架构由安装脚本按版本重新下载）
New-Item -ItemType Directory -Force (Join-Path $h 'libtv') | Out-Null
if (Test-Path "$HomeDir\.libtv\libtv.exe") { Copy-Item "$HomeDir\.libtv\libtv.exe" (Join-Path $h 'libtv') }

# 密钥闸门：发现疑似密钥就停下，不出包
Say '检查有没有密钥混进来…'
$pat = '(sk-[A-Za-z0-9]{24,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
$hits = Get-ChildItem $stage -Recurse -File -Include *.json, *.toml, *.md, *.env, *.txt, *.yaml, *.yml |
  Where-Object { $_.Length -lt 5MB -and $_.Name -notin 'credentials.json', 'auth.json' } |
  Select-String -Pattern $pat -List | ForEach-Object { $_.Path.Substring($stage.Length + 1) }
foreach ($bad in 'credentials.json', 'auth.json', 'master.key') { $hits += @(Get-ChildItem $stage -Recurse -File -Filter $bad | ForEach-Object { $_.FullName.Substring($stage.Length + 1) }) }
if ($hits) { throw "疑似密钥，已停止打包（请检查后再打）：`n$($hits -join "`n")" }

$counts['home-config.zip'] = Add-DirToZip -Root $stage -ZipPath (Join-Path $out 'home-config.zip')
Remove-Item $stage -Recurse -Force

# ---------- 5. 安装脚本、说明、校验 ----------
Copy-Item (Join-Path $PSScriptRoot 'install.ps1'), (Join-Path $PSScriptRoot 'zip-tools.ps1'), (Join-Path $PSScriptRoot 'README.md') $out
Say '计算校验值…'
foreach ($a in Get-ChildItem $out -Filter *.zip) {
  $n = Get-ZipFileCount $a.FullName
  if ($n -ne $counts[$a.Name].files) { throw "$($a.Name) 里有 $n 个文件，应为 $($counts[$a.Name].files)，打包不完整" }
  $manifest.archives += [ordered]@{ file = $a.Name; bytes = $a.Length; files = $n; sourceBytes = $counts[$a.Name].bytes; sha256 = (Get-FileHash $a.FullName -Algorithm SHA256).Hash.ToLower() }
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $out 'manifest.json') -Encoding UTF8
$total = (Get-ChildItem $out -Filter *.zip | Measure-Object Length -Sum).Sum / 1GB
Say ("完成：{0}（共 {1:N2} GB）" -f $out, $total)
Say '把整个文件夹拷到新电脑，在新电脑上运行其中的 install.ps1。'
