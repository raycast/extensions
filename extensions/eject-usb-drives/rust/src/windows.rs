use crate::{EjectReport, EjectResult};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::ffi::c_void;
use std::fs;
use std::mem::size_of;
use std::os::windows::ffi::OsStrExt;
use std::process::Command;
use std::ptr::null_mut;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const INVENTORY_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$namespace = 'root/Microsoft/Windows/Storage'
$drives = @(Get-CimInstance Win32_DiskDrive | ForEach-Object {
    [pscustomobject]@{
        index = [int]$_.Index
        instanceId = [string]$_.PNPDeviceID
        model = [string]$_.Model
        mediaType = [string]$_.MediaType
    }
})
$storage = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Disk | ForEach-Object {
    [pscustomobject]@{
        number = [int]$_.Number
        path = [string]$_.Path
        busType = [int]$_.BusType
        friendlyName = [string]$_.FriendlyName
        isBoot = [bool]$_.IsBoot
        isSystem = [bool]$_.IsSystem
        numberOfPartitions = [int]$_.NumberOfPartitions
    }
})
$partitions = @(Get-CimInstance -Namespace $namespace -ClassName MSFT_Partition | ForEach-Object {
    [pscustomobject]@{
        diskNumber = [int]$_.DiskNumber
        isBoot = [bool]$_.IsBoot
        isSystem = [bool]$_.IsSystem
        accessPaths = @($_.AccessPaths | Where-Object { $null -ne $_ } | ForEach-Object { [string]$_ })
    }
})
[pscustomobject]@{ drives = $drives; storage = $storage; partitions = $partitions } | ConvertTo-Json -Depth 6 -Compress
"#;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSnapshot {
    drives: Vec<RawDrive>,
    storage: Vec<RawStorage>,
    partitions: Vec<RawPartition>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawDrive {
    index: u32,
    instance_id: String,
    model: String,
    media_type: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawStorage {
    number: u32,
    path: String,
    bus_type: u32,
    friendly_name: String,
    is_boot: bool,
    is_system: bool,
    number_of_partitions: u32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawPartition {
    disk_number: u32,
    is_boot: bool,
    is_system: bool,
    access_paths: Vec<String>,
}

#[derive(Debug, Clone)]
struct Disk {
    disk_number: u32,
    instance_id: String,
    model: String,
    media_type: String,
    bus_type: u32,
    is_boot: bool,
    is_system: bool,
    protected_partition: bool,
    partition_count: u32,
    volumes: Vec<String>,
    node: Option<Node>,
    mapping_error: Option<String>,
}

#[derive(Debug, Clone)]
struct Node {
    parent_id: String,
    service: String,
    class_name: String,
    description: String,
    product: String,
    external: bool,
    removable: bool,
    children: Vec<String>,
    other_relations: bool,
    started: bool,
}

#[derive(Debug, Clone)]
struct Plan {
    kind: String,
    device_id: String,
    disk: Disk,
    models: Vec<String>,
    reason: Option<String>,
}

#[derive(Debug)]
struct RequestResponse {
    code: i32,
    veto_type: Option<i32>,
}

#[derive(Debug)]
struct Snapshot {
    disks: Vec<Disk>,
}

pub fn run() -> Result<EjectReport, String> {
    let before = match snapshot() {
        Ok(snapshot) => snapshot,
        Err(error) => {
            return Ok(EjectReport {
                schema_version: 1,
                status: "error".to_string(),
                error: Some(error),
                results: Vec::new(),
            })
        }
    };
    let plans = build_plans(&before);
    let mut results = Vec::with_capacity(plans.len());
    for plan in plans {
        results.push(process_plan(plan)?);
    }
    Ok(EjectReport {
        schema_version: 1,
        status: if results.is_empty() {
            "no-target"
        } else {
            "completed"
        }
        .to_string(),
        error: None,
        results,
    })
}

pub fn elevated_card() -> Result<(), String> {
    let request_path = std::env::var("RAYCAST_EJECT_CARD_REQUEST")
        .map_err(|_| "Elevated request was not initialized.".to_string())?;
    let request: ElevatedCardRequest =
        serde_json::from_slice(&fs::read(&request_path).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
    let response = match direct_eject_card(&request.volume, request.disk_number) {
        Ok(code) => ElevatedCardResponse {
            code: Some(code),
            error: None,
        },
        Err(error) => ElevatedCardResponse {
            code: None,
            error: Some(error),
        },
    };
    fs::write(
        &request_path,
        serde_json::to_vec(&response).map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
struct ElevatedCardRequest {
    volume: String,
    disk_number: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct ElevatedCardResponse {
    code: Option<i32>,
    error: Option<String>,
}

fn request_card(volume: &str, disk_number: u32) -> Result<RequestResponse, String> {
    let request_path = std::env::temp_dir().join(format!(
        "raycast-eject-card-{}-{}.json",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_nanos()
    ));
    let request = ElevatedCardRequest {
        volume: volume.trim_end_matches('\\').to_string(),
        disk_number,
    };
    fs::write(
        &request_path,
        serde_json::to_vec(&request).map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())?;
    let request_path_string = request_path.to_string_lossy().to_string();
    std::env::set_var("RAYCAST_EJECT_CARD_REQUEST", &request_path_string);
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    let exe_string = exe.to_string_lossy().to_string();
    let verb = wide("runas");
    let file = wide(&exe_string);
    let parameters = wide("eject_card_elevated");
    let mut info = ShellExecuteInfoW {
        cb_size: size_of::<ShellExecuteInfoW>() as u32,
        mask: SEE_MASK_NOCLOSEPROCESS,
        hwnd: 0,
        verb: verb.as_ptr(),
        file: file.as_ptr(),
        parameters: parameters.as_ptr(),
        directory: std::ptr::null(),
        show: SW_HIDE,
        instance: 0,
        id_list: null_mut(),
        class: std::ptr::null(),
        class_key: 0,
        hot_key: 0,
        icon: 0,
        process: 0,
    };
    let launched = unsafe { ShellExecuteExW(&mut info) };
    std::env::remove_var("RAYCAST_EJECT_CARD_REQUEST");
    if launched == 0 {
        let _ = fs::remove_file(&request_path);
        return Err("Administrator approval was declined.".to_string());
    }
    if info.process == 0 {
        let _ = fs::remove_file(&request_path);
        return Err("Elevated ejection did not start.".to_string());
    }
    let process = Handle(info.process);
    unsafe {
        WaitForSingleObject(process.0, INFINITE);
    }
    let response = fs::read(&request_path)
        .map_err(|error| format!("Elevated ejection did not return a result: {error}"))
        .and_then(|data| {
            serde_json::from_slice::<ElevatedCardResponse>(&data).map_err(|error| error.to_string())
        });
    let _ = fs::remove_file(&request_path);
    let response = response?;
    if let Some(error) = response.error {
        return Err(error);
    }
    Ok(RequestResponse {
        code: response.code.unwrap_or(1),
        veto_type: None,
    })
}

fn direct_eject_card(volume: &str, disk_number: u32) -> Result<i32, String> {
    let path = wide(volume.trim_end_matches('\\'));
    let handle = Handle(unsafe {
        CreateFileW(
            path.as_ptr(),
            GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            null_mut(),
            OPEN_EXISTING,
            0,
            0,
        )
    });
    if handle.0 == INVALID_HANDLE_VALUE {
        return Ok(last_error() as i32);
    }
    let mut number = StorageDeviceNumber {
        device_type: 0,
        device_number: 0,
        partition_number: 0,
    };
    let mut returned = 0;
    let ok = unsafe {
        DeviceIoControl(
            handle.0,
            IOCTL_STORAGE_GET_DEVICE_NUMBER,
            null_mut(),
            0,
            &mut number as *mut _ as *mut c_void,
            size_of::<StorageDeviceNumber>() as u32,
            &mut returned,
            null_mut(),
        )
    };
    if ok == 0 {
        return Ok(last_error() as i32);
    }
    if returned != size_of::<StorageDeviceNumber>() as u32
        || number.device_type != FILE_DEVICE_DISK
        || number.device_number != disk_number
    {
        return Err("Card mapping changed.".to_string());
    }
    let locked = unsafe {
        DeviceIoControl(
            handle.0,
            FSCTL_LOCK_VOLUME,
            null_mut(),
            0,
            null_mut(),
            0,
            &mut returned,
            null_mut(),
        )
    };
    if locked == 0 {
        return Ok(last_error() as i32);
    }
    let ejected = unsafe {
        DeviceIoControl(
            handle.0,
            IOCTL_STORAGE_EJECT_MEDIA,
            null_mut(),
            0,
            null_mut(),
            0,
            &mut returned,
            null_mut(),
        )
    };
    if ejected == 0 {
        return Ok(last_error() as i32);
    }
    Ok(0)
}

fn request_device(id: &str) -> Result<RequestResponse, String> {
    let id = wide(id);
    let mut node = 0;
    let locate = unsafe { CM_Locate_DevNodeW(&mut node, id.as_ptr(), 0) };
    if locate != CR_SUCCESS {
        return Err("Device unavailable.".to_string());
    }
    let mut veto = 0;
    let mut name = vec![0u16; 260];
    let code = unsafe {
        CM_Request_Device_EjectW(node, &mut veto, name.as_mut_ptr(), name.len() as u32, 0)
    };
    Ok(RequestResponse {
        code: code as i32,
        veto_type: if code == CR_REMOVE_VETOED {
            Some(veto)
        } else {
            None
        },
    })
}

fn no_media(disk_number: u32) -> bool {
    let path = wide(&format!("\\\\.\\PhysicalDrive{disk_number}"));
    let handle = Handle(unsafe {
        CreateFileW(
            path.as_ptr(),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            null_mut(),
            OPEN_EXISTING,
            0,
            0,
        )
    });
    if handle.0 == INVALID_HANDLE_VALUE {
        return false;
    }
    let mut returned = 0;
    let ok = unsafe {
        DeviceIoControl(
            handle.0,
            IOCTL_STORAGE_CHECK_VERIFY,
            null_mut(),
            0,
            null_mut(),
            0,
            &mut returned,
            null_mut(),
        )
    };
    ok == 0 && last_error() == ERROR_NO_MEDIA_IN_DRIVE
}

fn inspect(id: &str) -> Result<Node, String> {
    let disk = locate(id)?;
    let started = is_started(disk)?;
    let parent_id = read_text(disk, RELATIONS, 8, false)?;
    let parent = locate(&parent_id)?;
    let service = read_text(parent, DEVICE, 6, true)?;
    let class_name = read_text(parent, DEVICE, 9, true)?;
    let description = read_text(parent, DEVICE, 2, false)?;
    let product = read_text(parent, PRODUCT, 4, true)?;
    let external = read(parent, EXTERNAL, 4, 17, false)?
        .first()
        .copied()
        .unwrap_or(1)
        == 0;
    let removable = read_u32(parent, DEVICE, 17, false)? & 4 != 0;
    let children = read_strings(parent, RELATIONS, 9, true)?;
    let other_relations = !read_strings(parent, RELATIONS, 4, true)?.is_empty()
        || !read_strings(parent, RELATIONS, 5, true)?.is_empty()
        || !read_strings(disk, RELATIONS, 4, true)?.is_empty()
        || read_strings(disk, RELATIONS, 5, true)?
            .iter()
            .any(|value| !value.starts_with("STORAGE\\Volume\\"));
    Ok(Node {
        parent_id,
        service,
        class_name,
        description,
        product,
        external,
        removable,
        children,
        other_relations,
        started,
    })
}

fn is_started(node: u32) -> Result<bool, String> {
    let mut status = 0;
    let mut problem = 0;
    let code = unsafe { CM_Get_DevNode_Status(&mut status, &mut problem, node, 0) };
    if code != CR_SUCCESS {
        return Err("Device status unavailable.".to_string());
    }
    Ok(status & DN_STARTED != 0)
}

fn locate(id: &str) -> Result<u32, String> {
    if id.trim().is_empty() {
        return Err("Device unavailable.".to_string());
    }
    let id = wide(id);
    let mut node = 0;
    let code = unsafe { CM_Locate_DevNodeW(&mut node, id.as_ptr(), 0) };
    if code != CR_SUCCESS {
        return Err("Device unavailable.".to_string());
    }
    Ok(node)
}

fn read(
    node: u32,
    format: Guid,
    id: u32,
    expected_type: u32,
    optional: bool,
) -> Result<Vec<u8>, String> {
    let key = PropertyKey { format, id };
    let mut data = vec![0u8; 8192];
    let mut length = data.len() as u32;
    let mut property_type = 0;
    let code = unsafe {
        CM_Get_DevNode_PropertyW(
            node,
            &key,
            &mut property_type,
            data.as_mut_ptr(),
            &mut length,
            0,
        )
    };
    if optional && code == CR_NO_SUCH_VALUE {
        return Ok(Vec::new());
    }
    if code != CR_SUCCESS || property_type != expected_type || length == 0 {
        return Err("PnP property unavailable.".to_string());
    }
    data.truncate(length as usize);
    Ok(data)
}

fn read_text(node: u32, format: Guid, id: u32, optional: bool) -> Result<String, String> {
    let data = read(node, format, id, DEVPROP_TYPE_STRING, optional)?;
    Ok(String::from_utf16_lossy(&bytes_to_u16(&data))
        .trim_end_matches('\0')
        .to_string())
}

fn read_strings(node: u32, format: Guid, id: u32, optional: bool) -> Result<Vec<String>, String> {
    let data = read(node, format, id, DEVPROP_TYPE_STRING_LIST, optional)?;
    Ok(String::from_utf16_lossy(&bytes_to_u16(&data))
        .split('\0')
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
        .collect())
}

fn read_u32(node: u32, format: Guid, id: u32, optional: bool) -> Result<u32, String> {
    let data = read(node, format, id, DEVPROP_TYPE_UINT32, optional)?;
    if data.len() < size_of::<u32>() {
        return Err("PnP property unavailable.".to_string());
    }
    Ok(u32::from_le_bytes([data[0], data[1], data[2], data[3]]))
}

fn bytes_to_u16(data: &[u8]) -> Vec<u16> {
    data.chunks_exact(2)
        .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
        .collect()
}

fn wide(value: &str) -> Vec<u16> {
    std::ffi::OsStr::new(value)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn last_error() -> u32 {
    unsafe { GetLastError() }
}

fn now_iso() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |duration| duration.as_secs());
    let days = seconds / 86_400;
    let day_seconds = seconds % 86_400;
    let (year, month, day) = civil_from_days(days as i64);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        day_seconds / 3600,
        (day_seconds / 60) % 60,
        day_seconds % 60
    )
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_part = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_part + 2) / 5 + 1;
    let month = month_part + if month_part < 10 { 3 } else { -9 };
    let year = year + if month <= 2 { 1 } else { 0 };
    (year, month, day)
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[repr(C)]
struct PropertyKey {
    format: Guid,
    id: u32,
}

#[repr(C)]
struct StorageDeviceNumber {
    device_type: u32,
    device_number: u32,
    partition_number: u32,
}

#[repr(C)]
struct ShellExecuteInfoW {
    cb_size: u32,
    mask: u32,
    hwnd: isize,
    verb: *const u16,
    file: *const u16,
    parameters: *const u16,
    directory: *const u16,
    show: i32,
    instance: isize,
    id_list: *mut c_void,
    class: *const u16,
    class_key: isize,
    hot_key: u32,
    icon: isize,
    process: isize,
}

struct Handle(isize);

impl Drop for Handle {
    fn drop(&mut self) {
        if self.0 != 0 && self.0 != INVALID_HANDLE_VALUE {
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

const DEVICE: Guid = Guid {
    data1: 0xA45C254E,
    data2: 0xDF1C,
    data3: 0x4EFD,
    data4: [0x80, 0x20, 0x67, 0xD1, 0x46, 0xA8, 0x50, 0xE0],
};
const RELATIONS: Guid = Guid {
    data1: 0x4340A6C5,
    data2: 0x93FA,
    data3: 0x4706,
    data4: [0x97, 0x2C, 0x7B, 0x64, 0x80, 0x08, 0xA5, 0xA7],
};
const EXTERNAL: Guid = Guid {
    data1: 0x8C7ED206,
    data2: 0x3F8A,
    data3: 0x4827,
    data4: [0xB3, 0xAB, 0xAE, 0x9E, 0x1F, 0xAE, 0xFC, 0x6C],
};
const PRODUCT: Guid = Guid {
    data1: 0x540B947E,
    data2: 0x8B40,
    data3: 0x45BC,
    data4: [0xA8, 0xA2, 0x6A, 0x0B, 0x89, 0x4C, 0xBD, 0xA2],
};

const CR_SUCCESS: u32 = 0;
const CR_NO_SUCH_VALUE: u32 = 0x25;
const CR_REMOVE_VETOED: u32 = 0x17;
const DN_STARTED: u32 = 8;
const DEVPROP_TYPE_UINT32: u32 = 7;
const DEVPROP_TYPE_STRING: u32 = 18;
const DEVPROP_TYPE_STRING_LIST: u32 = 0x2012;
const GENERIC_READ: u32 = 0x8000_0000;
const GENERIC_WRITE: u32 = 0x4000_0000;
const FILE_SHARE_READ: u32 = 1;
const FILE_SHARE_WRITE: u32 = 2;
const OPEN_EXISTING: u32 = 3;
const FILE_DEVICE_DISK: u32 = 7;
const IOCTL_STORAGE_GET_DEVICE_NUMBER: u32 = 0x002D_1080;
const FSCTL_LOCK_VOLUME: u32 = 0x0009_0018;
const IOCTL_STORAGE_EJECT_MEDIA: u32 = 0x002D_4808;
const IOCTL_STORAGE_CHECK_VERIFY: u32 = 0x002D_0800;
const ERROR_NO_MEDIA_IN_DRIVE: u32 = 1112;
const INVALID_HANDLE_VALUE: isize = -1;
const SEE_MASK_NOCLOSEPROCESS: u32 = 0x40;
const SW_HIDE: i32 = 0;
const INFINITE: u32 = 0xFFFF_FFFF;

#[link(name = "cfgmgr32")]
extern "system" {
    fn CM_Locate_DevNodeW(node: *mut u32, id: *const u16, flags: u32) -> u32;
    fn CM_Get_DevNode_PropertyW(
        node: u32,
        key: *const PropertyKey,
        property_type: *mut u32,
        data: *mut u8,
        length: *mut u32,
        flags: u32,
    ) -> u32;
    fn CM_Get_DevNode_Status(status: *mut u32, problem: *mut u32, node: u32, flags: u32) -> u32;
    fn CM_Request_Device_EjectW(
        node: u32,
        veto: *mut i32,
        name: *mut u16,
        length: u32,
        flags: u32,
    ) -> u32;
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateFileW(
        path: *const u16,
        access: u32,
        share: u32,
        security: *mut c_void,
        creation: u32,
        flags: u32,
        template: isize,
    ) -> isize;
    fn DeviceIoControl(
        handle: isize,
        code: u32,
        input: *mut c_void,
        input_size: u32,
        output: *mut c_void,
        output_size: u32,
        returned: *mut u32,
        overlapped: *mut c_void,
    ) -> i32;
    fn CloseHandle(handle: isize) -> i32;
    fn GetLastError() -> u32;
    fn WaitForSingleObject(handle: isize, milliseconds: u32) -> u32;
}

#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteExW(info: *mut ShellExecuteInfoW) -> i32;
}

fn process_plan(plan: Plan) -> Result<EjectResult, String> {
    let mut result = EjectResult {
        target_device_id: Some(plan.device_id.clone()),
        models: plan.models.clone(),
        outcome: "skipped".to_string(),
        completion: "unverified".to_string(),
        reason: plan.reason.clone().unwrap_or_default(),
        request_started_at: None,
        request_code: None,
        veto_type: None,
    };
    if plan.reason.is_some() {
        return Ok(result);
    }
    let fresh = match snapshot() {
        Ok(snapshot) => build_plans(&snapshot),
        Err(_) => {
            result.reason = "Could not recheck the drive.".to_string();
            return Ok(result);
        }
    };
    let Some(current) = fresh
        .iter()
        .find(|candidate| candidate.device_id == plan.device_id)
    else {
        result.reason = "The drive or its volumes changed.".to_string();
        return Ok(result);
    };
    if !same_plan(&plan, current) {
        result.reason = "The drive or its volumes changed.".to_string();
        return Ok(result);
    }
    result.request_started_at = Some(now_iso());
    result.outcome = "failed".to_string();
    let response = match request(current) {
        Ok(response) => response,
        Err(_) => {
            result.reason = "The eject request failed.".to_string();
            return Ok(result);
        }
    };
    result.request_code = Some(response.code);
    result.veto_type = response.veto_type;
    if response.code != 0 {
        result.reason = if current.kind == "media" {
            format!("SD card error ({}).", response.code)
        } else if matches!(response.veto_type, Some(2..=5)) {
            "Device is in use.".to_string()
        } else {
            "Windows blocked ejection.".to_string()
        };
        return Ok(result);
    }
    result.outcome = "request-accepted".to_string();
    result.reason = "Still present.".to_string();
    for _ in 0..5 {
        thread::sleep(Duration::from_millis(300));
        match removed(current) {
            Ok(true) => {
                result.completion = "confirmed-removed".to_string();
                result.reason = "Removed.".to_string();
                break;
            }
            Ok(false) => {
                result.completion = "still-present".to_string();
            }
            Err(_) => {
                result.completion = "unverified".to_string();
                result.reason = "Cannot verify removal.".to_string();
                break;
            }
        }
    }
    Ok(result)
}

fn same_plan(previous: &Plan, current: &Plan) -> bool {
    previous.kind == current.kind
        && previous.device_id == current.device_id
        && previous.disk.instance_id == current.disk.instance_id
        && previous.disk.disk_number == current.disk.disk_number
        && previous.disk.partition_count == current.disk.partition_count
        && previous.disk.volumes == current.disk.volumes
        && current.reason.is_none()
}

fn request(plan: &Plan) -> Result<RequestResponse, String> {
    if plan.kind == "media" {
        request_card(&plan.disk.volumes[0], plan.disk.disk_number)
    } else {
        request_device(&plan.device_id)
    }
}

fn removed(plan: &Plan) -> Result<bool, String> {
    let current = snapshot()?;
    let remaining = current.disks.iter().any(|disk| {
        disk.disk_number == plan.disk.disk_number
            && (disk.instance_id.is_empty()
                || disk
                    .instance_id
                    .eq_ignore_ascii_case(&plan.disk.instance_id))
    });
    if plan.kind == "media" {
        return Ok(!remaining || no_media(plan.disk.disk_number));
    }
    Ok(!remaining)
}

fn snapshot() -> Result<Snapshot, String> {
    let output = Command::new("powershell.exe")
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            INVENTORY_SCRIPT,
        ])
        .output()
        .map_err(|error| format!("Could not start Windows inventory: {error}"))?;
    if !output.status.success() {
        return Err("Disk inventory unavailable.".to_string());
    }
    let raw: RawSnapshot = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("Could not parse Windows inventory: {error}"))?;
    if raw.drives.is_empty() || raw.storage.is_empty() {
        return Err("Disk inventory unavailable.".to_string());
    }
    let mut disks = Vec::new();
    for drive in raw.drives {
        let storage = raw.storage.iter().find(|item| item.number == drive.index);
        let partitions: Vec<&RawPartition> = raw
            .partitions
            .iter()
            .filter(|item| item.disk_number == drive.index)
            .collect();
        let Some(storage) = storage else {
            disks.push(Disk {
                disk_number: drive.index,
                instance_id: drive.instance_id,
                model: drive.model,
                media_type: drive.media_type,
                bus_type: 0,
                is_boot: false,
                is_system: false,
                protected_partition: false,
                partition_count: 0,
                volumes: Vec::new(),
                node: None,
                mapping_error: Some("Could not identify the drive.".to_string()),
            });
            continue;
        };
        let expected_path = format!("\\\\?\\{}#", drive.instance_id.replace('\\', "#"));
        let mapping_error = if !storage
            .path
            .to_ascii_lowercase()
            .starts_with(&expected_path.to_ascii_lowercase())
        {
            Some("Could not identify the drive.".to_string())
        } else {
            None
        };
        let node = if mapping_error.is_none() && matches!(storage.bus_type, 7 | 12) {
            inspect(&drive.instance_id).ok()
        } else {
            None
        };
        let mapping_error = mapping_error.or_else(|| {
            if !matches!(storage.bus_type, 7 | 12) {
                return None;
            }
            match node.as_ref() {
                None => Some("Could not check device connections.".to_string()),
                Some(node) if !node.started => Some("Drive is already stopped.".to_string()),
                Some(_) => None,
            }
        });
        let volumes = partitions
            .iter()
            .flat_map(|partition| partition.access_paths.iter())
            .filter(|path| is_volume_path(path))
            .cloned()
            .collect();
        let protected_partition = partitions
            .iter()
            .any(|partition| partition.is_boot || partition.is_system);
        disks.push(Disk {
            disk_number: drive.index,
            instance_id: drive.instance_id,
            model: drive.model,
            media_type: drive.media_type,
            bus_type: storage.bus_type,
            is_boot: storage.is_boot,
            is_system: storage.is_system,
            protected_partition,
            partition_count: storage.number_of_partitions,
            volumes,
            node,
            mapping_error,
        });
    }
    for storage in raw.storage {
        if storage.bus_type == 7 && !disks.iter().any(|disk| disk.disk_number == storage.number) {
            disks.push(Disk {
                disk_number: storage.number,
                instance_id: String::new(),
                model: storage.friendly_name,
                media_type: String::new(),
                bus_type: 7,
                is_boot: storage.is_boot,
                is_system: storage.is_system,
                protected_partition: false,
                partition_count: storage.number_of_partitions,
                volumes: Vec::new(),
                node: None,
                mapping_error: Some("Device ID unavailable.".to_string()),
            });
        }
    }
    disks.sort_by_key(|disk| disk.disk_number);
    Ok(Snapshot { disks })
}

fn build_plans(snapshot: &Snapshot) -> Vec<Plan> {
    let mut groups: BTreeMap<String, Vec<Disk>> = BTreeMap::new();
    for disk in &snapshot.disks {
        let candidate = disk.bus_type == 7
            || (disk.bus_type == 12
                && disk
                    .node
                    .as_ref()
                    .is_some_and(|node| node.parent_id.starts_with("USB\\")))
            || (disk.mapping_error.is_some() && disk.instance_id.starts_with("USBSTOR\\"));
        if !candidate {
            continue;
        }
        let group = disk
            .node
            .as_ref()
            .map(|node| node.parent_id.clone())
            .unwrap_or_else(|| format!("unmapped-{}", disk.disk_number));
        groups.entry(group).or_default().push(disk.clone());
    }
    let mut plans: Vec<Plan> = groups
        .into_values()
        .map(|members| build_plan(&members))
        .collect();
    plans.sort_by_key(|plan| plan.disk.disk_number);
    plans
}

fn build_plan(members: &[Disk]) -> Plan {
    let disk = members[0].clone();
    let node = disk.node.clone();
    let parent = node
        .as_ref()
        .map(|node| node.parent_id.clone())
        .unwrap_or_default();
    let mut kind = "device".to_string();
    let mut device_id = parent.clone();
    let mut reason = disk.mapping_error.clone();
    let description = node.as_ref().map_or_else(
        || disk.model.clone(),
        |node| format!("{} {} {}", disk.model, node.product, node.description),
    );
    let reader = contains_any(
        &description,
        &[
            "reader", "card", "sdhc", "sdxc", "microsd", " sd ", " mmc ", " crw ",
        ],
    ) || node.as_ref().is_some_and(|node| node.service == "RTSUER");
    let known_flash = contains_any(
        &description,
        &[
            "flash drive",
            "flash disk",
            "thumb drive",
            "datatraveler",
            "cruzer",
            "ultra flair",
            "ultra fit",
            "jumpdrive",
            "transmemory",
            "ufd",
        ],
    ) || node.as_ref().is_some_and(|node| {
        node.product == "HIKSEMI"
            && disk.model == "HIKSEMI USB Device"
            && node.parent_id.starts_with(r"USB\VID_346D&PID_5678\")
    });
    let storage_driver = node.as_ref().is_some_and(|node| {
        (node.service == "USBSTOR" && node.class_name == "USB")
            || (node.service == "UASPStor" && node.class_name == "SCSIAdapter")
    });
    if reason.is_none() {
        if disk.is_boot || disk.is_system || disk.protected_partition {
            reason = Some("May be a system or boot drive.".to_string());
        } else if members.len() != 1
            || !parent.starts_with("USB\\VID_")
            || parent.contains("&MI_")
            || node.as_ref().map_or(true, |node| {
                node.children.len() != 1
                    || node.children[0] != disk.instance_id
                    || node.other_relations
            })
        {
            reason = Some("Ejecting may affect other devices.".to_string());
        } else if reader || disk.bus_type == 12 {
            kind = "media".to_string();
            device_id = disk.instance_id.clone();
            let media_name = disk.media_type.eq_ignore_ascii_case("Removable Media");
            let card_name =
                contains_any(&disk.model, &["sdhc", "sdxc", "microsd", " sd ", "sd card"]);
            if (!storage_driver && node.as_ref().map_or(true, |node| node.service != "RTSUER"))
                || !media_name
                || disk.partition_count != 1
                || disk.volumes.len() != 1
                || (disk.bus_type != 12
                    && (disk.model.to_ascii_lowercase().contains("reader") || !card_name))
            {
                reason = Some("Cannot eject the SD card separately.".to_string());
            }
        } else if disk.bus_type != 7
            || !storage_driver
            || node
                .as_ref()
                .map_or(true, |node| !node.external || !node.removable)
        {
            reason = Some("Could not verify the drive is removable.".to_string());
        } else if !disk
            .media_type
            .eq_ignore_ascii_case("Fixed hard disk media")
            && !(disk.media_type.eq_ignore_ascii_case("Removable Media") && known_flash)
        {
            reason = Some("Unrecognized removable media.".to_string());
        }
    }
    Plan {
        kind,
        device_id,
        disk,
        models: members.iter().map(|disk| disk.model.clone()).collect(),
        reason,
    }
}

fn contains_any(value: &str, needles: &[&str]) -> bool {
    let value = value.to_ascii_lowercase();
    needles.iter().any(|needle| value.contains(needle))
}

fn is_volume_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.starts_with("\\\\?\\volume{") && lower.ends_with("}\\") && lower.len() == 49
}

#[cfg(test)]
mod tests {
    use super::is_volume_path;

    #[test]
    fn accepts_volume_guid_path() {
        assert!(is_volume_path(
            r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}\"
        ));
    }

    #[test]
    fn rejects_volume_path_without_trailing_separator() {
        assert!(!is_volume_path(
            r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}"
        ));
    }
}
