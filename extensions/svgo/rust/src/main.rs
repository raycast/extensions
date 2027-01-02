use raycast_rust_macros::raycast;
use serde::Serialize;
use windows::{
    core::{w, Interface, Result as WinResult},
    Win32::{
        Foundation::HWND,
        Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, IServiceProvider,
            CLSCTX_LOCAL_SERVER, COINIT_APARTMENTTHREADED,
        },
        UI::{
            Shell::{
                IShellBrowser, IShellFolderViewDual, IShellWindows, IWebBrowser2,
                SID_STopLevelBrowser, ShellWindows,
            },
            WindowsAndMessaging::{FindWindowExW, GetForegroundWindow, IsIconic, IsWindowVisible},
        },
    },
};

#[derive(Default, Serialize)]
struct Selection {
    paths: Vec<String>,
    foreground: bool,
}

#[raycast]
fn selected_files() -> Result<Selection, String> {
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .ok()
            .map_err(|e| e.to_string())?;
        let result = read_selection();
        CoUninitialize();
        result.map_err(|e| e.to_string())
    }
}

fn front_tab() -> Option<(HWND, HWND)> {
    unsafe {
        // Walk Explorer frames in Z order. Other desktops can still have WS_VISIBLE set.
        let mut after = None;
        while let Ok(window) = FindWindowExW(None, after, w!("CabinetWClass"), None) {
            after = Some(window);
            if !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() {
                continue;
            }
            let mut cloaked = 0u32;
            DwmGetWindowAttribute(
                window,
                DWMWA_CLOAKED,
                std::ptr::from_mut(&mut cloaked).cast(),
                size_of::<u32>() as u32,
            )
            .ok()?;
            if cloaked != 0 {
                continue;
            }
            // The active tab is first in Z order. Older Explorer versions use the frame itself.
            let tab = FindWindowExW(Some(window), None, w!("ShellTabWindowClass"), None)
                .unwrap_or(window);
            return Some((window, tab));
        }
        None
    }
}

fn read_selection() -> WinResult<Selection> {
    let foreground = unsafe { GetForegroundWindow() };
    let Some((window, tab)) = front_tab() else {
        return Ok(Selection::default());
    };
    unsafe {
        let windows: IShellWindows = CoCreateInstance(&ShellWindows, None, CLSCTX_LOCAL_SERVER)?;
        for index in 0..windows.Count()? {
            let Ok(browser) = windows
                .Item(&index.into())
                .and_then(|item| item.cast::<IWebBrowser2>())
            else {
                continue;
            };
            if browser.HWND()?.0 != window.0 as isize {
                continue;
            }
            // All tabs share IWebBrowser2.HWND. IShellBrowser identifies the individual tab.
            let services: IServiceProvider = browser.cast()?;
            let shell: IShellBrowser = services.QueryService(&SID_STopLevelBrowser)?;
            if shell.GetWindow()? != tab {
                continue;
            }
            let view: IShellFolderViewDual = browser.Document()?.cast()?;
            let selected = view.SelectedItems()?;
            let count = selected.Count()?;
            let mut paths = Vec::new();
            for i in 0..count {
                let item = selected.Item(&i.into())?;
                if item.IsFileSystem()?.as_bool() && !item.IsFolder()?.as_bool() {
                    paths.push(item.Path()?.to_string());
                }
            }
            if front_tab() == Some((window, tab)) {
                // Raycast itself may have focus. Let the user verify the targets in that case.
                return Ok(Selection {
                    paths,
                    foreground: window == foreground && window == GetForegroundWindow(),
                });
            }
            break;
        }
    }
    Ok(Selection::default())
}
