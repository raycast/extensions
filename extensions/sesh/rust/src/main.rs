use std::path::Path;

use raycast_rust_macros::raycast;
use windows::core::{Interface, HSTRING, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, MAX_PATH};
use windows::Win32::Storage::FileSystem::WIN32_FIND_DATAW;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_MOUSE};
use windows::Win32::UI::Shell::{IShellLinkW, ShellExecuteW, ShellLink};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow,
    GW_OWNER, SW_RESTORE, SW_SHOWNORMAL,
};

/// Brings the app's main window to the front, or starts the app when it has none.
/// `launch_target` is what starts it: its path, or `shell:AppsFolder\<id>` for Store apps.
#[raycast]
fn focus_app(app_path: String, launch_target: String, app_name: String) -> Result<(), String> {
    // Start menu apps can be shortcuts named unlike their exe (Rex.lnk opens rexapp.exe).
    // Installer and Store shortcuts have no target, so those are just started
    let exe = if app_path.to_lowercase().ends_with(".lnk") { shortcut_target(&app_path) } else { Some(app_path) };
    let window = exe.as_deref().and_then(file_stem).and_then(|name| main_window(&name));
    let Some(window) = window else {
        return launch(&launch_target);
    };
    unsafe {
        // SW_RESTORE puts a window that was maximised before it was minimised back to
        // maximised, but shrinks one that is maximised now, so only minimised ones get it
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
        if !SetForegroundWindow(window).as_bool() && !retry_after_input(window) {
            return Err(format!("Couldn't bring {app_name} to the front"));
        }
    }
    Ok(())
}

/// Windows only lets a process bring a window to the front if, among other cases, it
/// received the last input. This helper is started by the extension rather than by
/// Raycast, so it may be refused. A mouse input that moves nothing makes it the last
/// input's receiver without affecting any app
fn retry_after_input(window: HWND) -> bool {
    unsafe {
        let input = INPUT { r#type: INPUT_MOUSE, ..Default::default() };
        SendInput(&[input], std::mem::size_of::<INPUT>() as i32);
        SetForegroundWindow(window).as_bool()
    }
}

fn shortcut_target(shortcut: &str) -> Option<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        link.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(shortcut), STGM_READ).ok()?;
        let mut path = [0u16; MAX_PATH as usize];
        let mut find_data = WIN32_FIND_DATAW::default();
        link.GetPath(&mut path, &mut find_data, 0).ok()?;
        let target = String::from_utf16_lossy(&path[..path.iter().position(|&c| c == 0)?]);
        (!target.is_empty()).then_some(target)
    }
}

fn file_stem(path: &str) -> Option<String> {
    Some(Path::new(path).file_stem()?.to_string_lossy().to_lowercase())
}

/// The first visible, unowned top-level window of a process with this exe name, which
/// is what Get-Process reports as MainWindowHandle. Windows are listed front to back
fn main_window(exe_name: &str) -> Option<HWND> {
    struct Search<'a> {
        exe_name: &'a str,
        found: Option<HWND>,
    }
    unsafe extern "system" fn visit(window: HWND, param: LPARAM) -> windows::core::BOOL {
        let search = unsafe { &mut *(param.0 as *mut Search) };
        let is_main = unsafe { IsWindowVisible(window).as_bool() && GetWindow(window, GW_OWNER).is_err() };
        if is_main && process_name(window).as_deref() == Some(search.exe_name) {
            search.found = Some(window);
            return false.into();
        }
        true.into()
    }
    let mut search = Search { exe_name, found: None };
    unsafe {
        let _ = EnumWindows(Some(visit), LPARAM(&mut search as *mut Search as isize));
    }
    search.found
}

fn process_name(window: HWND) -> Option<String> {
    unsafe {
        let mut process_id = 0;
        GetWindowThreadProcessId(window, Some(&mut process_id));
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id).ok()?;
        let mut path = [0u16; MAX_PATH as usize];
        let mut length = path.len() as u32;
        let result = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, windows::core::PWSTR(path.as_mut_ptr()), &mut length);
        let _ = CloseHandle(process);
        result.ok()?;
        file_stem(&String::from_utf16_lossy(&path[..length as usize]))
    }
}

fn launch(target: &str) -> Result<(), String> {
    let result = unsafe {
        ShellExecuteW(None, &HSTRING::from("open"), &HSTRING::from(target), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL)
    };
    // ShellExecute reports success as a value above 32
    if result.0 as isize <= 32 {
        return Err(format!("Couldn't start {target}"));
    }
    Ok(())
}
