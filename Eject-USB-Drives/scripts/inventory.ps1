param(
    [string]$OutputDirectory = '.verification',
    [datetime]$Since = (Get-Date).AddMinutes(-2),
    [datetime]$Until = (Get-Date)
)

$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets/eject.ps1')
$snapshot = Get-EjectSnapshot
$plans = @(New-EjectPlan $snapshot)
$decisions = foreach ($disk in $snapshot.disks) {
    $plan = $plans | Where-Object {
        $_.disk.diskNumber -eq $disk.diskNumber -or ($disk.node.ParentId -and $_.disk.node.ParentId -eq $disk.node.ParentId)
    }
    [pscustomobject]@{
        diskNumber = $disk.diskNumber
        model = $disk.model
        target = $plan.deviceId
        decision = if (-not $plan) { 'excluded' } elseif ($plan.reason) { 'skipped' } else { $plan.kind }
        reason = if ($plan) { $plan.reason } elseif ($disk.isBoot -or $disk.isSystem) { 'System or boot disk.' } else { 'Outside USB scope.' }
    }
}
$filter = "PNPClass='Keyboard' OR Name LIKE '%AV Adapter%' OR Service='USBHUB3' OR Service='RTSUER'"
$peripherals = foreach ($device in (Get-CimInstance Win32_PnPEntity -Filter $filter)) {
    $id = $device.PNPDeviceID
    $state = [ordered]@{ name = $device.Name; id = $id; status = $device.Status }
    try {
        $state.parent = [USBEjector]::Parent($id)
        $state.started = [USBEjector]::Started($id)
        $state.lastArrival = [USBEjector]::LastChange($id, $true)
        $state.lastRemoval = [USBEjector]::LastChange($id, $false)
    } catch { $state.error = $_.Exception.Message }
    [pscustomobject]$state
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
    inventory = $snapshot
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
