# 把仓库 .agents/skills 下的每个 Skill 用目录联接挂到 ~/.claude/skills 和 ~/.codex/skills。
# 两台电脑都跑这一个脚本，Skill 就只有仓库里这一份；改 Skill = 改仓库，git pull 即同步。
# 已有同名的真实目录会先移到同级 _archive\<名字>-<日期>，不删除。用法：
#   powershell -ExecutionPolicy Bypass -File tools\setup\link-skills.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$src = Join-Path $repo '.agents\skills'
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
foreach ($home2 in @("$env:USERPROFILE\.claude\skills", "$env:USERPROFILE\.codex\skills")) {
  New-Item -ItemType Directory -Force $home2 | Out-Null
  foreach ($skill in Get-ChildItem $src -Directory) {
    $link = Join-Path $home2 $skill.Name
    $item = Get-Item $link -ErrorAction SilentlyContinue
    if ($item -and $item.LinkType -eq 'Junction' -and ($item.Target -join '') -eq $skill.FullName) { "已挂好  $link"; continue }
    if ($item -and $item.LinkType) { $item.Delete() }
    elseif ($item) {
      $arch = Join-Path $home2 '_archive'; New-Item -ItemType Directory -Force $arch | Out-Null
      Move-Item $link (Join-Path $arch "$($skill.Name)-$stamp"); "已备份  $link -> _archive\$($skill.Name)-$stamp"
    }
    New-Item -ItemType Junction -Path $link -Target $skill.FullName | Out-Null
    "新挂上  $link -> $($skill.FullName)"
  }
}
