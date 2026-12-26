param(
    [string]$OutputDirectory = '.verification',
    [datetime]$Since = (Get-Date).AddMinutes(-2),
    [datetime]$Until = (Get-Date)
)

$ErrorActionPreference = 'Stop'
$namespace = 'root/Microsoft/Windows/Storage'
$drives = @(Get-CimInstance Win32_DiskDrive)
$storage = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Disk)
$partitions = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Partition)
if (-not $drives.Count -or -not $storage.Count) { throw 'Disk inventory unavailable.' }

$disks = foreach ($drive in $drives) {
    $id = [string]$drive.PNPDeviceID
    $disk = @($storage | Where-Object Number -eq $drive.Index | Select-Object -First 1)
    $parts = @($partitions | Where-Object DiskNumber -eq $drive.Index)
    $volumes = @($parts.AccessPaths | Where-Object { $_ -match '^\\\\\?\\Volume\{[0-9a-f-]{36}\}\\$' })
    $mappingError = if (-not $disk -or -not $id) { 'Could not identify the drive.' } else { $null }
    [pscustomobject]@{
        diskNumber = [int]$drive.Index
        instanceId = $id
        model = [string]$drive.Model
        mediaType = [string]$drive.MediaType
        busType = if ($disk) { [int]$disk.BusType } else { 0 }
        isBoot = if ($disk) { [bool]$disk.IsBoot } else { $false }
        isSystem = if ($disk) { [bool]$disk.IsSystem } else { $false }
        protectedPartition = @($parts | Where-Object { $_.IsBoot -or $_.IsSystem }).Count -gt 0
        partitionCount = if ($disk) { [int]$disk.NumberOfPartitions } else { 0 }
        volumes = $volumes
        mappingError = $mappingError
    }
}

foreach ($disk in $storage) {
    if ($disk.BusType -eq 7 -and $disk.Number -notin $drives.Index) {
        $disks = @($disks) + [pscustomobject]@{
            diskNumber = [int]$disk.Number
            instanceId = ''
            model = [string]$disk.FriendlyName
            mediaType = ''
            busType = 7
            isBoot = [bool]$disk.IsBoot
            isSystem = [bool]$disk.IsSystem
            protectedPartition = $false
            partitionCount = [int]$disk.NumberOfPartitions
            volumes = @()
            mappingError = 'Device ID unavailable.'
        }
    }
}

$disks = @($disks | Sort-Object diskNumber)
$decisions = foreach ($disk in $disks) {
    $candidate = $disk.busType -eq 7 -or $disk.busType -eq 12
    [pscustomobject]@{
        diskNumber = $disk.diskNumber
        model = $disk.model
        decision = if (-not $candidate) { 'excluded' } elseif ($disk.mappingError -or $disk.isBoot -or $disk.isSystem -or $disk.protectedPartition) { 'skipped' } else { 'candidate' }
        reason = if ($disk.mappingError) { $disk.mappingError } elseif ($disk.isBoot -or $disk.isSystem -or $disk.protectedPartition) { 'System or boot disk.' } elseif (-not $candidate) { 'Outside USB scope.' } else { $null }
    }
}

$filter = "PNPClass='Keyboard' OR Name LIKE '%AV Adapter%' OR Service='USBHUB3' OR Service='RTSUER'"
$peripherals = foreach ($device in (Get-CimInstance Win32_PnPEntity -Filter $filter)) {
    [pscustomobject]@{
        name = $device.Name
        id = $device.PNPDeviceID
        status = $device.Status
        service = $device.Service
        class = $device.PNPClass
    }
}

$logs = @(
    'Microsoft-Windows-Partition/Diagnostic'
    'Microsoft-Windows-Kernel-PnP/Configuration'
    'Microsoft-Windows-Kernel-PnP/Device Management'
    'Microsoft-Windows-Storage-ClassPnP/Operational'
    'System'
)
$fields = 'ParentId','DiskNumber','Capacity','BusType','Model','SerialNumber','DeviceInstanceId','DeviceId','InstanceId','DeviceName','Problem','Status'
$channels = foreach ($log in $logs) {
    $query = @{ LogName = $log; StartTime = $Since; EndTime = $Until }
    if ($log -eq 'System') { $query.ProviderName = 'Microsoft-Windows-Kernel-PnP' }
    $problem = $null
    $events = try {
        if (-not (Get-WinEvent -ListLog $log).IsEnabled) { throw 'Channel disabled.' }
        foreach ($entry in (Get-WinEvent -FilterHashtable $query)) {
            $values = [ordered]@{}
            foreach ($field in ([xml]$entry.ToXml()).Event.EventData.Data) {
                if ($field.Name -in $fields) { $values[$field.Name] = $field.'#text' }
            }
            [pscustomobject]@{
                time = $entry.TimeCreated.ToUniversalTime().ToString('o')
                id = $entry.Id
                recordId = $entry.RecordId
                data = $values
            }
        }
    } catch {
        if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound*') { $problem = $_.Exception.Message }
    }
    [pscustomobject]@{ log = $log; error = $problem; events = @($events | Where-Object { $_ }) }
}

$report = [pscustomobject]@{
    inventory = [pscustomobject]@{ capturedAt = [DateTimeOffset]::Now.ToString('o'); disks = $disks }
    decisions = @($decisions)
    peripherals = @($peripherals)
    since = $Since.ToUniversalTime().ToString('o')
    until = $Until.ToUniversalTime().ToString('o')
    channels = @($channels)
}
$directory = Join-Path ([IO.Path]::GetFullPath($OutputDirectory)) (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$report | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $directory 'inventory.json') -Encoding utf8
$decisions | Format-Table -AutoSize
Write-Output $directory
