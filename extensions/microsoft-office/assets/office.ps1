# Raycast reads this output as UTF-8; Windows PowerShell writes the OEM code page by default.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$basePath = "HKCU:\Software\Microsoft\Office"

$groups = @{}

$appPaths = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\POWERPNT.EXE",
            "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\POWERPNT.EXE"

$pptPath = $null
foreach ($k in $appPaths) {
    if (Test-Path $k) {
        $pptPath = (Get-ItemProperty -Path $k -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
        break
    }
}

$appPaths = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\Winword.exe",
            "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\Winword.exe"

$wordPath = $null
foreach ($k in $appPaths) {
    if (Test-Path $k) {
        $wordPath = (Get-ItemProperty -Path $k -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
        break
    }
}

$appPaths = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\excel.exe",
            "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\excel.exe"

$excelPath = $null
foreach ($k in $appPaths) {
    if (Test-Path $k) {
        $excelPath = (Get-ItemProperty -Path $k -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
        break
    }
}

Get-ChildItem $basePath -Recurse -ErrorAction SilentlyContinue |
Where-Object { $_.PSChildName -eq "File MRU" } |
ForEach-Object {

    $keyPath = $_.PSPath

    # Work (ADAL_) and personal (LiveId_) accounts sit under User MRU; without sign-in there is no User MRU
    if ($keyPath -match 'Office\\([^\\]+)\\([^\\]+)\\(?:User MRU\\([^\\]+)\\)?File MRU$') {
        $officeVersion = $matches[1]
        $application   = $matches[2]
        $account       = if ($matches[3]) { $matches[3] } else { "Local" }
    } else {
        return
    }

    if (-not $groups.ContainsKey($account)) {
        $groups[$account] = [ordered]@{
            OfficeVersion = $officeVersion
            Application   = $application
            Folders       = @()
            Files         = @()
            PPTPath       = $pptPath
            WORDPath      = $wordPath
            EXCELPath     = $excelPath
        }
    }

    $values = Get-ItemProperty $keyPath

    foreach ($prop in $values.PSObject.Properties) {

        if ($prop.Name -match "^PS") { continue }

        # Folder entries
        if ($prop.Name -like "FOLDERID_*") {
            $groups[$account].Folders += [PSCustomObject]@{
                Name     = $prop.Name
                Path     = $prop.Value
            }
            continue
        }

        # File MRU entries
        if ($prop.Value -match '^\[F[0-9A-F]+\]\[T([0-9A-F]+)\]\[O[0-9A-F]+\]\*(.+)$') {

            $hexTime = $matches[1]
            $file    = $matches[2]

            try {
                $fileTime = [Int64]::Parse($hexTime, [System.Globalization.NumberStyles]::HexNumber)
                $timestamp = [DateTime]::FromFileTimeUtc($fileTime)
            } catch {
                $timestamp = $null
            }

            $groups[$account].Files += [PSCustomObject]@{
                ItemName     = $prop.Name
                FilePath     = $file
                TimestampUTC = $timestamp
                RawValue     = $prop.Value
            }
        }
    }
}

# Convert grouped structure to JSON
$groups | ConvertTo-Json -Depth 6
