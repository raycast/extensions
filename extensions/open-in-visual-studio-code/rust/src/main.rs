use raycast_rust_macros::raycast;
use windows::{
    core::{w, Interface, Result as WinResult},
    Win32::{
        Foundation::HWND,
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, IServiceProvider,
            CLSCTX_LOCAL_SERVER, COINIT_APARTMENTTHREADED,
        },
        UI::{
            Shell::{
                Folder2, IShellBrowser, IShellFolderViewDual, IShellWindows, IWebBrowser2,
                SID_STopLevelBrowser, ShellWindows,
            },
            WindowsAndMessaging::{FindWindowExW, FindWindowW, IsIconic, IsWindowVisible},
        },
    },
};

#[raycast]
fn explorer_paths() -> Result<Vec<String>, String> {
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
        let window = FindWindowW(w!("CabinetWClass"), None).ok()?;
        if !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() {
            return None;
        }
        // The active tab is first in Z order. Older Explorer versions use the frame itself.
        let tab =
            FindWindowExW(Some(window), None, w!("ShellTabWindowClass"), None).unwrap_or(window);
        Some((window, tab))
    }
}

fn read_selection() -> WinResult<Vec<String>> {
    let Some((window, tab)) = front_tab() else {
        return Ok(Vec::new());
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
                if item.IsFileSystem()?.as_bool() {
                    paths.push(item.Path()?.to_string());
                }
            }
            if count == 0 {
                let folder = view.Folder()?.cast::<Folder2>()?.Self_()?;
                if folder.IsFileSystem()?.as_bool() {
                    paths.push(folder.Path()?.to_string());
                }
            }
            if front_tab() == Some((window, tab)) {
                return Ok(paths);
            }
            break;
        }
    }
    Ok(Vec::new())
}
