# Sync between the shared drive (Mac is the main machine) and this PC's local working copy.
# Never deletes anything on either side; a file is only overwritten by a newer copy.
#
#   .\sync\harness-sync.ps1 code                 # refresh code/rules from the share (share -> local)
#   .\sync\harness-sync.ps1 pull  <project-name> # copy one project from the share to local
#   .\sync\harness-sync.ps1 push  <project-name> # copy one project back to the share (only when asked)
#   .\sync\harness-sync.ps1 list                 # list projects on the share

param(
  [Parameter(Mandatory = $true)][ValidateSet('code', 'pull', 'push', 'list')][string]$Action,
  [string]$Project
)

$ErrorActionPreference = 'Stop'
# Keep the process's current directory off the share: if the share glitches, child processes cannot start.
Set-Location $env:USERPROFILE
[Environment]::CurrentDirectory = $env:USERPROFILE

# "Z:\提升词-harness" written with char codes so the script is safe in any file encoding.
$ShareRoot = 'Z:\' + [string][char]0x63D0 + [char]0x5347 + [char]0x8BCD + '-harness'
$LocalRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $LocalRoot 'sync\logs'
New-Item -ItemType Directory -Force $LogDir | Out-Null
$Log = Join-Path $LogDir ("{0:yyyyMMdd-HHmmss}-{1}.log" -f (Get-Date), $Action)

if (-not (Test-Path -LiteralPath $ShareRoot)) { throw "Shared drive not reachable: $ShareRoot" }

# /E copy subfolders, /XO skip files that are older than the destination copy, no /MIR or /PURGE (never delete).
$Common = @('/E', '/XO', '/R:5', '/W:3', '/NP', '/NDL', '/XF', '._*', '.DS_Store', "/UNILOG+:$Log")

# robocopy often gets "directory name is invalid" (267) on the Mac's SMB share; Git Bash cp reads it reliably.
$GitBash = Join-Path $env:ProgramFiles 'Git\bin\bash.exe'
function ConvertTo-PosixPath([string]$p) { $p = $p -replace '\\', '/'; if ($p -match '^([A-Za-z]):(.*)$') { $p = '/' + $Matches[1].ToLower() + $Matches[2] }; return $p }
function Invoke-Copy($From, $To, [string[]]$Extra = @()) {
  $f = ConvertTo-PosixPath $From; $t = ConvertTo-PosixPath $To
  # cp -rup: recursive, only overwrite with newer, keep timestamps; never deletes. Then drop Mac metadata files copied along.
  $cmd = 'mkdir -p "$2" && cp -rup "$1"/. "$2"/ ; rc=$?; find "$2" \( -name "._*" -o -name .DS_Store \) -type f -delete; exit $rc'
  & $GitBash -c $cmd _ $f $t *>> $Log
  $rc = $LASTEXITCODE
  if ($rc -ne 0) { Write-Warning "Some files failed ($rc): $From -> $To. See $Log" } else { Write-Host "OK: $From -> $To" }
  return $rc
}

switch ($Action) {
  'list' {
    & $GitBash -c 'ls -t "$1"' _ (ConvertTo-PosixPath (Join-Path $ShareRoot 'projects'))
  }
  'code' {
    $dirs = 'src', 'schemas', 'templates', 'docs', 'knowledge', 'scripts', 'tests', 'tools', 'apps', '.agents', '.claude', '.codex', 'examples', 'prompts'
    foreach ($d in $dirs) {
      $from = Join-Path $ShareRoot $d
      if (Test-Path -LiteralPath $from) { Invoke-Copy $from (Join-Path $LocalRoot $d) | Out-Null }
    }
    $files = 'AGENTS.md package.json README.md skills-lock.json .gitignore .env.example'
    & $GitBash -c ('cd "$1" && cp -up ' + $files + ' "$2"/') _ (ConvertTo-PosixPath $ShareRoot) (ConvertTo-PosixPath $LocalRoot) *>> $Log
    Write-Host "Root files rc=$LASTEXITCODE"
    # On the Mac CLAUDE.md is a symlink to AGENTS.md, which cannot be copied over the share; keep an identical copy.
    Copy-Item -LiteralPath (Join-Path $LocalRoot 'AGENTS.md') -Destination (Join-Path $LocalRoot 'CLAUDE.md') -Force
  }
  'pull' {
    if (-not $Project) { throw 'Give a project name, e.g. pull posture-fitting-room-30s-20261110' }
    Invoke-Copy (Join-Path $ShareRoot "projects\$Project") (Join-Path $LocalRoot "projects\$Project") | Out-Null
  }
  'push' {
    if (-not $Project) { throw 'Give a project name' }
    $from = Join-Path $LocalRoot "projects\$Project"
    if (-not (Test-Path -LiteralPath $from)) { throw "No local project: $from" }
    Invoke-Copy $from (Join-Path $ShareRoot "projects\$Project") | Out-Null
  }
}
Write-Host "Log: $Log"
