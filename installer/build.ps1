# Build the installer with Inno Setup 6 (ISCC.exe).
# Requires: ISCC.exe (default: %TEMP%\inno6\package\bin\ISCC.exe)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$iscc = Join-Path $env:TEMP "inno6\package\bin\ISCC.exe"
if (-not (Test-Path $iscc)) {
  $cand = Get-ChildItem $root -Recurse -Filter ISCC.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cand) { $iscc = $cand.FullName }
}
if (-not (Test-Path $iscc)) { throw "ISCC.exe not found. Install Inno Setup 6 or drop it in %TEMP%\inno6" }
$innoDir = Split-Path -Parent $iscc

# Chinese messages file goes next to the compiler
$isl = Join-Path $root "installer\chinese.isl"
if (Test-Path $isl) { Copy-Item $isl (Join-Path $innoDir "chinese.isl") -Force }

Write-Host "[1/2] compiling installer ..."
& $iscc "/Q" (Join-Path $root "installer\setup.iss")
if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }

Write-Host "[2/2] copying to desktop ..."
$ver = "1.0.0"
$src = Join-Path $root "_dist\DailyKit-Setup-$ver.exe"
if (-not (Test-Path $src)) { throw "output missing: $src" }
$desk = [Environment]::GetFolderPath("Desktop")
$dst = Join-Path $desk ("DailyKit-Setup-v$ver.exe")
Remove-Item $dst -ErrorAction SilentlyContinue
Copy-Item $src $dst -Force
Write-Host ("OK " + $dst + " " + [math]::Round((Get-Item $dst).Length / 1MB, 1) + " MB")