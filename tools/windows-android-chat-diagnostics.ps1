[CmdletBinding()]
param(
    [string]$Serial,
    [string]$OutputDirectory = (Join-Path $PWD ("sokohai-android-diagnostics-" + (Get-Date -Format 'yyyyMMdd-HHmmss')))
)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
    throw 'adb is not on PATH. Install Android SDK Platform-Tools, then reopen PowerShell.'
}

$devices = & adb devices
$online = @($devices | Select-String '^\S+\s+device$' | ForEach-Object { ($_ -split '\s+')[0] })
if (-not $Serial) {
    if ($online.Count -ne 1) {
        throw "Expected exactly one authorized Android device; found $($online.Count). Run 'adb devices -l' and pass -Serial <device-id> if needed."
    }
    $Serial = $online[0]
}
if ($online -notcontains $Serial) { throw "Device '$Serial' is not listed as authorized ('device') by adb." }
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

function Invoke-Device([string[]]$Arguments) {
    & adb -s $Serial @Arguments
    if ($LASTEXITCODE -ne 0) { throw "adb command failed: adb -s $Serial $($Arguments -join ' ')" }
}
function Save-DeviceOutput([string]$Name, [string[]]$Arguments) {
    $text = Invoke-Device $Arguments | Out-String
    Set-Content -LiteralPath (Join-Path $OutputDirectory $Name) -Value $text -Encoding utf8
}

$info = [System.Collections.Generic.List[string]]::new()
$info.Add("Captured: $(Get-Date -Format o)")
$info.Add("Serial: $Serial")
foreach ($prop in @('ro.product.manufacturer','ro.product.model','ro.product.device','ro.build.version.release','ro.build.version.sdk','ro.build.fingerprint')) {
    $value = (& adb -s $Serial shell getprop $prop | Out-String).Trim()
    $info.Add("$prop=$value")
}
$info.Add('')
$info.Add('Current Android WebView provider:')
$info.Add((& adb -s $Serial shell cmd webviewupdate getCurrentWebViewPackage 2>&1 | Out-String).Trim())
Set-Content -LiteralPath (Join-Path $OutputDirectory 'device.txt') -Value $info -Encoding utf8

Save-DeviceOutput 'app-package-summary.txt' @('shell','dumpsys','package','com.sokohai.app')
Save-DeviceOutput 'network-summary.txt' @('shell','dumpsys','connectivity')
$appOps = foreach ($operation in @('POST_NOTIFICATION','CAMERA','RECORD_AUDIO')) {
    "[$operation]"
    & adb -s $Serial shell appops get com.sokohai.app $operation 2>&1
}
Set-Content -LiteralPath (Join-Path $OutputDirectory 'notification-permission-appops.txt') -Value ($appOps | Out-String) -Encoding utf8

# Allowlisted native tags only; intentionally omit generic SokoHai logs because one lifecycle log
# contains an FCM-token prefix. Redact identifiers/URLs from selected error lines before saving.
$log = & adb -s $Serial logcat -d -v time -s 'SokoHaiBridge:I' 'SokoHaiFCM:I' 'ChatRepository:E' 'FirebaseAuth:E' 'FirebaseFirestore:E' 'Firestore:E' 'FirebaseMessaging:E' 'FirebaseFunctions:E' 'AndroidRuntime:E' 'WebViewFactory:I' 'chromium:E' '*:S' 2>&1 | Out-String
$log = $log -replace '(?i)(fcm[_ -]?token|token|authorization|email|uid|callId|conversationId)([=: ]+)[^\s,;\]}]+', '$1$2[REDACTED]'
$log = $log -replace '(https?://[^\s?]+)\?[^\s]+', '$1?[QUERY_REDACTED]'
Set-Content -LiteralPath (Join-Path $OutputDirectory 'filtered-logcat.txt') -Value $log -Encoding utf8

Write-Host "Diagnostics saved to: $OutputDirectory"
Write-Host 'Review the files before sharing. The script does not clear logcat, install an APK, change app permissions, or contact Firebase.'
