# 新电脑环境检查：逐项看软件、Skill、登录状态，不改任何东西、不显示任何密钥。
#   powershell -ExecutionPolicy Bypass -File tools\setup\check-env.ps1
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$bad = 0
function Test-Item($name, $ok, $hint) {
  if ($ok) { "  [好]  $name" } else { "  [缺]  $name  ->  $hint"; $script:bad++ }
}
function Get-Ver($cmd, $arg = '--version') {
  try { (& $cmd $arg 2>&1 | Select-Object -First 1).ToString() } catch { $null }
}

"软件"
$node = Get-Ver node '-v'
Test-Item "Node $node" ($node -and [int]($node -replace '^v(\d+).*', '$1') -ge 22) '装 Node 22 以上（建议 24 LTS）'
$ff = Get-Ver ffmpeg '-version'
Test-Item "ffmpeg $(($ff -split ' ')[2])" ($ff -match 'ffmpeg version') 'winget install Gyan.FFmpeg'
$git = Get-Ver git
Test-Item "$git" ($git -match 'git version') 'winget install Git.Git'
$lt = Get-Ver libtv
Test-Item "libtv CLI $lt" ($lt) '按 .agents/skills/libtv-cli/scripts/install.md 安装'
$hf = Get-Ver higgsfield
Test-Item "higgsfield CLI $(($hf -split ' ')[1])" ($hf -match 'higgsfield') '安装 Higgsfield CLI（docs/onboarding.md 第 3 步）'
$py = Join-Path $repo 'tools\asr-whisper\.venv\Scripts\python.exe'
Test-Item '转写环境 tools/asr-whisper/.venv' (Test-Path $py) 'docs/onboarding.md 第 4 步'

"Skill（应是指向仓库的目录联接）"
foreach ($skill in Get-ChildItem (Join-Path $repo '.agents\skills') -Directory) {
  foreach ($h in "$env:USERPROFILE\.claude\skills", "$env:USERPROFILE\.codex\skills") {
    $it = Get-Item (Join-Path $h $skill.Name) -ErrorAction SilentlyContinue
    if (-not $it -or ($it.Target -join '') -ne $skill.FullName) {
      Test-Item "$($skill.Name) @ $h" $false '运行 tools\setup\link-skills.ps1'
    }
  }
}
"  （没有报缺的就是全部挂好）"

"登录（只看有没有登录，不显示账号信息）"
Test-Item 'LibTV 已登录' (Test-Path "$env:USERPROFILE\.libtv\credentials.json") 'libtv login web'
Test-Item 'Higgsfield 已登录' (Test-Path "$env:USERPROFILE\.config\higgsfield\credentials.json") 'higgsfield auth login'

"共享素材"
Test-Item 'projects 目录存在' (Test-Path (Join-Path $repo 'projects')) '新建 projects 文件夹；共享素材见 docs/onboarding.md 第 6 步'

""
if ($bad) { "还缺 $bad 项，按提示补齐后再跑一次。" } else { "全部就绪。下一步：npm run verify" }
