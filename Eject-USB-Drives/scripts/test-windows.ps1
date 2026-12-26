$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets/eject.ps1')

function New-TestDisk([int]$Number) {
    $id = "USBSTOR\Disk$Number"
    [pscustomobject]@{
        diskNumber = $Number
        instanceId = $id
        model = 'USB Flash Drive'
        busType = 7
        mediaType = 'Removable Media'
        isBoot = $false
        isSystem = $false
        protectedPartition = $false
        partitionCount = 1
        volumes = @("Volume$Number")
        mappingError = $null
        node = [pscustomobject]@{
            ParentId = "USB\VID_0001&PID_0002\Disk$Number"
            Service = 'USBSTOR'
            ClassName = 'USB'
            External = $true
            Removable = $true
            Children = @($id)
            OtherRelations = $false
            Product = 'Flash Drive'
            Description = 'USB Mass Storage Device'
        }
    }
}

function Test-Batch {
    param($Name, $Disks, $Expected, $Targets, $Deny = $null, $ObservedDisks = $null, $Replacement = $null)
    $snapshot = [pscustomobject]@{ disks = @($Disks) }
    $calls = [System.Collections.Generic.List[string]]::new()
    $state = @{ reads = 0 }
    $providers = @{
        SnapshotProvider = {
            $state.reads++
            if ($state.reads -gt 1 -and $Replacement) { return [pscustomobject]@{ disks = @($Replacement) } }
            $snapshot
        }
        RequestProvider = {
            param($plan)
            $calls.Add("$($plan.kind) $($plan.deviceId)")
            if ($plan.deviceId -eq $Deny) { return @{ requestCode = 23; vetoType = 5 } }
            @{ requestCode = 0; vetoType = $null }
        }
        ObservationDelayMilliseconds = 0
    }
    if ($null -ne $ObservedDisks) {
        function Get-CimInstance { $ObservedDisks }
    } else {
        $providers.RemovedProvider = { $true }
    }
    $report = Invoke-EjectBatch @providers
    $outcomes = @($report.results | ForEach-Object {
        if ($_.outcome -eq 'request-accepted') { $_.completion } else { $_.outcome }
    })
    $status = if ($Expected.Count) { 'completed' } else { 'no-target' }
    if ($report.status -ne $status -or ($outcomes -join ',') -ne ($Expected -join ',') -or ($calls -join ',') -ne ($Targets -join ',')) {
        throw "$Name failed. Calls $calls. Report $($report | ConvertTo-Json -Depth 5 -Compress)"
    }
    [pscustomobject]@{ scenario = $Name; status = $report.status; outcomes = $outcomes; requests = @($calls) }
}

$internal = New-TestDisk 0
$internal.busType = 17
$internal.node = $null
$internal.isSystem = $true
$ssd = New-TestDisk 1
$ssd.model = 'External SSD'
$ssd.mediaType = 'Fixed hard disk media'
$ssd.volumes = @('Volume-E', 'Volume-F')
$ssd.partitionCount = 2
$ssd.node.Service = 'UASPStor'
$ssd.node.ClassName = 'SCSIAdapter'
$ssd.node.Product = 'USB SSD'
$ssd.instanceId = 'SCSI\Disk1'
$ssd.node.Children = @($ssd.instanceId)
$dock = @{ children = @($ssd.node.ParentId, 'HID\Keyboard') }
$first = "device $($dock.children[0])"
$usb = New-TestDisk 2
$second = "device $($usb.node.ParentId)"
$shared = New-TestDisk 3
$shared.node.Children += 'HID\Keyboard'
$boot = New-TestDisk 4
$boot.isBoot = $true
$system = New-TestDisk 5
$system.isSystem = $true
$unknown = New-TestDisk 6
$unknown.isSystem = $null
$sd = New-TestDisk 7
$sd.model = 'SDXC'
$sd.node.Product = 'SD Card Reader'
$sd.node.External = $false
$sd.node.Removable = $false
$generic = New-TestDisk 8
$generic.model = 'USB Storage'
$generic.node.Product = 'Generic disk'
$changed = New-TestDisk 2
$changed.node.OtherRelations = $true
$repartitioned = New-TestDisk 2
$repartitioned.partitionCount = 2
$present = [pscustomobject]@{ Index = $usb.diskNumber; PNPDeviceID = $usb.instanceId }
$unidentified = [pscustomobject]@{ Index = $usb.diskNumber; PNPDeviceID = $null }
$other = New-TestDisk 9
$other.node.ParentId = $usb.node.ParentId
$missing = New-TestDisk 10
$missing.node = $null
$missing.mappingError = 'Could not check device connections.'
$reader = New-TestDisk 11
$reader.model = 'Generic Storage'
$reader.node.Product = 'SD Card Reader'
$hub = New-TestDisk 12
$hub.model = 'SDXC'
$hub.node.Service = 'USBHUB3'
$hiksemi = New-TestDisk 13
$hiksemi.model = 'HIKSEMI USB Device'
$hiksemi.node.Product = 'HIKSEMI'
$hiksemi.node.ParentId = 'USB\VID_346D&PID_5678\Test'
$hdd = New-TestDisk 14
$hdd.model = 'External Hard Disk'
$hdd.node.Product = 'USB HDD'
$hdd.mediaType = 'Fixed hard disk media'
$results = @(
    Test-Batch 'No USB target' @($internal) @() @()
    Test-Batch 'Dual-volume UASP SSD with sibling keyboard' @($internal, $ssd) @('confirmed-removed') @($first)
    Test-Batch 'Veto, then independent flash drive' @($ssd, $usb) @('failed', 'confirmed-removed') @($first, $second) $ssd.node.ParentId
    Test-Batch 'Unexpected child' @($shared) @('skipped') @()
    Test-Batch 'Protected or unknown flags' @($boot, $system, $unknown) @('skipped', 'skipped', 'skipped') @()
    Test-Batch 'One SD medium only' @($sd) @('confirmed-removed') @("media $($sd.instanceId)")
    Test-Batch 'Unknown media' @($generic) @('skipped') @()
    Test-Batch 'Topology change during batch' @($usb) @('skipped') @() -Replacement $changed
    Test-Batch 'Accepted but still present' @($usb) @('still-present') @($second) -ObservedDisks @($present)
    Test-Batch 'Missing target PNPDeviceID after acceptance' @($usb) @('unverified') @($second) -ObservedDisks @($unidentified)
    Test-Batch 'Partition count changed with unchanged volumes' @($usb) @('skipped') @() -Replacement $repartitioned
    Test-Batch 'Two disks under one function' @($usb, $other) @('skipped') @()
    Test-Batch 'Missing mapping' @($missing) @('skipped') @()
    Test-Batch 'Reader name alone cannot identify media' @($reader) @('skipped') @()
    Test-Batch 'SD name under a hub' @($hub) @('skipped') @()
    Test-Batch 'Flash drive and fixed USB HDD' @($hiksemi, $hdd) @('confirmed-removed', 'confirmed-removed') @("device $($hiksemi.node.ParentId)", "device $($hdd.node.ParentId)")
)
$results | ConvertTo-Json -Depth 4
