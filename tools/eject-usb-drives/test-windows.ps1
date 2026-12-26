$ErrorActionPreference = 'Stop'

function New-EjectPlan {
    param($Snapshot)
    $candidates = @($Snapshot.disks | Where-Object {
        $_.busType -eq 7 -or ($_.busType -eq 12 -and $_.node.ParentId -like 'USB\*') -or
            ($_.mappingError -and $_.instanceId -like 'USBSTOR\*')
    })
    $groups = $candidates | Group-Object -Property {
        if ($_.node.ParentId) { $_.node.ParentId } else { "unmapped-$($_.diskNumber)" }
    }
    foreach ($group in ($groups | Sort-Object { $_.Group[0].diskNumber })) {
        $members = @($group.Group)
        $disk = $members[0]
        $node = $disk.node
        $parent = $node.ParentId
        $target = $parent
        $kind = 'device'
        $reason = $null
        $description = "$($disk.model) $($node.Product) $($node.Description)"
        $reader = $description -match 'reader|card|SDHC|SDXC|microSD|\bSD\b|\bMMC\b|\bCRW\b' -or $node.Service -eq 'RTSUER'
        $isKnownFlash = $description -match 'flash[ -]?(drive|disk)|thumb[ -]?drive|DataTraveler|Cruzer|Ultra Flair|Ultra Fit|JumpDrive|TransMemory|\bUFD\b' -or
            ($node.Product -eq 'HIKSEMI' -and $disk.model -eq 'HIKSEMI USB Device' -and $parent -like 'USB\VID_346D&PID_5678\*')
        $storageDriver = ($node.Service -eq 'USBSTOR' -and $node.ClassName -eq 'USB') -or
            ($node.Service -eq 'UASPStor' -and $node.ClassName -eq 'SCSIAdapter')
        if ($disk.mappingError) {
            $reason = $disk.mappingError
        } elseif ($disk.isBoot -ne $false -or $disk.isSystem -ne $false -or $disk.protectedPartition) {
            $reason = 'May be a system or boot drive.'
        } elseif ($members.Count -ne 1 -or $parent -notlike 'USB\VID_*' -or $parent -match '&MI_' -or
            $node.Children.Count -ne 1 -or $node.Children[0] -ne $disk.instanceId -or $node.OtherRelations -ne $false) {
            $reason = 'Ejecting may affect other devices.'
        } elseif ($reader -or $disk.busType -eq 12) {
            $kind = 'media'
            $target = $disk.instanceId
            if ((-not $storageDriver -and $node.Service -ne 'RTSUER') -or
                $disk.mediaType -ne 'Removable Media' -or $disk.partitionCount -ne 1 -or $disk.volumes.Count -ne 1 -or
                ($disk.busType -ne 12 -and ($disk.model -match 'reader' -or $disk.model -notmatch 'SDHC|SDXC|microSD|\bSD\b|SD[ -]?card'))) {
                $reason = 'Cannot eject the SD card separately.'
            }
        } elseif ($disk.busType -ne 7 -or -not $storageDriver -or $node.External -ne $true -or $node.Removable -ne $true) {
            $reason = 'Could not verify the drive is removable.'
        } elseif ($disk.mediaType -ne 'Fixed hard disk media' -and -not ($disk.mediaType -eq 'Removable Media' -and $isKnownFlash)) {
            $reason = 'Unrecognized removable media.'
        }
        [pscustomobject]@{
            kind = $kind
            deviceId = $target
            disk = $disk
            models = @($members.model)
            reason = $reason
        }
    }
}


function Test-Removed {
    param($Plan)
    $disks = @(Get-CimInstance Win32_DiskDrive)
    if (-not $disks.Count) { throw 'Disk inventory unavailable.' }
    if (@($disks | Where-Object { $_.Index -eq $Plan.disk.diskNumber -and [string]::IsNullOrWhiteSpace($_.PNPDeviceID) }).Count) {
        throw 'Disk identity unavailable.'
    }
    $remaining = $Plan.disk.instanceId -in $disks.PNPDeviceID
    if ($Plan.kind -eq 'media') {
        return -not $remaining
    }
    return -not $remaining
}


function Invoke-EjectBatch {
    param(
        [scriptblock]$SnapshotProvider = { Get-EjectSnapshot },
        [scriptblock]$RequestProvider = { param($plan) Invoke-Removal $plan },
        [scriptblock]$RemovedProvider = { param($plan) Test-Removed $plan },
        [int]$ObservationDelayMilliseconds = 300
    )
    $before = & $SnapshotProvider
    $plans = @(New-EjectPlan $before)
    $results = foreach ($plan in $plans) {
        $result = [pscustomobject]@{
            targetDeviceId = $plan.deviceId
            models = $plan.models
            outcome = 'skipped'
            completion = 'unverified'
            reason = $plan.reason
            requestStartedAt = $null
            requestCode = $null
            vetoType = $null
        }
        if ($plan.reason) { $result; continue }
        try {
            $fresh = @(New-EjectPlan (& $SnapshotProvider) | Where-Object deviceId -eq $plan.deviceId)
            $current = $fresh[0]
            if ($fresh.Count -ne 1 -or $current.reason -or $current.kind -ne $plan.kind -or
                $current.disk.instanceId -ne $plan.disk.instanceId -or $current.disk.node.ParentId -ne $plan.disk.node.ParentId -or
                $current.disk.diskNumber -ne $plan.disk.diskNumber -or $current.disk.partitionCount -ne $plan.disk.partitionCount -or
                ($current.disk.volumes -join '|') -ne ($plan.disk.volumes -join '|')) {
                $result.reason = 'The drive or its volumes changed.'
                $result
                continue
            }
        } catch {
            $result.reason = 'Could not recheck the drive.'
            $result
            continue
        }
        $result.requestStartedAt = [DateTimeOffset]::Now.ToString('o')
        $result.outcome = 'failed'
        try {
            $response = & $RequestProvider $current
            if ($null -eq $response.requestCode) { throw 'Missing request result.' }
            $result.requestCode = $response.requestCode
            if ($response.requestCode -ne 0) {
                $result.vetoType = $response.vetoType
                $result.reason = if ($current.kind -eq 'media') { "SD card error ($($response.requestCode))." }
                    elseif ($response.vetoType -in 2, 3, 4, 5) { 'Device is in use.' }
                    else { 'Windows blocked ejection.' }
                $result
                continue
            }
            $result.outcome = 'request-accepted'
            $result.reason = 'Still present.'
            for ($attempt = 0; $attempt -lt 5; $attempt++) {
                Start-Sleep -Milliseconds $ObservationDelayMilliseconds
                if (& $RemovedProvider $current) {
                    $result.completion = 'confirmed-removed'
                    $result.reason = 'Removed.'
                    break
                }
                $result.completion = 'still-present'
            }
        } catch {
            $result.completion = 'unverified'
            $result.reason = if ($result.outcome -eq 'failed') { 'The eject request failed.' } else { 'Cannot verify removal.' }
        }
        $result
    }
    [pscustomobject]@{
        schemaVersion = 1
        status = if ($plans.Count) { 'completed' } else { 'no-target' }
        error = $null
        results = @($results)
    }
}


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
