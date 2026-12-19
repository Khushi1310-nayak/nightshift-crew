# Watchdog for the night shift: starts the crew and, if the process dies
# before the deadline (crash, pulled plug), restarts it with --resume.
# The crew's own checkpoints make every restart safe: finished steps are not
# repeated.
param(
  [double]$Hours = 6.5,
  [int]$RestartDelaySec = 30,
  [int]$MaxRestarts = 12
)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$deadline = (Get-Date).AddHours($Hours)
$resume = $false
$restarts = 0

while ((Get-Date) -lt $deadline) {
  if ($resume) {
    node src/crew/supervisor.mjs --resume
  } else {
    node src/crew/supervisor.mjs --hours $Hours
  }
  $code = $LASTEXITCODE
  if ($code -eq 0) { break }               # clean end of the shift
  $restarts += 1
  if ($restarts -gt $MaxRestarts) {
    Write-Output "watchdog: giving up after $MaxRestarts restarts"
    break
  }
  Write-Output "watchdog: crew exited with $code, restarting with --resume in ${RestartDelaySec}s (restart $restarts)"
  $resume = $true
  Start-Sleep -Seconds $RestartDelaySec
}
Write-Output "watchdog: done"
