$ErrorActionPreference = 'Stop'
if (-not ('USBEjector' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'USBEjector.cs')
}

function Get-EjectSnapshot {
    $namespace = 'root/Microsoft/Windows/Storage'
    $drives = @(Get-CimInstance Win32_DiskDrive)
    $storage = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Disk)
    $partitions = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Partition)
    if (-not $drives.Count -or -not $storage.Count) { throw 'Disk inventory unavailable.' }

    $disks = foreach ($drive in $drives) {
        $id = [string]$drive.PNPDeviceID
        $disk = $storage | Where-Object Number -eq $drive.Index
        $parts = @($partitions | Where-Object DiskNumber -eq $drive.Index)
        $volumes = @($parts.AccessPaths | Where-Object { $_ -match '^\\\\\?\\Volume\{[0-9a-f-]{36}\}\\$' })
        $node = $null
        $mappingError = $null
        $path = '\\?\' + $id.Replace('\', '#') + '#'
        if (-not $disk -or -not $id -or -not ([string]$disk.Path).StartsWith($path, [StringComparison]::OrdinalIgnoreCase)) {
            $mappingError = 'Could not identify the drive.'
        } elseif ($disk.BusType -in 7, 12) {
            try {
                $node = [USBEjector]::Inspect($id)
                if (-not [USBEjector]::Started($id)) { $mappingError = 'Drive is already stopped.' }
            }
            catch { $mappingError = 'Could not check device connections.' }
        }
        [pscustomobject]@{
            diskNumber = $drive.Index
            instanceId = $id
            model = [string]$drive.Model
            mediaType = [string]$drive.MediaType
            busType = $disk.BusType
            isBoot = $disk.IsBoot
            isSystem = $disk.IsSystem
            protectedPartition = @($parts | Where-Object { $_.IsBoot -or $_.IsSystem }).Count -gt 0
            partitionCount = $disk.NumberOfPartitions
            volumes = $volumes
            letters = @($parts.DriveLetter | Where-Object { $_ -match '^[A-Z]$' })
            node = $node
            mappingError = $mappingError
        }
    }
    foreach ($disk in $storage) {
        if ($disk.BusType -eq 7 -and $disk.Number -notin $drives.Index) {
            $disks = @($disks) + [pscustomobject]@{
                diskNumber = $disk.Number
                busType = 7
                model = [string]$disk.FriendlyName
                mappingError = 'Device ID unavailable.'
            }
        }
    }
    [pscustomobject]@{ capturedAt = [DateTimeOffset]::Now.ToString('o'); disks = @($disks) }
}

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

function Invoke-Removal {
    param($Plan)
    $veto = -1
    if ($Plan.kind -eq 'media') {
        $code = [USBEjector]::EjectCard($Plan.disk.volumes[0].TrimEnd('\'), $Plan.disk.diskNumber)
    } else {
        $code = [USBEjector]::Request($Plan.deviceId, [ref]$veto)
    }
    [pscustomobject]@{ requestCode = $code; vetoType = if ($veto -ge 0) { $veto } else { $null } }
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
        return [USBEjector]::Started($Plan.disk.node.ParentId) -and
            (-not $remaining -or [USBEjector]::NoMedia($Plan.disk.diskNumber))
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

if ($MyInvocation.InvocationName -ne '.') {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    try { $report = Invoke-EjectBatch }
    catch { $report = [pscustomobject]@{ schemaVersion = 1; status = 'error'; error = $_.Exception.Message; results = @() } }
    $report | ConvertTo-Json -Depth 6 -Compress
}
