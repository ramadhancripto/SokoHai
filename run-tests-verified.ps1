function Test-PathOrFail {
    param([string]$Path, [string]$Description)
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "[$Description] Path not found: $Path"
    }
}

function Get-ProcessTree {
    param([int]$ParentPid)
    $children = @()
    try {
        $allProcs = Get-CimInstance Win32_Process -ErrorAction Stop
        $directChildren = $allProcs | Where-Object { $_.ParentProcessId -eq $ParentPid }
        foreach ($child in $directChildren) {
            $children += $child.ProcessId
            $children += Get-ProcessTree -ParentPid $child.ProcessId
        }
    } catch { }
    return $children
}

function Get-PidsOnPort {
    param([int]$Port)
    try {
        $connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
        $pids = @()
        foreach ($conn in $connections) {
            if ($conn.OwningProcess -and $conn.OwningProcess -gt 0) {
                $pids += $conn.OwningProcess
            }
        }
        return $pids | Select-Object -Unique
    } catch { return @() }
}

function Snapshot-PidsOnPorts {
    $pids = @()
    foreach ($port in $EmulatorPorts.Values) {
        $pids += Get-PidsOnPort -Port $port
    }
    return $pids | Select-Object -Unique
}

function Invoke-GitCommand {
    param([string[]]$Args, [string]$WorkingDir = $RepoRoot)
    try {
        $result = & git -C $WorkingDir @Args 2>&1
        if ($LASTEXITCODE -ne 0) {
            $gitCmd = "git " + ($Args -join ' ')
            throw "Git command failed: $gitCmd"
        }
        return $result.Trim()
    } catch {
        $gitCmd = "git " + ($Args -join ' ')
        $errMsg = $_.Exception.Message
        $msg = "Git command failed: " + $gitCmd + " -- " + $errMsg
        throw $msg
    }
}

function Save-OriginalEnv {
    $script:OriginalEnv = @{}
    foreach ($key in [Environment]::GetEnvironmentVariables().Keys) {
        $script:OriginalEnv[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
    }
}

function Restore-OriginalEnv {
    foreach ($key in $script:OriginalEnv.Keys) {
        $val = $script:OriginalEnv[$key]
        if ($val -eq $null -or $val -eq '') {
            [Environment]::SetEnvironmentVariable($key, $null, "Process")
        } else {
            [Environment]::SetEnvironmentVariable($key, $val, "Process")
        }
    }
    # Only clear variables the runner itself set during test execution
    $runnerVars = @("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "CLOUDINARY_SIGNED_PRESET",
                    "CLOUDINARY_UPLOAD_MODE", "UPLOAD_MAX_PER_HOUR",
                    "PESAPAL_CONSUMER_KEY", "PESAPAL_CONSUMER_SECRET", "PESAPAL_BASE_URL", "SUPER_ADMIN_EMAILS",
                    "ADMIN_EMAILS")
    foreach ($v in $runnerVars) {
        if (-not $script:OriginalEnv.ContainsKey($v)) {
            [Environment]::SetEnvironmentVariable($v, $null, "Process")
        }
    }
}

function Set-TestEnv {
    param([hashtable]$EnvVars)
    $fsHost = "127.0.0.1:$($EmulatorPorts.Firestore)"
    $authHost = "127.0.0.1:$($EmulatorPorts.Auth)"
    [Environment]::SetEnvironmentVariable("FIRESTORE_EMULATOR_HOST", $fsHost, "Process")
    [Environment]::SetEnvironmentVariable("FIREBASE_AUTH_EMULATOR_HOST", $authHost, "Process")
    [Environment]::SetEnvironmentVariable("GCLOUD_PROJECT", "demo-sokohai", "Process")
    [Environment]::SetEnvironmentVariable("FIREBASE_CONFIG", '{"projectId":"demo-sokohai"}', "Process")
    foreach ($kv in $EnvVars.GetEnumerator()) {
        [Environment]::SetEnvironmentVariable($kv.Key, $kv.Value, "Process")
    }
}

function Compare-Version {
    param([string]$Installed, [string]$Required)
    # Parse semantic versions (major.minor.patch) - handle optional 'v' prefix
    $installedClean = $Installed -replace '^v', ''
    $requiredClean = $Required -replace '^v', ''
    $installedParts = $installedClean -split '\.' | ForEach-Object { [int]$_ }
    $requiredParts = $requiredClean -split '\.' | ForEach-Object { [int]$_ }
    $maxLen = [Math]::Max($installedParts.Count, $requiredParts.Count)
    for ($i = 0; $i -lt $maxLen; $i++) {
        $installedPart = if ($i -lt $installedParts.Count) { $installedParts[$i] } else { 0 }
        $requiredPart = if ($i -lt $requiredParts.Count) { $requiredParts[$i] } else { 0 }
        if ($installedPart -lt $requiredPart) { return -1 }
        if ($installedPart -gt $requiredPart) { return 1 }
    }
    return 0
}

function Test-Version {
    param([string]$Cmd, [string]$Args, [string]$Name, [string]$MinVer)
    try {
        $out = & $Cmd $Args 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Command failed" }
        $version = $out.Trim()
        # Handle 'v' prefix in version output (e.g., "v22.16.0")
        $versionClean = $version -replace '^v', ''
        $cmp = Compare-Version $versionClean $MinVer
        if ($cmp -lt 0) {
            throw "$Name version $version is below minimum required $MinVer"
        }
        Write-Host "  $($Name): $version (meets minimum $MinVer)" -ForegroundColor Green
        return $true
    } catch {
        throw "$Name version check failed: $($_.Exception.Message). Required: $MinVer+"
    }
}

function Get-ProcessIdentity {
    param([int]$ProcessId)
    try {
        $proc = Get-Process -Id $ProcessId -ErrorAction Stop
        return @{
            Pid = $proc.Id
            Name = $proc.ProcessName
            Path = $proc.Path
            CommandLine = $proc.CommandLine
            StartTime = $proc.StartTime
        }
    } catch {
        return $null
    }
}

function Verify-ProcessIdentity {
    param([int]$ProcessId, [hashtable]$ExpectedIdentity)
    $actual = Get-ProcessIdentity -ProcessId $ProcessId
    if (-not $actual) { return $false }
    # PID must match
    if ($actual.Pid -ne $ExpectedIdentity.Pid) { return $false }
    # Executable path must be available and match
    if (-not $ExpectedIdentity.Path -or -not $actual.Path) { return $false }
    if (-not ($actual.Path -eq $ExpectedIdentity.Path)) { return $false }
    # Command line must be available and match
    if (-not $ExpectedIdentity.CommandLine -or -not $actual.CommandLine) { return $false }
    if (-not ($actual.CommandLine -like "*$($ExpectedIdentity.CommandLine)*")) { return $false }
    # StartTime must be available and match (2-second tolerance for clock granularity)
    if (-not $ExpectedIdentity.StartTime -or -not $actual.StartTime) { return $false }
    $timeDiff = [Math]::Abs(($actual.StartTime - $ExpectedIdentity.StartTime).TotalSeconds)
    if ($timeDiff -gt 2) {
        $msg = "WARNING: Process StartTime mismatch for PID $ProcessId (diff: $([math]::Round($timeDiff,2))s)"
        Write-Host $msg -ForegroundColor Yellow
        return $false
    }
    return $true
}

function Get-FileHashSafe {
    param([string]$Path, [string]$Algorithm = "SHA256")
    try {
        if (-not (Test-Path -LiteralPath $Path)) { return $null }
        $bytes = [System.IO.File]::ReadAllBytes($Path)
        $hashAlg = [System.Security.Cryptography.HashAlgorithm]::Create($Algorithm)
        $hashBytes = $hashAlg.ComputeHash($bytes)
        return ($hashBytes | ForEach-Object { '{0:x2}' -f $_ }) -join ''
    } catch {
        $msg = "WARNING: Could not compute hash for $Path -- $($_.Exception.Message)"
        Write-Host $msg -ForegroundColor Yellow
        return $null
    }
}

function Resolve-CommandPath {
    param([string]$CommandName)
    # Resolve npm, firebase, etc. to .cmd explicitly for PowerShell 5.1 compatibility
    $extensions = @(".cmd", ".exe", ".ps1")
    $pathEnv = [Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" + [Environment]::GetEnvironmentVariable("PATH", "User")
    foreach ($dir in $pathEnv -split ';') {
        if (-not $dir) { continue }
        foreach ($ext in $extensions) {
            $fullPath = Join-Path $dir ($CommandName + $ext)
            if (Test-Path -LiteralPath $fullPath) {
                return $fullPath
            }
        }
    }
    return $null
}

# ─────────────────────────────────────────────────────────────────────────────
# TEST SUITE DEFINITIONS — CONSISTENT PARAMETER NAMES
# ─────────────────────────────────────────────────────────────────────────────
$TestSuites = @(
    @{
        Name        = "upload-signing"
        RelativePath = "tools\test_upload_signing.mjs"
        RequiresEmulator = $true
        Stage       = "Upload Security"
        EnvVars     = @{
            CLOUDINARY_CLOUD_NAME     = "dt7erwy1r"
            CLOUDINARY_API_KEY        = "test-key"
            CLOUDINARY_API_SECRET     = "test-secret"
            CLOUDINARY_SIGNED_PRESET  = "sokohai_signed"
            CLOUDINARY_UPLOAD_MODE    = "signed"
            UPLOAD_MAX_PER_HOUR       = "120"
        }
    }
    @{
        Name        = "upload-fallback"
        RelativePath = "tools\test_upload_fallback.mjs"
        RequiresEmulator = $false
        Stage       = "Upload Security"
        EnvVars     = @{}
    }
    @{
        Name        = "callables-g1"
        RelativePath = "tools\test_callables_g1_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Callable Security"
        EnvVars     = @{
            PESAPAL_CONSUMER_KEY      = "test-key"
            PESAPAL_CONSUMER_SECRET   = "test-secret"
            PESAPAL_BASE_URL          = "https://cybqa.pesapay.co.tz/pesapalv3"
            SUPER_ADMIN_EMAILS        = "g1owner@sokohai.test"
        }
    }
    @{
        Name        = "callables-g1b"
        RelativePath = "tools\test_callables_g1b_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Callable Security"
        EnvVars     = @{}
    }
    @{
        Name        = "verify-money-adversarial"
        RelativePath = "tools\g1\verify_money_adversarial.mjs"
        RequiresEmulator = $true
        Stage       = "Financial Security"
        EnvVars     = @{}
    }
    @{
        Name        = "phase7-pesapal-stub"
        RelativePath = "tools\g1\test_phase7_pesapal_stub.mjs"
        RequiresEmulator = $true
        Stage       = "Payment Security"
        EnvVars     = @{
            PESAPAL_CONSUMER_KEY      = "test-key"
            PESAPAL_CONSUMER_SECRET   = "test-secret"
            PESAPAL_BASE_URL          = "https://pesapal.stub/v3"
            ADMIN_EMAILS              = "admin@sokohai.test"
        }
    }
    @{
        Name        = "firestore-rules-repair"
        RelativePath = "tools\test_repair_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-module1-money"
        RelativePath = "tools\test_module1_money_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-pickup"
        RelativePath = "tools\test_pickup_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-ride-privacy"
        RelativePath = "tools\test_ride_privacy_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-recycle-bin"
        RelativePath = "tools\test_recycle_bin_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-conversation"
        RelativePath = "tools\test_conversation_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-listing-trust"
        RelativePath = "tools\test_listing_trust_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-national"
        RelativePath = "tools\test_national_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-inventory"
        RelativePath = "tools\test_inventory_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-support-role"
        RelativePath = "tools\test_support_role_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-support-requests"
        RelativePath = "tools\test_support_requests_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-search-logs"
        RelativePath = "tools\test_search_logs_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-handover"
        RelativePath = "tools\test_handover_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-product-remove"
        RelativePath = "tools\test_product_remove_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-personal-recycle"
        RelativePath = "tools\test_personal_recycle_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-group-business"
        RelativePath = "tools\test_group_business_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-group-chat"
        RelativePath = "tools\test_group_chat_rules.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-sokohuru-launch"
        RelativePath = "tools\test_sokohuru_launch_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
    @{
        Name        = "firestore-rules-transport-pricing"
        RelativePath = "tools\test_transport_pricing_rules_emulator.mjs"
        RequiresEmulator = $true
        Stage       = "Firestore Rules"
        EnvVars     = @{}
    }
)

# ─────────────────────────────────────────────────────────────────────────────
# VALIDATION — REPOSITORY & ENVIRONMENT
# ─────────────────────────────────────────────────────────────────────────────
try {
    # 1. Setup output directory
    if (-not (Test-Path -LiteralPath $OutputDir)) { New-Item -ItemType Directory -Path $OutputDir | Out-Null }
    # Validate OutputDir is a valid path and not empty
    $outputDirFull = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir)
    if (-not (Test-Path -LiteralPath $outputDirFull)) { throw "Output directory not accessible: $outputDirFull" }

    $Timestamp = (Get-Date).ToString("yyyyMMdd-HHmmss")
    $script:TextReportPath = Join-Path -LiteralPath $OutputDir -ChildPath "test-report-$Timestamp.txt"
    $script:JsonReportPath = Join-Path -LiteralPath $OutputDir -ChildPath "test-report-$Timestamp.json"

    # Create timestamped backup of this runner script
    $script:RunnerBackupPath = Join-Path -LiteralPath $OutputDir -ChildPath "run-tests-verified-backup-$Timestamp.ps1"
    $thisScriptPath = $MyInvocation.MyCommand.Definition
    if (Test-Path -LiteralPath $thisScriptPath) {
        Copy-Item -LiteralPath $thisScriptPath -Destination $script:RunnerBackupPath -Force -ErrorAction Stop
        $backupHash = Get-FileHashSafe -Path $script:RunnerBackupPath
        $originalHash = Get-FileHashSafe -Path $thisScriptPath
        if ($backupHash -and $originalHash -and ($backupHash -eq $originalHash)) {
            Write-Host "Runner backup created and verified: $($script:RunnerBackupPath)" -ForegroundColor Cyan
        } else {
            Write-Host "WARNING: Runner backup created but hash verification failed" -ForegroundColor Yellow
        }
    } else {
        Write-Host "WARNING: Could not determine runner script path for backup" -ForegroundColor Yellow
    }

    Write-Host "========================================================================"
    Write-Host "SOKOHAI PHASE 4B FINAL VERIFIED TEST RUNNER"
    Write-Host "Repository: $RepoRoot"
    Write-Host "Output: $OutputDir"
    Write-Host "========================================================================"

    # 2. Verify repository root
    Test-PathOrFail -Path $RepoRoot -Description "Repository root"
    Test-PathOrFail -Path (Join-Path -LiteralPath $RepoRoot -ChildPath ".git") -Description "Git directory"
    Test-PathOrFail -Path $FunctionsDir -Description "Functions directory"
    Test-PathOrFail -Path (Join-Path -LiteralPath $RepoRoot -ChildPath "firebase.json") -Description "Firebase config"

    # 3. Git verification using actual git commands (worktree-safe)
    Write-Host "Verifying Git state..."
    $currentBranch = Invoke-GitCommand -Args @("rev-parse", "--abbrev-ref", "HEAD")
    Write-Host "Current branch: $currentBranch"

    $headCommit = Invoke-GitCommand -Args @("rev-parse", "HEAD")
    Write-Host "HEAD commit: $headCommit"

    $status = Invoke-GitCommand -Args @("status", "--porcelain")
    if ($status) { Write-Host "Working tree has uncommitted changes (will not be modified)" -ForegroundColor Yellow }

    # 4. Verify Firebase project
    $firebasercPath = Join-Path -LiteralPath $RepoRoot -ChildPath ".firebaserc"
    Test-PathOrFail -Path $firebasercPath -Description ".firebaserc"
    $firebaserc = Get-Content -LiteralPath $firebasercPath -Raw -ErrorAction Stop | ConvertFrom-Json
    $configuredProject = $firebaserc.projects.default
    Write-Host "Configured Firebase project: $configuredProject"
    if ($configuredProject -eq $ProductionProject) {
        Write-Host "WARNING: Production project detected in .firebaserc. Tests will use demo-sokohai via emulator env vars." -ForegroundColor Yellow
    }
    # FAIL CLOSED: Never allow production project for tests
    if ($configuredProject -eq $ProductionProject) {
        Write-Host "ERROR: Production project $ProductionProject detected. Refusing to run tests." -ForegroundColor Red
        throw "Production project detected in .firebaserc. Tests require demo-sokohai project."
    }

    # 5. Check dependencies (no auto-install)
    Write-Host "Checking dependencies..."
    $nodeCmd = Resolve-CommandPath "node"
    if (-not $nodeCmd) { throw "Node.js executable not found in PATH" }
    $npmCmd = Resolve-CommandPath "npm"
    if (-not $npmCmd) { throw "npm executable not found in PATH" }
    $firebaseCmd = Resolve-CommandPath "firebase"
    if (-not $firebaseCmd) { throw "Firebase CLI executable not found in PATH" }
    Test-Version -Cmd $nodeCmd -Args "--version" -Name "Node.js" -MinVer "22"
    Test-Version -Cmd $npmCmd -Args "--version" -Name "npm" -MinVer "10"
    Test-Version -Cmd $firebaseCmd -Args "--version" -Name "Firebase CLI" -MinVer "13"
    # Java version parsing is different (output goes to stderr)
    try {
        $javaOut = & java -version 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Command failed" }
        # Java version output format: "openjdk version "11.0.x" 2023-01-01"
        $versionMatch = $javaOut -match 'version\s+"(\d+\.\d+)'
        if (-not $matches[1]) { throw "Could not parse Java version" }
        $javaMajor = [int]$matches[1]
        if ($javaMajor -lt 11) { throw "Java version $($matches[1]) is below minimum required 11" }
        Write-Host "  Java: $($matches[1]) (meets minimum 11)" -ForegroundColor Green
    } catch {
        throw "Java not found or version check failed. Required: 11+"
    }

    # 6. Check functions node_modules
    if (-not (Test-Path -LiteralPath (Join-Path -LiteralPath $FunctionsDir -ChildPath "node_modules"))) {
        throw "functions/node_modules not found. Run 'npm ci --prefix functions' manually before running tests."
    }

    # 7. Disk space check
    $disk = Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DeviceID -eq "C:" }
    $freeGb = [math]::Round($disk.FreeSpace / 1GB, 2)
    Write-Host "Disk C: $freeGb GB free" -ForegroundColor Cyan
    if ($freeGb -lt 5) { throw "Insufficient disk space: ${freeGb}GB free (need 5GB+)" }

    # 8. Port availability check
    Write-Host "Checking emulator ports..."
    $prePids = Snapshot-PidsOnPorts
    $script:PreExistingPids = $prePids
    if ($prePids.Count -gt 0) {
        foreach ($procId in $prePids) {
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            $name = if ($proc) { $proc.ProcessName } else { "unknown" }
            throw "Emulator port occupied by PID $procId ($name). Stop it before running tests."
        }
    }
    Write-Host "All emulator ports free" -ForegroundColor Green

    # 9. Save original environment for restoration
    Save-OriginalEnv

    # ─────────────────────────────────────────────────────────────────────────────
    # EMULATOR MANAGEMENT — STRICT PROCESS OWNERSHIP
    # ─────────────────────────────────────────────────────────────────────────────
    function Start-Emulators {
        Write-Host "Starting Firebase emulators (Firestore:$($EmulatorPorts.Firestore), Auth:$($EmulatorPorts.Auth))..." -ForegroundColor Cyan

        $fsHost = "127.0.0.1:$($EmulatorPorts.Firestore)"
        $authHost = "127.0.0.1:$($EmulatorPorts.Auth)"
        [Environment]::SetEnvironmentVariable("FIRESTORE_EMULATOR_HOST", $fsHost, "Process")
        [Environment]::SetEnvironmentVariable("FIREBASE_AUTH_EMULATOR_HOST", $authHost, "Process")
        [Environment]::SetEnvironmentVariable("GCLOUD_PROJECT", "demo-sokohai", "Process")
        [Environment]::SetEnvironmentVariable("FIREBASE_CONFIG", '{"projectId":"demo-sokohai"}', "Process")

        $emuArgs = @("emulators:start", "--only", "firestore,auth", "--project", "demo-sokohai")

        $firebaseCmd = Resolve-CommandPath "firebase"
        if (-not $firebaseCmd) { throw "Firebase CLI executable not found in PATH" }
        $emuProcess = Start-Process -FilePath $firebaseCmd -ArgumentList $emuArgs `
            -WorkingDirectory $RepoRoot -PassThru `
            -RedirectStandardOutput (Join-Path -LiteralPath $OutputDir -ChildPath "emulator-stdout-$Timestamp.log") `
            -RedirectStandardError (Join-Path -LiteralPath $OutputDir -ChildPath "emulator-stderr-$Timestamp.log")

        if (-not $emuProcess) { throw "Failed to start firebase emulators process" }
        $script:EmulatorProcessId = $emuProcess.Id
        Write-Host "Emulator process started (PID: $($script:EmulatorProcessId))" -ForegroundColor Cyan

        # Record parent process identity for verification
        $script:EmulatorParentIdentity = Get-ProcessIdentity -ProcessId $script:EmulatorProcessId
        if (-not $script:EmulatorParentIdentity) { throw "Failed to get parent process identity" }
        $msg = "Emulator parent identity recorded: PID=$($script:EmulatorParentIdentity.Pid), Name=$($script:EmulatorParentIdentity.Name), Path=$($script:EmulatorParentIdentity.Path)"
        Write-Host $msg -ForegroundColor Cyan

        # Poll for child processes instead of fixed sleep
        Write-Host "Discovering child processes..." -ForegroundColor Cyan
        $childPids = @()
        $maxWait = 15  # seconds
        $interval = 1  # second
        $elapsed = 0
        while ($elapsed -lt $maxWait) {
            $found = Get-ProcessTree -ParentPid $script:EmulatorProcessId
            if ($found.Count -gt 0) {
                $script:EmulatorChildPids = $found
                Write-Host "Discovered $($found.Count) child process(es)" -ForegroundColor Cyan
                break
            }
            Start-Sleep -Seconds 1
            $elapsed += 1
        }
        if ($script:EmulatorChildPids.Count -eq 0) {
            Write-Host "WARNING: No child processes discovered within timeout, continuing anyway" -ForegroundColor Yellow
        } else {
            Write-Host "Tracked emulator process tree: $($script:EmulatorChildPids.Count) child process(es)" -ForegroundColor Cyan
            # Record child identities for verification
            $script:EmulatorChildIdentities = @{}
            foreach ($childPid in $script:EmulatorChildPids) {
                $identity = Get-ProcessIdentity -ProcessId $childPid
                if ($identity) {
                    $script:EmulatorChildIdentities[$childPid] = $identity
                    $msg = "  Child: PID=$($identity.Pid), Name=$($identity.Name), Path=$($identity.Path)"
                    Write-Host $msg -ForegroundColor Cyan
                } else {
                    Write-Host "WARNING: Could not get identity for child PID $childPid" -ForegroundColor Yellow
                }
            }
        }

        # Wait for health checks using emulator-specific endpoints
        $healthy = $false
        for ($i = 0; $i -lt 30; $i++) {
            $fsOk = $false; $authOk = $false
            try {
                $fsResp = Invoke-WebRequest -Uri "http://127.0.0.1:$($EmulatorPorts.Firestore)" -UseBasicParsing -ErrorAction SilentlyContinue -TimeoutSec 2
                $fsOk = $fsResp.StatusCode -eq 200
                $authResp = Invoke-WebRequest -Uri "http://127.0.0.1:$($EmulatorPorts.Auth)" -UseBasicParsing -ErrorAction SilentlyContinue -TimeoutSec 2
                $authOk = $authResp.StatusCode -eq 200
            } catch { }
            if ($fsOk -and $authOk) { $healthy = $true; break }
            Start-Sleep -Seconds 2
        }
        if (-not $healthy) {
            Stop-Emulators
            throw "Emulators failed to become healthy within 60 seconds"
        }
        Write-Host "Emulators healthy" -ForegroundColor Green
    }

    function Stop-Emulators {
        # STRICT: Only stop processes we verifiably own
        $killed = @()

        # 1. Kill tracked child processes first (reverse order for clean shutdown)
        for ($i = $script:EmulatorChildPids.Count - 1; $i -ge 0; $i--) {
            $procId = $script:EmulatorChildPids[$i]
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            if ($proc) {
                # Verify process identity before termination using stored snapshot
                $expectedIdentity = $script:EmulatorChildIdentities[$procId]
                if (-not $expectedIdentity) {
                    Write-Host "WARNING: No stored identity for child PID $procId, skipping termination" -ForegroundColor Yellow
                    continue
                }
                if (-not (Verify-ProcessIdentity -ProcessId $procId -ExpectedIdentity $expectedIdentity)) {
                    Write-Host "WARNING: Process identity mismatch for child PID $procId, skipping termination" -ForegroundColor Yellow
                    continue
                }
                try { Stop-Process -Id $procId -Force -ErrorAction Stop; $killed += $procId }
                catch { Write-Host "Could not kill child PID $procId" -ForegroundColor Yellow }
            }
        }

        # 2. Kill parent emulator process
        if ($script:EmulatorProcessId) {
            $proc = Get-Process -Id $script:EmulatorProcessId -ErrorAction SilentlyContinue
            if ($proc) {
                # Verify parent identity before termination
                if (-not (Verify-ProcessIdentity -ProcessId $script:EmulatorProcessId -ExpectedIdentity $script:EmulatorParentIdentity)) {
                    Write-Host "WARNING: Parent emulator process identity mismatch, skipping termination" -ForegroundColor Yellow
                } else {
                    try { Stop-Process -Id $script:EmulatorProcessId -Force -ErrorAction Stop; $killed += $script:EmulatorProcessId }
                    catch { Write-Host "Could not kill emulator parent PID $($script:EmulatorProcessId)" -ForegroundColor Yellow }
                }
            }
        }

        # 3. Re-discover any orphaned child processes that may have started after our snapshot
        # (defense against orphaned processes if parent died and children reparented)
        # HIGH-002: Cross-reference with stored child identities to prevent PID reuse false positives
        # IMPROVED: Also check by executable path and command line, not just parent PID
        $recheckChildren = @()
        try {
            $allProcs = Get-CimInstance Win32_Process -ErrorAction Stop
            $potentialOrphans = $allProcs | Where-Object {
                ($_.ParentProcessId -eq $script:EmulatorProcessId -or
                 ($script:EmulatorChildIdentities.Values | ForEach-Object { $_.Path } | Where-Object { $_ -eq $_.Path })) `
                 -and $_.ProcessId -notin $script:EmulatorChildPids -and $_.ProcessId -notin $killed
            }
            foreach ($orphan in $potentialOrphans) {
                # Verify this orphan matches one of our expected child identities
                $expectedIdentity = $script:EmulatorChildIdentities[$orphan.ProcessId]
                if (-not $expectedIdentity) {
                    # No stored identity for this PID - could be PID reuse, verify by executable path
                    $orphanIdentity = Get-ProcessIdentity -ProcessId $orphan.ProcessId
                    if ($orphanIdentity -and $orphanIdentity.Path) {
                        # Check if path matches any of our known emulator child paths
                        $knownPaths = $script:EmulatorChildIdentities.Values | ForEach-Object { $_.Path } | Where-Object { $_ }
                        $pathMatches = $knownPaths | Where-Object { $_ -eq $orphanIdentity.Path }
                        if (-not $pathMatches) {
                            $msg = "WARNING: Orphan PID $($orphan.ProcessId) has unknown executable path ($($orphanIdentity.Path)), skipping"
                            Write-Host $msg -ForegroundColor Yellow
                            continue
                        }
                    } else {
                        $msg = "WARNING: Could not verify identity of orphan PID $($orphan.ProcessId), skipping"
                        Write-Host $msg -ForegroundColor Yellow
                        continue
                    }
                }
                $recheckChildren += $orphan.ProcessId
            }
            if ($recheckChildren.Count -gt 0) {
                Write-Host "Discovered $($recheckChildren.Count) orphaned child process(es) during cleanup" -ForegroundColor Yellow
                foreach ($orphanPid in $recheckChildren) {
                    $proc = Get-Process -Id $orphanPid -ErrorAction SilentlyContinue
                    if ($proc) {
                        # Final identity verification before termination
                        $expectedIdentity = $script:EmulatorChildIdentities[$orphanPid]
                        if ($expectedIdentity -and -not (Verify-ProcessIdentity -ProcessId $orphanPid -ExpectedIdentity $expectedIdentity)) {
                            $msg = "WARNING: Orphan PID $orphanPid identity mismatch, skipping termination"
                            Write-Host $msg -ForegroundColor Yellow
                            continue
                        }
                        try { Stop-Process -Id $orphanPid -Force -ErrorAction Stop; $killed += $orphanPid }
                        catch { Write-Host "Could not kill orphaned child PID $orphanPid" -ForegroundColor Yellow }
                    }
                }
            }
        } catch { }

        # 4. NEVER kill pre-existing processes on emulator ports
        $postPids = Snapshot-PidsOnPorts
        $leftover = $postPids | Where-Object { $_ -notin $script:PreExistingPids -and $_ -notin $killed }
        if ($leftover.Count -gt 0) {
            Write-Host "WARNING: Processes still on emulator ports after cleanup (not ours, left untouched):" -ForegroundColor Yellow
            foreach ($procId in $leftover) {
                $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
                Write-Host "  PID $procId ($($p.ProcessName))" -ForegroundColor Yellow
            }
        }

        $script:EmulatorProcessId = $null
        $script:EmulatorChildPids = @()
        $script:EmulatorChildIdentities = @{}
        $script:EmulatorParentIdentity = $null
        Write-Host "Emulator cleanup complete" -ForegroundColor Cyan
    }

    # ─────────────────────────────────────────────────────────────────────────────
    # TEST EXECUTION
    # ─────────────────────────────────────────────────────────────────────────────
    function Run-TestSuite {
        param(
            [string]$Name,
            [string]$RelativePath,
            [bool]$RequiresEmulator,
            [string]$Stage,
            [hashtable]$EnvVars
        )

        $startTime = Get-Date
        $fullPath = Join-Path -LiteralPath $RepoRoot -ChildPath $RelativePath
        $suiteLog = Join-Path -LiteralPath $OutputDir -ChildPath "$Name-$Timestamp.log"
        $suiteErrLog = Join-Path -LiteralPath $OutputDir -ChildPath "$Name-$Timestamp.err.log"

        $result = @{
            Name           = $Name
            Stage          = $Stage
            Path           = $RelativePath
            RequiresEmulator = $RequiresEmulator
            StartTime      = $startTime.ToString("o")
            ExitCode       = $null
            Passed         = $false
            StdOut         = ""
            StdErr         = ""
            Error          = $null
            DurationMs     = 0
        }

        Write-Host "========================================================================"
        Write-Host "Running: $Name [$Stage] ($RelativePath)" -ForegroundColor Cyan

        if (-not (Test-Path -LiteralPath $fullPath)) {
            $result.Error = "Test file not found: $fullPath"
            $result.ExitCode = -1
            return $result
        }

        if ($RequiresEmulator -and -not $script:EmulatorProcessId) {
            $result.Error = "Emulator not running but required"
            $result.ExitCode = -1
            return $result
        }

        # Verify test file uses demo project / stubbed externals
        $content = Get-Content -LiteralPath $fullPath -Raw -ErrorAction Stop
        if ($content -match "sokonet-3b847" -and $content -notmatch "demo-sokohai") {
            # Hard block: fail the suite if production project reference found without demo-sokohai
            Write-Host "BLOCKED: Test file references production project (sokonet-3b847) without demo-sokohai reference" -ForegroundColor Red
            $result.Error = "Test suite references production project sokonet-3b847 without demo-sokohai. Hard block enforced."
            $result.ExitCode = -2
            return $result
        }

        # Check for any Firebase production endpoints
        if ($content -match "firebaseio\.com|firestore\.googleapis\.com|identitytoolkit\.googleapis\.com") {
            Write-Host "BLOCKED: Test file contains production Firebase endpoints" -ForegroundColor Red
            $result.Error = "Test suite contains production Firebase endpoints. Hard block enforced."
            $result.ExitCode = -2
            return $result
        }

        # Check for production Firebase SDK initialization
        if ($content -match "initializeApp\s*\(\s*\{[^}]*projectId\s*:\s*[\"']sokonet-3b847[\"']") {
            Write-Host "BLOCKED: Test file initializes Firebase with production project ID" -ForegroundColor Red
            $result.Error = "Test suite initializes Firebase with production project ID. Hard block enforced."
            $result.ExitCode = -2
            return $result
        }

        # Isolate environment for this suite
        Restore-OriginalEnv
        $fsHost = "127.0.0.1:$($EmulatorPorts.Firestore)"
        $authHost = "127.0.0.1:$($EmulatorPorts.Auth)"
        [Environment]::SetEnvironmentVariable("FIRESTORE_EMULATOR_HOST", $fsHost, "Process")
        [Environment]::SetEnvironmentVariable("FIREBASE_AUTH_EMULATOR_HOST", $authHost, "Process")
        [Environment]::SetEnvironmentVariable("GCLOUD_PROJECT", "demo-sokohai", "Process")
        [Environment]::SetEnvironmentVariable("FIREBASE_CONFIG", '{"projectId":"demo-sokohai"}', "Process")

        # STATIC-H1 FIX: Strict allowlist of environment variables that test suites may control.
        # Protected variables (FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST, GCLOUD_PROJECT, FIREBASE_CONFIG)
        # are NEVER overridable by suite EnvVars. Any attempt is rejected and logged.
        $protectedEnvVars = @("FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "GCLOUD_PROJECT", "FIREBASE_CONFIG")
        $allowedSuiteEnvVars = @(
            # External service configuration (stub/test values only)
            "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET",
            "CLOUDINARY_SIGNED_PRESET", "CLOUDINARY_UPLOAD_MODE", "UPLOAD_MAX_PER_HOUR",
            "PESAPAL_CONSUMER_KEY", "PESAPAL_CONSUMER_SECRET", "PESAPAL_BASE_URL",
            "SUPER_ADMIN_EMAILS", "ADMIN_EMAILS",
            # Test-specific configuration
            "NODE_ENV", "DEBUG", "LOG_LEVEL"
        )

        foreach ($kv in $EnvVars.GetEnumerator()) {
            $varName = $kv.Key
            $varValue = $kv.Value

            # Reject any attempt to override protected variables
            if ($protectedEnvVars -contains $varName) {
                Write-Host "  BLOCKED: Suite '$Name' attempted to override protected variable '$varName' — IGNORED" -ForegroundColor Red
                continue
            }

            # Only allow variables in the explicit allowlist
            if ($allowedSuiteEnvVars -notcontains $varName) {
                Write-Host "  BLOCKED: Suite '$Name' attempted to set unlisted variable '$varName' — IGNORED (not in allowlist)" -ForegroundColor Yellow
                continue
            }

            [Environment]::SetEnvironmentVariable($varName, $varValue, "Process")
        }

        try {
            # Quote path for spaces in "real sokohai"
            $proc = Start-Process -FilePath "node" -ArgumentList "`"$fullPath`"" `
                -WorkingDirectory $RepoRoot -PassThru `
                -RedirectStandardOutput $suiteLog -RedirectStandardError $suiteErrLog

            # HIGH-003: Per-suite timeout (default 120 seconds)
            $suiteTimeoutSec = 120
            $waitResult = $proc.WaitForExit($suiteTimeoutSec * 1000)
            if (-not $waitResult) {
                # Timeout - kill the process and mark as failed
                Write-Host "  TIMEOUT: $Name exceeded $suiteTimeoutSec seconds, terminating" -ForegroundColor Red
                try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop }
                catch { Write-Host "  Could not kill timed-out process PID $($proc.Id)" -ForegroundColor Red }
                $result.ExitCode = -99  # Special timeout exit code
                $result.Error = "Test suite timed out after $suiteTimeoutSec seconds"
                $result.StdErr = Get-Content -LiteralPath $suiteErrLog -Raw -ErrorAction SilentlyContinue
                $result.Passed = $false
            } else {
                $result.ExitCode = $proc.ExitCode
                $result.StdOut = Get-Content -LiteralPath $suiteLog -Raw -ErrorAction SilentlyContinue
                $result.StdErr = Get-Content -LiteralPath $suiteErrLog -Raw -ErrorAction SilentlyContinue
                $result.Passed = ($proc.ExitCode -eq 0)

                if ($proc.ExitCode -eq 0) {
                    Write-Host "  PASS: $Name (exit 0)" -ForegroundColor Green
                } else {
                    Write-Host "  FAIL: $Name (exit $($proc.ExitCode))" -ForegroundColor Red
                    if ($result.StdErr) { Write-Host "  Stderr: $($result.StdErr.Substring(0,[Math]::Min(500,$result.StdErr.Length)))" -ForegroundColor Red }
                }
            }
        } catch {
            $result.ExitCode = -1
            $result.Error = $_.Exception.Message
            $result.StdErr = $_.ToString()
            Write-Host "  EXCEPTION: $Name -- $($_.Exception.Message)" -ForegroundColor Red
        } finally {
            $result.EndTime = (Get-Date).ToString("o")
            $result.DurationMs = ((Get-Date) - $startTime).TotalMilliseconds
            Restore-OriginalEnv
        }

        return $result
    }

    # ─────────────────────────────────────────────────────────────────────────────
    # MAIN EXECUTION FLOW
    # ─────────────────────────────────────────────────────────────────────────────
    # Start emulators once
    Start-Emulators

    # Run all test suites
    foreach ($suite in $TestSuites) {
        $res = Run-TestSuite @suite
        $script:AllResults += $res
    }

    # ─────────────────────────────────────────────────────────────────────────────
    # REPORT GENERATION
    # ─────────────────────────────────────────────────────────────────────────────
    $summary = @{
        Total      = $script:AllResults.Count
        Passed     = ($script:AllResults | Where-Object { $_.Passed }).Count
        Failed     = ($script:AllResults | Where-Object { -not $_.Passed -and -not $_.Error }).Count
        Blocked    = ($script:AllResults | Where-Object { $_.Error }).Count
    }

    $report = @{
        Timestamp       = (Get-Date).ToString("o")
        Repository      = $RepoRoot
        Branch          = $currentBranch
        HeadCommit      = $headCommit
        ProductionProject = $ProductionProject
        TestProject       = "demo-sokohai"
        EmulatorPorts     = $EmulatorPorts
        Results           = $script:AllResults
        Summary           = $summary
    }

    $report | ConvertTo-Json -Depth 10 | Out-File -FilePath $script:JsonReportPath -Encoding utf8
    Write-Host "JSON report: $($script:JsonReportPath)" -ForegroundColor Cyan

    # Text report
    $sb = [System.Text.StringBuilder]::new()
    $sb.AppendLine("SOKOHAI PHASE 4B FINAL VERIFIED TEST RUNNER") | Out-Null
    $sb.AppendLine("======================================") | Out-Null
    $sb.AppendLine("") | Out-Null
    $sb.AppendLine("Timestamp: $($report.Timestamp)") | Out-Null
    $sb.AppendLine("Repository: $($report.Repository)") | Out-Null
    $sb.AppendLine("Branch: $($report.Branch)") | Out-Null
    $sb.AppendLine("HEAD: $($report.HeadCommit)") | Out-Null
    $sb.AppendLine("Production Project: $($report.ProductionProject)") | Out-Null
    $sb.AppendLine("Test Project: $($report.TestProject)") | Out-Null
    $sb.AppendLine("") | Out-Null
    $sb.AppendLine("SUMMARY") | Out-Null
    $sb.AppendLine("-------") | Out-Null
    $sb.AppendLine("Total: $($summary.Total)") | Out-Null
    $sb.AppendLine("Passed: $($summary.Passed)") | Out-Null
    $sb.AppendLine("Failed: $($summary.Failed)") | Out-Null
    $sb.AppendLine("Blocked: $($summary.Blocked)") | Out-Null
    $sb.AppendLine("") | Out-Null
    foreach ($r in $script:AllResults) {
        $status = if ($r.Passed) { "PASS" } elseif ($r.Error) { "BLOCKED" } else { "FAIL" }
        $sb.AppendLine("[$status] $($r.Name) [$($r.Stage)] (exit: $($r.ExitCode), $([math]::Round($r.DurationMs/1000,2))s)") | Out-Null
        if ($r.Error) { $sb.AppendLine("  Error: $($r.Error)") | Out-Null }
    }
    $sb.ToString() | Out-File -FilePath $script:TextReportPath -Encoding utf8
    Write-Host "Text report: $($script:TextReportPath)" -ForegroundColor Cyan

    # Final exit code
    if ($summary.Failed -gt 0 -or $summary.Blocked -gt 0) {
        Write-Host "========================================================================" -ForegroundColor Yellow
        Write-Host "SOME TESTS FAILED OR BLOCKED -- REVIEW REPORTS" -ForegroundColor Yellow
        exit 1
    } else {
        Write-Host "========================================================================" -ForegroundColor Green
        Write-Host "ALL TESTS PASSED" -ForegroundColor Green
        exit 0
    }

} catch {
    Write-Host "FATAL ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host $_.ScriptStackTrace -ForegroundColor Red
    # Save partial report
    if ($script:AllResults) {
        $partial = @{
            Timestamp       = (Get-Date).ToString("o")
            Repository      = $RepoRoot
            Branch          = $currentBranch
            HeadCommit      = $headCommit
            Error           = $_.Exception.Message
            Results         = $script:AllResults
        }
        $partial | ConvertTo-Json -Depth 10 | Out-File -FilePath $script:JsonReportPath -Encoding utf8
    }
    exit 1
} finally {
    Write-Host "Cleaning up emulators..." -ForegroundColor Cyan
    Stop-Emulators
    Restore-OriginalEnv
    Write-Host "Test runner finished" -ForegroundColor Cyan
}

# ─────────────────────────────────────────────────────────────────────────────
# SUPPORTING FUNCTIONS (DEFINED BEFORE USE)
# ─────────────────────────────────────────────────────────────────────────────
function Test-PathOrFail {
    param([string]$Path, [string]$Description)
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "[$Description] Path not found: $Path"
    }
}

function Get-ProcessTree {
    param([int]$ParentPid)
    $children = @()
    try {
        $allProcs = Get-CimInstance Win32_Process -ErrorAction Stop
        $directChildren = $allProcs | Where-Object { $_.ParentProcessId -eq $ParentPid }
        foreach ($child in $directChildren) {
            $children += $child.ProcessId
            $children += Get-ProcessTree -ParentPid $child.ProcessId
        }
    } catch { }
    return $children
}

function Get-PidsOnPort {
    param([int]$Port)
    try {
        $connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
        $pids = @()
        foreach ($conn in $connections) {
            if ($conn.OwningProcess -and $conn.OwningProcess -gt 0) {
                $pids += $conn.OwningProcess
            }
        }
        return $pids | Select-Object -Unique
    } catch { return @() }
}