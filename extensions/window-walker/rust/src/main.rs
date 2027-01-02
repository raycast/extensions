//! Native Win32 calls for Window Walker. Replaces the PowerShell + Add-Type scripts that
//! started a new powershell.exe and compiled C# on every call (~0.7-1 s each).

use raycast_rust_macros::raycast;
use serde::Serialize;
use std::collections::HashMap;
use std::ffi::c_void;
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, EnumDisplayMonitors, GetDIBits, GetMonitorInfoW, GetObjectW, BITMAP,
    BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VK_MENU,
};
use windows::Win32::UI::Shell::ExtractIconExW;
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, DestroyIcon, EnumWindows, GetForegroundWindow, GetIconInfo, GetShellWindow, GetWindowLongW,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, MoveWindow,
    PostMessageW, SetForegroundWindow, ShowWindow, GWL_EXSTYLE, HICON, ICONINFO, SW_MINIMIZE, SW_RESTORE, WM_CLOSE,
    WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
};

#[derive(Serialize)]
pub struct WindowEntry {
    pub handle: i64,
    pub title: String,
    pub process_name: String,
    pub process_path: String,
    pub is_top_most: bool,
}

#[derive(Serialize)]
pub struct ScreenEntry {
    pub device: String,
    pub is_primary: bool,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

fn to_hwnd(handle: i64) -> HWND {
    HWND(handle as isize as *mut c_void)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn clean(s: &str) -> String {
    s.replace(['\r', '\n'], " ")
}

/// Executable names of all running processes, by PID. Used as the process name even
/// when the full path can't be read (elevated or protected processes).
fn process_names() -> HashMap<u32, String> {
    let mut names = HashMap::new();
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return names;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
                let stem = exe
                    .strip_suffix(".exe")
                    .or_else(|| exe.strip_suffix(".EXE"))
                    .unwrap_or(&exe)
                    .to_string();
                names.insert(entry.th32ProcessID, stem);
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
    }
    names
}

fn process_path(pid: u32) -> String {
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buf = vec![0u16; 32768];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut size).is_ok();
        let _ = CloseHandle(handle);
        if ok {
            String::from_utf16_lossy(&buf[..size as usize])
        } else {
            String::new()
        }
    }
}

struct EnumState {
    shell: HWND,
    handles: Vec<HWND>,
}

unsafe extern "system" fn collect_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = &mut *(lparam.0 as *mut EnumState);
    if hwnd == state.shell || !IsWindowVisible(hwnd).as_bool() || GetWindowTextLengthW(hwnd) == 0 {
        return BOOL(1);
    }
    let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if ex & WS_EX_TOOLWINDOW.0 != 0 {
        return BOOL(1);
    }
    let mut cloaked: u32 = 0;
    if DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED,
        &mut cloaked as *mut u32 as *mut c_void,
        std::mem::size_of::<u32>() as u32,
    )
    .is_ok()
        && cloaked != 0
    {
        return BOOL(1);
    }
    state.handles.push(hwnd);
    BOOL(1)
}

/// Visible app windows, front to back, as in Alt+Tab.
#[raycast]
fn list_windows() -> Vec<WindowEntry> {
    let mut state = EnumState {
        shell: unsafe { GetShellWindow() },
        handles: Vec::new(),
    };
    unsafe {
        let _ = EnumWindows(Some(collect_window), LPARAM(&mut state as *mut EnumState as isize));
    }

    let names = process_names();
    let mut paths: HashMap<u32, String> = HashMap::new();
    let mut result = Vec::with_capacity(state.handles.len());
    for hwnd in state.handles {
        unsafe {
            let len = GetWindowTextLengthW(hwnd);
            let mut buf = vec![0u16; len as usize + 1];
            let n = GetWindowTextW(hwnd, &mut buf);
            let title = clean(&String::from_utf16_lossy(&buf[..n.max(0) as usize]));
            if title.is_empty() {
                continue;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let path = paths.entry(pid).or_insert_with(|| process_path(pid)).clone();
            let name = names.get(&pid).cloned().unwrap_or_default();
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            result.push(WindowEntry {
                handle: hwnd.0 as isize as i64,
                title,
                process_name: name,
                process_path: path,
                is_top_most: ex & WS_EX_TOPMOST.0 != 0,
            });
        }
    }
    result
}

/// Bring a window to the front. Joins the foreground thread's input queue so Windows
/// allows the focus change, then falls back to a synthetic Alt press.
#[raycast]
fn switch_to_window(handle: i64) {
    let hwnd = to_hwnd(handle);
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        let fg = GetForegroundWindow();
        let fg_thread = GetWindowThreadProcessId(fg, None);
        let me = GetCurrentThreadId();
        let ok = if !fg.0.is_null() && fg_thread != me {
            let _ = windows::Win32::System::Threading::AttachThreadInput(me, fg_thread, true);
            let ok = SetForegroundWindow(hwnd).as_bool();
            let _ = BringWindowToTop(hwnd);
            let _ = windows::Win32::System::Threading::AttachThreadInput(me, fg_thread, false);
            ok
        } else {
            SetForegroundWindow(hwnd).as_bool()
        };
        if !ok || GetForegroundWindow() != hwnd {
            let key = |flags| INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VK_MENU,
                        wScan: 0,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            };
            let inputs = [key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)];
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
            let _ = SetForegroundWindow(hwnd);
            let _ = BringWindowToTop(hwnd);
        }
    }
}

#[raycast]
fn minimize_window(handle: i64) {
    unsafe {
        let _ = ShowWindow(to_hwnd(handle), SW_MINIMIZE);
    }
}

/// Ask the window to close, as its close button does.
#[raycast]
fn close_window(handle: i64) {
    unsafe {
        let _ = PostMessageW(to_hwnd(handle), WM_CLOSE, WPARAM(0), LPARAM(0));
    }
}

#[raycast]
fn move_window(handle: i64, x: i32, y: i32, width: i32, height: i32) {
    let hwnd = to_hwnd(handle);
    unsafe {
        let _ = ShowWindow(hwnd, SW_RESTORE);
        let _ = MoveWindow(hwnd, x, y, width, height, true);
    }
}

unsafe extern "system" fn collect_monitor(hmon: HMONITOR, _hdc: HDC, _rc: *mut RECT, lparam: LPARAM) -> BOOL {
    let screens = &mut *(lparam.0 as *mut Vec<ScreenEntry>);
    let mut info = MONITORINFOEXW::default();
    info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    if GetMonitorInfoW(hmon, &mut info as *mut MONITORINFOEXW as *mut MONITORINFO).as_bool() {
        let work = info.monitorInfo.rcWork;
        let len = info.szDevice.iter().position(|&c| c == 0).unwrap_or(info.szDevice.len());
        screens.push(ScreenEntry {
            device: String::from_utf16_lossy(&info.szDevice[..len]),
            is_primary: info.monitorInfo.dwFlags & 1 != 0,
            x: work.left,
            y: work.top,
            width: work.right - work.left,
            height: work.bottom - work.top,
        });
    }
    BOOL(1)
}

/// Work areas of all monitors.
#[raycast]
fn get_screens() -> Vec<ScreenEntry> {
    let mut screens: Vec<ScreenEntry> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            HDC::default(),
            None,
            Some(collect_monitor),
            LPARAM(&mut screens as *mut Vec<ScreenEntry> as isize),
        );
    }
    screens
}

/// Save the large icon of an executable as a PNG. Returns false when it has none.
#[raycast]
fn extract_icon(exe_path: String, out_png: String) -> Result<bool, String> {
    unsafe {
        let path = wide(&exe_path);
        let mut icon = HICON::default();
        if ExtractIconExW(PCWSTR(path.as_ptr()), 0, Some(&mut icon), None, 1) == 0 || icon.is_invalid() {
            return Ok(false);
        }
        let result = icon_to_png(icon, &out_png);
        let _ = DestroyIcon(icon);
        result
    }
}

unsafe fn icon_to_png(icon: HICON, out_png: &str) -> Result<bool, String> {
    let mut info = ICONINFO::default();
    GetIconInfo(icon, &mut info).map_err(|e| format!("GetIconInfo failed: {e}"))?;
    let cleanup = |info: &ICONINFO| {
        if !info.hbmColor.is_invalid() {
            let _ = DeleteObject(info.hbmColor);
        }
        if !info.hbmMask.is_invalid() {
            let _ = DeleteObject(info.hbmMask);
        }
    };
    if info.hbmColor.is_invalid() {
        cleanup(&info);
        return Ok(false);
    }

    let mut bmp = BITMAP::default();
    GetObjectW(
        info.hbmColor,
        std::mem::size_of::<BITMAP>() as i32,
        Some(&mut bmp as *mut BITMAP as *mut c_void),
    );
    let (w, h) = (bmp.bmWidth, bmp.bmHeight);
    if w <= 0 || h <= 0 {
        cleanup(&info);
        return Ok(false);
    }

    let mut bi = BITMAPINFO::default();
    bi.bmiHeader = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w,
        biHeight: -h, // top-down rows
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB.0,
        ..Default::default()
    };
    let mut pixels = vec![0u8; (w * h * 4) as usize];
    let dc = CreateCompatibleDC(None);
    let rows = GetDIBits(
        dc,
        info.hbmColor,
        0,
        h as u32,
        Some(pixels.as_mut_ptr() as *mut c_void),
        &mut bi,
        DIB_RGB_COLORS,
    );

    // Old-style icons have no alpha channel: their transparency is in the AND mask,
    // where a set (white) pixel means transparent. Read it as 32-bit rows too.
    let has_alpha = pixels.chunks_exact(4).any(|p| p[3] != 0);
    let mut mask: Option<Vec<u8>> = None;
    if rows != 0 && !has_alpha && !info.hbmMask.is_invalid() {
        let mut mask_bi = bi;
        let mut buf = vec![0u8; (w * h * 4) as usize];
        if GetDIBits(
            dc,
            info.hbmMask,
            0,
            h as u32,
            Some(buf.as_mut_ptr() as *mut c_void),
            &mut mask_bi,
            DIB_RGB_COLORS,
        ) != 0
        {
            mask = Some(buf);
        }
    }
    let _ = DeleteDC(dc);
    cleanup(&info);
    if rows == 0 {
        return Ok(false);
    }

    // BGRA -> RGBA, taking alpha from the mask when the icon has none.
    for (i, p) in pixels.chunks_exact_mut(4).enumerate() {
        p.swap(0, 2);
        if !has_alpha {
            let transparent = mask.as_ref().is_some_and(|m| m[i * 4] != 0);
            p[3] = if transparent { 0 } else { 255 };
        }
    }

    let file = std::fs::File::create(out_png).map_err(|e| format!("create {out_png}: {e}"))?;
    let mut encoder = png::Encoder::new(std::io::BufWriter::new(file), w as u32, h as u32);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    writer.write_image_data(&pixels).map_err(|e| e.to_string())?;
    Ok(true)
}
