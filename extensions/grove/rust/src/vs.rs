//! Running Visual Studio instances, found through the Running Object Table
//! ("!VisualStudio.DTE.<version>:<pid>"), and bringing their windows to the front.
//! An elevated Visual Studio is not visible from a process that is not elevated.

use std::thread::sleep;
use std::time::Duration;

use windows::core::{Interface, BSTR, GUID, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, RPC_E_CALL_REJECTED, RPC_E_SERVERCALL_RETRYLATER};
use windows::Win32::System::Com::{
    CoInitializeEx, CoTaskMemFree, CreateBindCtx, GetRunningObjectTable, IDispatch,
    COINIT_MULTITHREADED, DISPATCH_PROPERTYGET, DISPPARAMS,
};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_MENU,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindow,
    SetForegroundWindow, ShowWindow, SwitchToThisWindow, SW_RESTORE,
};

const DTE_PREFIX: &str = "!VisualStudio.DTE.";
/// Visual Studio rejects calls while it is busy (a modal dialog, for one); such calls are retried briefly.
const ATTEMPTS: usize = 5;
const RETRY_DELAY: Duration = Duration::from_millis(100);

/// The main window of the Visual Studio that has `solution` open, if any. `notes` collects what was seen.
pub fn find_open_solution(
    solution: &str,
    notes: &mut Vec<String>,
) -> windows::core::Result<Option<u64>> {
    let target = normalize(solution);
    let mut entries = 0;
    let mut open = Vec::new();
    let mut found = None;
    unsafe {
        // S_FALSE (already initialized) is fine; a different apartment model is too, for these calls.
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let table = GetRunningObjectTable(0)?;
        let context = CreateBindCtx(0)?;
        let monikers = table.EnumRunning()?;
        loop {
            let mut batch = [None];
            let mut fetched = 0;
            if monikers.Next(&mut batch, Some(&mut fetched)).is_err() || fetched == 0 {
                break;
            }
            let Some(moniker) = batch[0].take() else {
                break;
            };
            entries += 1;
            let Ok(name_ptr) = moniker.GetDisplayName(&context, None) else {
                continue;
            };
            let name = name_ptr.to_string().unwrap_or_default();
            CoTaskMemFree(Some(name_ptr.0 as *const _));
            if !name.starts_with(DTE_PREFIX) {
                continue;
            }
            let dte = match table
                .GetObject(&moniker)
                .and_then(|unknown| unknown.cast::<IDispatch>())
            {
                Ok(dte) => dte,
                Err(e) => {
                    notes.push(format!("{name}: {}", e.message()));
                    continue;
                }
            };
            let path = get_object(&dte, "Solution")
                .and_then(|s| get_string(&s, "FullName"))
                .unwrap_or_default();
            if path.is_empty() {
                notes.push(format!("{name}: no solution open (or VS did not answer)"));
                continue;
            }
            open.push(format!("{name} {path}"));
            if found.is_none() && normalize(&path) == target {
                let window = get_object(&dte, "MainWindow").and_then(|w| get_integer(&w, "HWnd"));
                found = Some(window.unwrap_or(0) as u64);
            }
        }
    }
    notes.push(format!(
        "{entries} ROT entries; open solutions: {}",
        if open.is_empty() {
            "none".to_string()
        } else {
            open.join(", ")
        }
    ));
    notes.push(match found {
        Some(window) => format!("match, window {window}"),
        None => "no match".to_string(),
    });
    Ok(found)
}

pub fn is_foreground(window: u64) -> bool {
    window != 0 && unsafe { GetForegroundWindow() } == hwnd(window)
}

/// Restores and brings a window to the front. A background process is normally not allowed to
/// take the foreground, so this tries, in order: SetForegroundWindow, borrowing the foreground
/// thread's input state (AttachThreadInput), an Alt key tap through SendInput (which makes this
/// process the last one to produce input), and SwitchToThisWindow.
pub fn activate(window: u64, notes: &mut Vec<String>) -> bool {
    let target = hwnd(window);
    unsafe {
        if window == 0 || !IsWindow(Some(target)).as_bool() {
            notes.push(format!("window {window} is gone"));
            return false;
        }
        notes.push(format!("foreground before: {:?}", GetForegroundWindow().0));
        if IsIconic(target).as_bool() {
            let _ = ShowWindow(target, SW_RESTORE);
            notes.push("restored".to_string());
        }
        let steps: [(&str, &dyn Fn() -> bool); 4] = [
            ("SetForegroundWindow", &|| {
                SetForegroundWindow(target).as_bool()
            }),
            ("AttachThreadInput", &|| {
                set_foreground_with_attached_input(target)
            }),
            ("Alt+SetForegroundWindow", &|| {
                tap_alt();
                SetForegroundWindow(target).as_bool()
            }),
            ("SwitchToThisWindow", &|| {
                SwitchToThisWindow(target, true);
                true
            }),
        ];
        for (name, step) in steps {
            let returned = step();
            let in_front = GetForegroundWindow() == target;
            notes.push(format!(
                "{name}={returned}/{}",
                if in_front { "fg" } else { "not fg" }
            ));
            if in_front {
                return true;
            }
        }
    }
    false
}

unsafe fn set_foreground_with_attached_input(target: HWND) -> bool {
    let foreground = GetForegroundWindow();
    let foreground_thread = GetWindowThreadProcessId(foreground, None);
    let current_thread = GetCurrentThreadId();
    if foreground_thread == 0
        || foreground_thread == current_thread
        || !windows::Win32::System::Threading::AttachThreadInput(
            current_thread,
            foreground_thread,
            true,
        )
        .as_bool()
    {
        return false;
    }
    let _ = BringWindowToTop(target);
    let result = SetForegroundWindow(target).as_bool();
    let _ = windows::Win32::System::Threading::AttachThreadInput(
        current_thread,
        foreground_thread,
        false,
    );
    result
}

unsafe fn tap_alt() {
    let key = |flags| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VK_MENU,
                dwFlags: flags,
                ..Default::default()
            },
        },
    };
    let inputs = [key(Default::default()), key(KEYEVENTF_KEYUP)];
    SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
}

fn hwnd(window: u64) -> HWND {
    HWND(window as isize as *mut _)
}

fn normalize(path: &str) -> String {
    path.trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

/// Reads a property through IDispatch, retrying while Visual Studio is busy.
unsafe fn get_property(object: &IDispatch, name: &str) -> Option<VARIANT> {
    let wide = HSTRING::from(name);
    let names = [PCWSTR(wide.as_ptr())];
    let mut id = 0;
    retry(|| object.GetIDsOfNames(&GUID::zeroed(), names.as_ptr(), 1, 0, &mut id)).ok()?;
    let params = DISPPARAMS::default();
    let mut value = VARIANT::default();
    retry(|| {
        object.Invoke(
            id,
            &GUID::zeroed(),
            0,
            DISPATCH_PROPERTYGET,
            &params,
            Some(&mut value),
            None,
            None,
        )
    })
    .ok()?;
    Some(value)
}

unsafe fn get_object(object: &IDispatch, name: &str) -> Option<IDispatch> {
    IDispatch::try_from(&get_property(object, name)?).ok()
}

unsafe fn get_string(object: &IDispatch, name: &str) -> Option<String> {
    String::try_from(&BSTR::try_from(&get_property(object, name)?).ok()?).ok()
}

unsafe fn get_integer(object: &IDispatch, name: &str) -> Option<i64> {
    i64::try_from(&get_property(object, name)?).ok()
}

fn retry(mut call: impl FnMut() -> windows::core::Result<()>) -> windows::core::Result<()> {
    let mut result = call();
    for _ in 1..ATTEMPTS {
        match &result {
            Err(e)
                if e.code() == RPC_E_CALL_REJECTED || e.code() == RPC_E_SERVERCALL_RETRYLATER =>
            {
                sleep(RETRY_DELAY);
                result = call();
            }
            _ => break,
        }
    }
    result
}
