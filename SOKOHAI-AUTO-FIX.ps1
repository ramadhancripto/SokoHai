param(
    [switch]$Repair,
    [switch]$Test,
    [switch]$Commit,
    [switch]$Push
)

$ErrorActionPreference = "Stop"
$Project = (Get-Location).Path
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$Backup = Join-Path $Project "backups\auto-fix-$Stamp"

Write-Host "`n=== SOKOHAI AUTO-FIX ===" -ForegroundColor Green
Write-Host "Project: $Project"

if (!(Test-Path (Join-Path $Project ".git"))) {
    throw "Hii si Git repository root."
}

New-Item -ItemType Directory -Force -Path $Backup | Out-Null

Write-Host "`n[1/5] Git status"
git status --short
if ($LASTEXITCODE -ne 0) { throw "Git status imeshindwa." }

Write-Host "`n[2/5] Backup"
git diff --binary | Out-File -FilePath (Join-Path $Backup "tracked.patch") -Encoding utf8
Write-Host "Backup ya tracked changes: $Backup"

Write-Host "`n[3/5] Environment safety check"
foreach ($f in @(
    "functions\.env",
    "functions\.env.example",
    "functions\.env.sokonet-3b847"
)) {
    if (Test-Path $f) {
        Write-Host "FOUND: $f"
    } else {
        Write-Host "MISSING: $f"
    }
}

Write-Host "`n[4/5] Tests"
if ($Test) {
    if (Test-Path ".\run_tests_windows.mjs") {
        node ".\run_tests_windows.mjs"
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "Tests zina failures. Hakuna commit au push."
            exit 1
        }
    } else {
        throw "Windows test runner haijapatikana."
    }
} else {
    Write-Host "Test haijaombwa."
}

Write-Host "`n[5/5] Git publishing"
if ($Commit -or $Push) {
    Write-Warning "Commit/push imezuiwa kwenye toleo hili la kwanza mpaka mabadiliko yakaguliwe."
}

Write-Host "`nAUTO-FIX CHECK COMPLETE" -ForegroundColor Green
Write-Host "Backup: $Backup"

