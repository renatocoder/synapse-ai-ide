<#
.SYNOPSIS
  Synapse AI IDE -> Claude Code handoff helper (Windows PowerShell 5.1 compatible).

.DESCRIPTION
  Runs from the Synapse AI IDE project root, validates that claude.exe and CLAUDE.md
  are present, and then:
    -Mode resume    Resume the named session "synapse-ai-ide" (falls back to a new
                    interactive session with that name if it does not exist yet).
    -Mode dispatch  Send a one-shot prompt (-p) to the named session and print JSON.
    -Mode status    Print Claude Code version and recent sessions from ~/.claude/projects.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\handoff-claude.ps1 -Mode status
  powershell -ExecutionPolicy Bypass -File scripts\handoff-claude.ps1 -Mode dispatch -Prompt "Summarize CLAUDE.md"
  powershell -ExecutionPolicy Bypass -File scripts\handoff-claude.ps1 -Mode resume
#>
[CmdletBinding()]
param(
    [ValidateSet('resume', 'dispatch', 'status')]
    [string]$Mode = 'status',

    [string]$Prompt,

    [string]$SessionName = 'synapse-ai-ide',

    [int]$MaxSessions = 10
)

$ErrorActionPreference = 'Stop'

# --- UTF-8 for native pipes / console (PS 5.1 defaults to ASCII for $OutputEncoding) ---
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = $utf8NoBom
try { [Console]::OutputEncoding = $utf8NoBom } catch { }

function Write-Info([string]$msg) { Write-Host "[handoff] $msg" -ForegroundColor Cyan }
function Write-Warn([string]$msg) { Write-Host "[handoff] $msg" -ForegroundColor Yellow }
function Fail([string]$msg, [int]$code = 1) {
    Write-Host "[handoff] ERROR: $msg" -ForegroundColor Red
    exit $code
}

# --- 1. Project root ---
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $projectRoot
Write-Info "Project root: $projectRoot"

# --- 2. Locate claude.exe ---
function Find-ClaudeBinary {
    if ($env:CLAUDE_BINARY_PATH -and (Test-Path -LiteralPath $env:CLAUDE_BINARY_PATH)) {
        return (Resolve-Path -LiteralPath $env:CLAUDE_BINARY_PATH).Path
    }
    $cmd = Get-Command 'claude.exe', 'claude' -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        (Join-Path $env:USERPROFILE '.local\bin\claude.exe'),
        (Join-Path $env:USERPROFILE 'AppData\Local\Programs\claude\claude.exe'),
        (Join-Path $env:APPDATA 'npm\claude.cmd')
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    return $null
}

$claude = Find-ClaudeBinary
if (-not $claude) {
    Fail "claude.exe not found in PATH or $env:USERPROFILE\.local\bin\claude.exe. Install Claude Code first."
}
Write-Info "Claude binary: $claude"

# --- 3. CLAUDE.md ---
$claudeMd = Join-Path $projectRoot 'CLAUDE.md'
if (-not (Test-Path -LiteralPath $claudeMd)) {
    Fail "CLAUDE.md not found at $claudeMd"
}
$mdText = [System.IO.File]::ReadAllText($claudeMd)
if ($mdText -notmatch '<!-- SYNAPSE_BRAIN_START -->' -or $mdText -notmatch '<!-- SYNAPSE_BRAIN_END -->') {
    Write-Warn 'CLAUDE.md is missing SYNAPSE_BRAIN markers (Brain sync may not work).'
}
Write-Info "CLAUDE.md: OK"

# --- Avoid nested-session guard when launched from inside Claude Code / Synapse ---
Remove-Item Env:CLAUDECODE -ErrorAction SilentlyContinue
Remove-Item Env:CLAUDE_CODE_ENTRYPOINT -ErrorAction SilentlyContinue

function Invoke-ClaudeCapture([string[]]$CliArgs, [string]$StdInText = $null) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        if ($null -ne $StdInText) {
            $raw = $StdInText | & $claude @CliArgs 2>&1
        } else {
            $raw = & $claude @CliArgs 2>&1
        }
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
    $stdoutLines = New-Object System.Collections.Generic.List[string]
    $stderrLines = New-Object System.Collections.Generic.List[string]
    foreach ($item in @($raw)) {
        if ($null -eq $item) { continue }
        if ($item -is [System.Management.Automation.ErrorRecord]) {
            $stderrLines.Add($item.ToString())
        } else {
            $stdoutLines.Add([string]$item)
        }
    }
    return [pscustomobject]@{
        ExitCode = $exitCode
        Stdout   = ($stdoutLines -join "`n").Trim()
        Stderr   = ($stderrLines -join "`n").Trim()
    }
}

function Get-ClaudeVersion {
    try {
        $res = Invoke-ClaudeCapture -CliArgs @('--version')
        if ($res.Stdout) { return $res.Stdout }
        if ($res.Stderr) { return $res.Stderr }
        return "unknown (exit $($res.ExitCode))"
    } catch {
        return "unknown ($($_.Exception.Message))"
    }
}

function Get-RecentSessions([int]$limit) {
    $projectsDir = Join-Path $env:USERPROFILE '.claude\projects'
    if (-not (Test-Path -LiteralPath $projectsDir)) { return @() }
    $files = Get-ChildItem -LiteralPath $projectsDir -Directory -ErrorAction SilentlyContinue |
        ForEach-Object {
            Get-ChildItem -LiteralPath $_.FullName -Filter '*.jsonl' -File -ErrorAction SilentlyContinue
        } |
        Where-Object { $_.BaseName -notlike 'agent-*' -and $_.BaseName -ne 'journal' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First $limit

    $files | ForEach-Object {
        $title = ''
        $cwd = ''
        try {
            foreach ($line in (Get-Content -LiteralPath $_.FullName -TotalCount 40 -Encoding UTF8)) {
                if (-not $line) { continue }
                $obj = $null
                try { $obj = $line | ConvertFrom-Json } catch { continue }
                if (-not $cwd -and $obj.cwd) { $cwd = [string]$obj.cwd }
                if (-not $title -and $obj.type -eq 'summary' -and $obj.summary) { $title = [string]$obj.summary }
                if (-not $title -and $obj.type -eq 'user' -and $obj.message) {
                    if ($obj.message.content -is [string]) {
                        $title = [string]$obj.message.content
                    } elseif ($obj.message.content -is [System.Array]) {
                        foreach ($blk in $obj.message.content) {
                            if ($blk.type -eq 'text' -and $blk.text) {
                                $title = [string]$blk.text
                                break
                            }
                        }
                    }
                }
                if ($title -and $cwd) { break }
            }
        } catch { }
        $proj = if ($cwd) { $cwd } else { $_.Directory.Name }
        if ($proj.Length -gt 48) { $proj = '...' + $proj.Substring($proj.Length - 45) }
        $cleanTitle = ($title -replace '\s+', ' ').Trim()
        if ($cleanTitle.Length -gt 44) { $cleanTitle = $cleanTitle.Substring(0, 41) + '...' }
        [pscustomobject]@{
            Modified  = $_.LastWriteTime.ToString('yyyy-MM-dd HH:mm')
            SessionId = $_.BaseName
            Project   = $proj
            Title     = $cleanTitle
        }
    }
}

switch ($Mode) {
    'status' {
        Write-Info "Claude version: $(Get-ClaudeVersion)"
        $sessions = @(Get-RecentSessions $MaxSessions)
        if ($sessions.Count -eq 0) {
            Write-Warn "No sessions found in $env:USERPROFILE\.claude\projects"
        } else {
            Write-Info "Recent sessions ($($sessions.Count)):"
            $sessions | Format-Table -AutoSize | Out-String -Width 160 | Write-Host
        }
        exit 0
    }

    'resume' {
        Write-Info "Resuming session '$SessionName' (interactive)..."
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & $claude --resume $SessionName
            $code = $LASTEXITCODE
            if ($code -ne 0) {
                Write-Warn "Resume failed (exit $code). Opening a new interactive session named '$SessionName'..."
                & $claude --name $SessionName
                $code = $LASTEXITCODE
            }
        } finally {
            $ErrorActionPreference = $prev
        }
        exit $code
    }

    'dispatch' {
        if ([string]::IsNullOrWhiteSpace($Prompt)) {
            Fail "-Mode dispatch requires -Prompt `"...`"" 2
        }
        Write-Info "Dispatching one-shot prompt to session '$SessionName'..."
        # Prompt is piped via stdin to avoid PS 5.1 native-argument quoting issues.
        $res = Invoke-ClaudeCapture -CliArgs @('-p', '--resume', $SessionName, '--output-format', 'json') -StdInText $Prompt
        if ($res.ExitCode -ne 0) {
            Write-Warn "No resumable session '$SessionName' (exit $($res.ExitCode)). Starting a new named session..."
            $res = Invoke-ClaudeCapture -CliArgs @('-p', '--name', $SessionName, '--output-format', 'json') -StdInText $Prompt
        }
        $code = $res.ExitCode
        if ($res.Stdout) {
            Write-Output $res.Stdout
        } elseif ($res.Stderr) {
            Write-Warn $res.Stderr
        }
        if ($res.Stdout) {
            try {
                $json = $res.Stdout | ConvertFrom-Json
                if ($json.session_id) { Write-Info "session_id: $($json.session_id)" }
                if ($json.is_error) { Write-Warn 'Claude reported is_error=true'; if ($code -eq 0) { $code = 1 } }
            } catch {
                Write-Warn 'Output was not valid JSON.'
            }
        }
        exit $code
    }
}
