use raycast_rust_macros::raycast;
use serde::Serialize;
use std::{ffi::c_void, mem::size_of, ptr, slice};
use windows_sys::Win32::{
    Foundation::{CloseHandle, STATUS_INFO_LENGTH_MISMATCH, UNICODE_STRING},
    Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW},
    System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION},
};

const SYSTEM_PROCESS_INFORMATION_CLASS: i32 = 5;

#[link(name = "ntdll")]
extern "system" {
    fn NtQuerySystemInformation(class: i32, buffer: *mut c_void, size: u32, needed: *mut u32) -> i32;
}

/// The start of SYSTEM_PROCESS_INFORMATION. Times are in 100 ns units.
#[repr(C)]
struct SystemProcess {
    next_offset: u32,
    threads: u32,
    private_working_set: i64,
    hard_faults: u32,
    threads_peak: u32,
    cycles: u64,
    create_time: i64,
    user_time: i64,
    kernel_time: i64,
    name: UNICODE_STRING,
    priority: i32,
    pid: usize,
    parent_pid: usize,
}

#[derive(Serialize)]
struct WindowsProcess {
    pid: u32,
    parent_pid: u32,
    started: i64,
    cpu_time: i64,
    memory: i64,
    name: String,
    path: String,
}

/// Reads every process in one call, including those of other users, which is many times faster than
/// WMI. It gives the private memory, so the processes of an app can be added up without counting the
/// memory they share more than once.
#[raycast]
fn read_processes() -> Result<Vec<WindowsProcess>, String> {
    let buffer = query_processes()?;
    let mut processes = Vec::new();
    let mut offset = 0;
    loop {
        // SAFETY: Windows filled the buffer with entries linked by `next_offset`, aligned to 8 bytes,
        // whose names point into the same buffer.
        let process = unsafe { &*buffer.as_ptr().cast::<u8>().add(offset).cast::<SystemProcess>() };
        // 0 is System Idle Process: unused CPU, not a process
        if process.pid != 0 {
            processes.push(WindowsProcess {
                pid: process.pid as u32,
                parent_pid: process.parent_pid as u32,
                started: process.create_time / 10_000,
                cpu_time: process.user_time + process.kernel_time,
                memory: process.private_working_set,
                name: unsafe { read_name(&process.name) },
                path: executable_path(process.pid as u32),
            });
        }
        if process.next_offset == 0 {
            return Ok(processes);
        }
        offset += process.next_offset as usize;
    }
}

/// Returns the app name in each file, such as "Visual Studio Code" for Code.exe, or "" without one.
#[raycast]
fn describe_files(paths: Vec<String>) -> Vec<String> {
    paths.iter().map(|path| file_description(path).unwrap_or_default()).collect()
}

fn query_processes() -> Result<Vec<u64>, String> {
    let mut size: u32 = 1 << 20;
    loop {
        let mut buffer = vec![0u64; size as usize / size_of::<u64>()];
        let mut needed = 0;
        let status = unsafe {
            NtQuerySystemInformation(SYSTEM_PROCESS_INFORMATION_CLASS, buffer.as_mut_ptr().cast(), size, &mut needed)
        };
        match status {
            STATUS_INFO_LENGTH_MISMATCH => size = (needed + (1 << 16)).next_multiple_of(8),
            0.. => return Ok(buffer),
            _ => return Err(format!("Windows couldn't list the processes (0x{status:X})")),
        }
    }
}

unsafe fn read_name(name: &UNICODE_STRING) -> String {
    if name.Buffer.is_null() {
        return String::new();
    }
    String::from_utf16_lossy(slice::from_raw_parts(name.Buffer, name.Length as usize / 2))
}

/// Returns "" for protected processes, whose path can't be read.
fn executable_path(pid: u32) -> String {
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return String::new();
        }
        let found = QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut length);
        CloseHandle(handle);
        if found == 0 {
            return String::new();
        }
    }
    String::from_utf16_lossy(&path[..length as usize])
}

fn file_description(path: &str) -> Option<String> {
    let path = to_wide(path);
    let size = unsafe { GetFileVersionInfoSizeW(path.as_ptr(), ptr::null_mut()) };
    if size == 0 {
        return None;
    }
    let mut info = vec![0u8; size as usize];
    if unsafe { GetFileVersionInfoW(path.as_ptr(), 0, size, info.as_mut_ptr().cast()) } == 0 {
        return None;
    }

    let mut languages = Vec::new();
    if let Some((pairs, bytes)) = query_value(&info, r"\VarFileInfo\Translation") {
        let pairs = unsafe { slice::from_raw_parts(pairs.cast::<u16>(), bytes as usize / 2) };
        languages.extend(pairs.chunks_exact(2).map(|pair| format!("{:04x}{:04x}", pair[0], pair[1])));
    }
    // US English, for files that don't declare their language
    languages.extend(["040904b0".to_string(), "040904e4".to_string()]);

    languages.iter().find_map(|language| {
        let (text, length) = query_value(&info, &format!(r"\StringFileInfo\{language}\FileDescription"))?;
        let text = unsafe { slice::from_raw_parts(text.cast::<u16>(), length as usize) };
        let text = String::from_utf16_lossy(text);
        let text = text.split('\0').next()?.split_whitespace().collect::<Vec<_>>().join(" ");
        (!text.is_empty()).then_some(text)
    })
}

/// Finds a value in the version information of a file. Its length is in characters for text.
fn query_value(info: &[u8], key: &str) -> Option<(*const c_void, u32)> {
    let mut value = ptr::null_mut();
    let mut length = 0;
    let found = unsafe { VerQueryValueW(info.as_ptr().cast(), to_wide(key).as_ptr(), &mut value, &mut length) };
    (found != 0 && length > 0 && !value.is_null()).then_some((value.cast_const(), length))
}

fn to_wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
