param(
    [Parameter(Mandatory = $true)][string] $Binary,
    [Parameter(Mandatory = $true)][string] $Alias,
    [string] $Agy = '',
    [Parameter(Mandatory = $true)][string] $StateDir
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not (Test-Path -LiteralPath $StateDir)) { New-Item -ItemType Directory -Force -Path $StateDir | Out-Null }

$sessionPath = Join-Path $StateDir 'session.json'
$codePath = Join-Path $StateDir 'code.txt'
$pidPath = Join-Path $StateDir 'helper.pid'
$cancelPath = Join-Path $StateDir 'cancel.flag'
Remove-Item -LiteralPath $codePath -Force -ErrorAction SilentlyContinue

# Only one sign-in may be live: an old helper would race the new one for
# code.txt and hand a fresh code to a dead PKCE session, which fails silently.
if (Test-Path -LiteralPath $pidPath) {
    $oldPid = 0
    try { $oldPid = [int](Get-Content -LiteralPath $pidPath -Raw).Trim() } catch { }
    if ($oldPid -gt 0 -and $oldPid -ne $PID) {
        try {
            Get-CimInstance Win32_Process -Filter "ParentProcessId=$oldPid" -ErrorAction SilentlyContinue |
                ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        } catch { }
        try { Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue } catch { }
    }
}
[IO.File]::WriteAllText($pidPath, "$PID", (New-Object Text.UTF8Encoding($false)))
$script:codeSent = $false

# Google authorization codes live ~10 minutes and the flow must stay quick, so
# the whole sign-in is cut off after 5 minutes and the user starts over.
$deadline = (Get-Date).AddMinutes(5)
$expiresAt = $deadline.ToString('o')

function Write-Session {
    param([string] $Status, [string] $Url, [string] $Message)
    $payload = [ordered]@{
        status = $Status
        url = $Url
        message = $Message
        expires_at = $expiresAt
        code_sent = [bool]$script:codeSent
        updatedAt = (Get-Date).ToString('o')
    }
    $json = $payload | ConvertTo-Json -Compress
    $temp = "$sessionPath.tmp"
    [IO.File]::WriteAllText($temp, $json, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $sessionPath -Force
}

Write-Session 'starting' '' ''

$arguments = 'login --no-browser --alias "' + $Alias + '"'
if (-not [string]::IsNullOrWhiteSpace($Agy)) { $arguments += ' --agy "' + $Agy + '"' }

$startInfo = New-Object Diagnostics.ProcessStartInfo
$startInfo.FileName = $Binary
$startInfo.Arguments = $arguments
$startInfo.UseShellExecute = $false
$startInfo.CreateNoWindow = $true
$startInfo.RedirectStandardInput = $true
$startInfo.RedirectStandardOutput = $true
$startInfo.RedirectStandardError = $true
$startInfo.StandardOutputEncoding = [Text.Encoding]::UTF8
$startInfo.StandardErrorEncoding = [Text.Encoding]::UTF8

$process = New-Object Diagnostics.Process
$process.StartInfo = $startInfo
$null = $process.Start()

$output = New-Object Text.StringBuilder
$url = ''
$codeSent = $false
$readTask = $process.StandardOutput.ReadLineAsync()
$errorTask = $process.StandardError.ReadLineAsync()

while (-not $process.HasExited -and (Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $cancelPath) {
        try { $process.Kill() } catch { }
        try { $null = $process.WaitForExit(2000) } catch { }
        Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
        exit 0
    }
    while ($readTask.IsCompleted) {
        $line = $readTask.Result
        if ($null -eq $line) { break }
        [void]$output.AppendLine($line)
        if ([string]::IsNullOrWhiteSpace($url) -and $line -match 'https://accounts\.google\.com/\S+') {
            $url = $Matches[0]
            Write-Session 'waiting' $url 'Approve access in the browser, then paste the code.'
            try { Start-Process $url | Out-Null } catch { }
        }
        $readTask = $process.StandardOutput.ReadLineAsync()
    }
    while ($errorTask.IsCompleted) {
        $line = $errorTask.Result
        if ($null -eq $line) { break }
        [void]$output.AppendLine($line)
        $errorTask = $process.StandardError.ReadLineAsync()
    }

    if (-not $codeSent -and (Test-Path -LiteralPath $codePath)) {
        $code = ''
        try { $code = ([IO.File]::ReadAllText($codePath)).Trim() } catch { }
        Remove-Item -LiteralPath $codePath -Force -ErrorAction SilentlyContinue
        if (-not [string]::IsNullOrWhiteSpace($code)) {
            try {
                $process.StandardInput.WriteLine($code)
                $process.StandardInput.Flush()
                $codeSent = $true
                $script:codeSent = $true
                Write-Session 'verifying' $url 'Checking the authorization code.'
            } catch { }
        }
    }

    Start-Sleep -Milliseconds 200
}

if (-not $process.HasExited) {
    try { $process.Kill() } catch { }
}
$null = $process.WaitForExit(2000)

if (Test-Path -LiteralPath $cancelPath) {
    Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
    exit 0
}

if ((Get-Date) -ge $deadline -and -not $codeSent) {
    Write-Session 'error' $url 'The sign-in link expired after 5 minutes. Start over to get a fresh one.'
    exit 1
}

$status = 'error'
try { if ($process.ExitCode -eq 0) { $status = 'ok' } } catch { }
Write-Session $status $url ($output.ToString())
