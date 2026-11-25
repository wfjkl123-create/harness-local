# Unicode-safe ZIP helpers for the migration scripts (dot-source this file).
# Windows tar.exe on a non-Chinese system locale silently skips files whose names
# contain Chinese characters, so archives are written with .NET ZipArchive instead
# (UTF-8 entry names, Zip64 for files over 4 GB).
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$script:StoreExtensions = @('.mp4', '.mov', '.webm', '.m4a', '.mp3', '.wav', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.zip', '.onnx', '.pt', '.bin', '.safetensors', '.exe', '.blend')

<#
  Add every file under $Root whose '/'-separated relative path matches $Include and does
  not match $Exclude to $ZipPath (created if missing).  $Prefix is put in front of entry names.
  Returns @{ files = n; bytes = n }.
#>
function Add-DirToZip([string]$Root, [string]$ZipPath, [string]$Include = '.*', [string]$Exclude = '^\b$', [string]$Prefix = '') {
  $Root = (Resolve-Path -LiteralPath $Root).Path.TrimEnd('\')
  $mode = if (Test-Path -LiteralPath $ZipPath) { [IO.Compression.ZipArchiveMode]::Update } else { [IO.Compression.ZipArchiveMode]::Create }
  $stream = [IO.File]::Open($ZipPath, [IO.FileMode]::OpenOrCreate)
  $zip = New-Object IO.Compression.ZipArchive($stream, $mode, $false, [Text.Encoding]::UTF8)
  $count = 0; $bytes = 0
  try {
    foreach ($path in [IO.Directory]::EnumerateFiles($Root, '*', [IO.SearchOption]::AllDirectories)) {
      $rel = $path.Substring($Root.Length + 1).Replace('\', '/')
      if ($rel -notmatch $Include -or $rel -match $Exclude) { continue }
      $ext = [IO.Path]::GetExtension($path).ToLowerInvariant()
      $level = if ($script:StoreExtensions -contains $ext) { [IO.Compression.CompressionLevel]::NoCompression } else { [IO.Compression.CompressionLevel]::Optimal }
      $entry = $zip.CreateEntry("$Prefix$rel", $level)
      $entry.LastWriteTime = [IO.File]::GetLastWriteTime($path)
      $in = [IO.File]::OpenRead($path); $outS = $entry.Open()
      try { $in.CopyTo($outS) } finally { $outS.Dispose(); $in.Dispose() }
      $count++; $bytes += (New-Object IO.FileInfo $path).Length
      if ($count % 2000 -eq 0) { Write-Host "    … $count 个文件" }
    }
  } finally { $zip.Dispose(); $stream.Dispose() }
  return @{ files = $count; bytes = $bytes }
}

<# Extract $ZipPath into $Dest; existing files are kept (never overwritten). Returns @{ written; skipped }. #>
function Expand-ZipKeep([string]$ZipPath, [string]$Dest) {
  $Dest = [IO.Path]::GetFullPath($Dest)
  $zip = [IO.Compression.ZipFile]::Open($ZipPath, [IO.Compression.ZipArchiveMode]::Read, [Text.Encoding]::UTF8)
  $written = 0; $skipped = 0
  try {
    foreach ($e in $zip.Entries) {
      if (-not $e.Name) { continue }
      $target = [IO.Path]::GetFullPath((Join-Path $Dest $e.FullName))
      if (-not $target.StartsWith($Dest, [StringComparison]::OrdinalIgnoreCase)) { throw "zip entry escapes destination: $($e.FullName)" }
      # \\?\ lifts the 260-character path limit (deep archive folders under a long install path)
      $long = if ($target.Length -ge 240) { "\\?\$target" } else { $target }
      if ([IO.File]::Exists($long)) { $skipped++; continue }
      [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($long)) | Out-Null
      [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $long, $false)
      $written++
      if ($written % 2000 -eq 0) { Write-Host "    … $written 个文件" }
    }
  } finally { $zip.Dispose() }
  return @{ written = $written; skipped = $skipped }
}

function Get-ZipFileCount([string]$ZipPath) {
  $zip = [IO.Compression.ZipFile]::OpenRead($ZipPath)
  try { return @($zip.Entries | Where-Object { $_.Name }).Count } finally { $zip.Dispose() }
}
