# Create the private environment once, then run the syntax service.
# The plugin can start this file itself; output is captured in srl.log.
#
# Nothing here may abort on stderr. pip prints warnings (ltp ships an invalid
# Requires-Python) and PowerShell turns redirected stderr into error records;
# with $ErrorActionPreference = 'Stop' the first warning killed the bootstrap.
# Every failure is now reported as "@@p 0 failed <why>" plus one reason line and
# an exit code, so srl.log stays the only thing the plugin has to read.
param([switch]$Check)

$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot
$env:PYTHONIOENCODING = 'utf-8'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$EnvDir = if ($env:DIALECTIC_VENV) { $env:DIALECTIC_VENV } else { Join-Path $HOME '.dsh-dialectic\venv' }
$Py = Join-Path $EnvDir 'Scripts\python.exe'
$Ready = Join-Path $EnvDir '.requirements-ready'

function Find-BasePython {
  if ($env:DIALECTIC_PYTHON -and (Test-Path $env:DIALECTIC_PYTHON)) { return $env:DIALECTIC_PYTHON }
  foreach ($name in @('python', 'python3')) {
    $command = Get-Command $name -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
  }
  foreach ($candidate in @(
    (Join-Path $HOME '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'),
    (Join-Path $HOME '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python3.exe')
  )) {
    if ($candidate -and (Test-Path $candidate)) { return $candidate }
  }
  return $null
}

function Fail([string]$Reason) {
  Write-Output ('@@p 0 failed ' + $Reason)
  Write-Output $Reason
  exit 1
}

if ($Check) {
  $base = Find-BasePython
  if (-not $base) { Fail 'NO_PYTHON' }
  Write-Output $base
  exit 0
}

if (-not (Test-Path $Py) -or -not (Test-Path $Ready)) {
  Write-Output '@@p 3 check checking Python'
  $base = Find-BasePython
  if (-not $base) { Fail 'NO_PYTHON' }
  $version = & $base -c 'import sys; print(sys.version.split()[0])' 2>$null
  Write-Output ('@@p 3 check Python ' + (@($version) | Select-Object -First 1))
  if (-not (Test-Path $Py)) {
    Write-Output '@@p 8 venv creating virtual environment'
    & $base -m venv $EnvDir
    if ($LASTEXITCODE -ne 0) { Fail 'VENV' }
  }
  # pip needs a writable temp directory even when the inherited TEMP is blank
  # or points at a sandboxed path.
  $PipTemp = Join-Path $EnvDir 'tmp'
  New-Item -ItemType Directory -Path $PipTemp -Force | Out-Null
  $env:TEMP = $PipTemp
  $env:TMP = $PipTemp
  Write-Output '@@p 12 pip upgrading pip'
  & $Py -m pip install --disable-pip-version-check --upgrade pip
  if ($LASTEXITCODE -ne 0) { Fail 'PIP_UPGRADE' }
  Write-Output '@@p 15 install installing dependencies (torch may take minutes)'
  $script:Done = 0
  $script:NetFail = $false
  & $Py -m pip install --disable-pip-version-check -r requirements.txt 2>&1 | ForEach-Object {
    $Line = [string]$_
    Write-Output $Line
    if ($Line -match 'Could not find a version|Temporary failure in name resolution|Name or service not known|NewConnectionError|ReadTimeout|ProxyError|SSLError|WinError 10054|Failed to establish') { $script:NetFail = $true }
    if ($Line -match '^\s*(Collecting|Downloading)\s+(\S+)') {
      $script:Done += 1
      $Percent = [Math]::Min(80, 15 + ($script:Done * 3))
      Write-Output "@@p $Percent install downloading $($Matches[2])"
    }
  }
  $Code = $LASTEXITCODE
  if ($Code -ne 0) {
    if ($script:NetFail) { Fail 'NETWORK' }
    Fail ('INSTALL exit ' + $Code)
  }
  New-Item -ItemType File -Path $Ready -Force | Out-Null
}
Write-Output '@@p 85 server starting local syntax service'
& $Py srl_server.py
exit $LASTEXITCODE
