use std::{
    collections::HashMap,
    ffi::c_void,
    mem::size_of,
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::PWSTR,
    Win32::{
        Foundation::{CloseHandle, BOOL, HWND, LPARAM, RPC_E_CHANGED_MODE},
        Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED},
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
                COINIT_MULTITHREADED,
            },
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::{
            Accessibility::*,
            Input::KeyboardAndMouse::{
                SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
                VIRTUAL_KEY, VK_MENU,
            },
            WindowsAndMessaging::*,
        },
    },
};

use crate::{
    ActiveTabResult, DuplicateCleanupResult, MuteAllResult, TabInfo, ToggleMuteResult, WindowInfo,
};

fn err_str(e: windows::core::Error) -> String {
    e.to_string()
}

struct ComGuard {
    should_uninit: bool,
}

impl ComGuard {
    fn init() -> Result<Self, String> {
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_ok() {
            Ok(Self {
                should_uninit: true,
            })
        } else if hr == RPC_E_CHANGED_MODE {
            Ok(Self {
                should_uninit: false,
            })
        } else {
            Err(windows::core::Error::from(hr).to_string())
        }
    }
}

impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.should_uninit {
            unsafe {
                CoUninitialize();
            }
        }
    }
}

pub(crate) fn normalize_path(path: &str) -> String {
    path.trim()
        .trim_start_matches(r"\\?\")
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

fn is_cloaked(hwnd: HWND) -> bool {
    let mut cloaked: u32 = 0;
    let res = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            &mut cloaked as *mut u32 as *mut c_void,
            size_of::<u32>() as u32,
        )
    };
    res.is_ok() && cloaked != 0
}

fn window_title(hwnd: HWND) -> String {
    let len = unsafe { GetWindowTextLengthW(hwnd) };
    if len <= 0 {
        return String::new();
    }
    let mut buf = vec![0u16; (len as usize) + 1];
    let copied = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..copied.max(0) as usize])
}

fn window_class(hwnd: HWND) -> String {
    let mut buf = [0u16; 128];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

fn process_id(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
    }
    pid
}

fn process_image_path(pid: u32) -> Option<String> {
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
    let mut buf = vec![0u16; 4096];
    let mut len = buf.len() as u32;
    let res = unsafe {
        QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len)
    };
    unsafe {
        let _ = CloseHandle(handle);
    }
    if res.is_ok() {
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    } else {
        None
    }
}

struct WindowSearch {
    executable: String,
    windows: Vec<HWND>,
}

unsafe extern "system" fn collect_edge_window(hwnd: HWND, data: LPARAM) -> BOOL {
    let search = &mut *(data.0 as *mut WindowSearch);
    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }
    if let Ok(owner) = GetWindow(hwnd, GW_OWNER) {
        if !owner.0.is_null() {
            return BOOL(1);
        }
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }
    if is_cloaked(hwnd) {
        return BOOL(1);
    }
    if window_class(hwnd) != "Chrome_WidgetWin_1" {
        return BOOL(1);
    }
    if GetWindowTextLengthW(hwnd) <= 0 {
        return BOOL(1);
    }
    let pid = process_id(hwnd);
    let Some(exe) = process_image_path(pid) else {
        return BOOL(1);
    };
    let norm = normalize_path(&exe);
    if !norm.ends_with("\\msedge.exe") {
        return BOOL(1);
    }
    if !search.executable.is_empty() && norm != search.executable {
        return BOOL(1);
    }
    search.windows.push(hwnd);
    BOOL(1)
}

fn find_edge_windows(executable: &str) -> Result<Vec<HWND>, String> {
    let mut search = WindowSearch {
        executable: normalize_path(executable),
        windows: Vec::new(),
    };
    unsafe {
        let res = EnumWindows(
            Some(collect_edge_window),
            LPARAM(&mut search as *mut WindowSearch as isize),
        );
        if let Err(e) = res {
            if search.windows.is_empty() {
                return Err(format!("{e} (collected={})", search.windows.len()));
            }
        }
    }
    Ok(search.windows)
}

fn send_alt_tap() {
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(VK_MENU.0),
                    ..Default::default()
                },
            },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(VK_MENU.0),
                    dwFlags: KEYEVENTF_KEYUP,
                    ..Default::default()
                },
            },
        },
    ];
    unsafe {
        let _ = SendInput(&inputs, size_of::<INPUT>() as i32);
    }
}

fn restore_if_minimized(hwnd: HWND) -> Result<bool, String> {
    unsafe {
        if !IsIconic(hwnd).as_bool() {
            return Ok(false);
        }
        let mut placement = WINDOWPLACEMENT {
            length: size_of::<WINDOWPLACEMENT>() as u32,
            ..Default::default()
        };
        GetWindowPlacement(hwnd, &mut placement).map_err(err_str)?;
        let mode = if placement.flags.contains(WPF_RESTORETOMAXIMIZED) {
            SW_SHOWMAXIMIZED
        } else {
            SW_RESTORE
        };
        let _ = ShowWindow(hwnd, mode);
        let deadline = Instant::now() + Duration::from_millis(500);
        while IsIconic(hwnd).as_bool() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(15));
        }
        Ok(true)
    }
}

fn focus_hwnd(hwnd: HWND) -> Result<bool, String> {
    if !unsafe { IsWindow(hwnd).as_bool() } {
        return Err("Edge window is no longer open.".into());
    }
    let was_minimized = restore_if_minimized(hwnd)?;
    unsafe {
        if GetForegroundWindow() != hwnd {
            let _ = BringWindowToTop(hwnd);
            let _ = SetForegroundWindow(hwnd);
            if GetForegroundWindow() != hwnd {
                send_alt_tap();
                let _ = BringWindowToTop(hwnd);
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }
    Ok(was_minimized)
}

pub(crate) fn clean_tab_title(raw: &str) -> String {
    let mut t = raw.replace('\u{200B}', "").trim().to_string();
    let static_suffixes = [
        " - audio playing",
        " - audio muted",
        " - playing audio",
        " - muted",
        " - video playing in picture-in-picture mode",
        " - sleeping tab",
        " - sleeping",
        " - pinned",
        " - memory saver",
    ];
    let marker_suffixes = [
        " - high memory usage - ",
        " - memory usage - ",
        " - inactive tab - ",
    ];

    // All Edge metadata suffixes are ASCII, so ASCII-only lowercasing preserves exact UTF-8
    // byte offsets even when the tab title contains multi-byte Unicode like `ẞ` or `İ`.
    loop {
        let mut changed = false;
        let ascii_lower = t.to_ascii_lowercase();
        for suffix in static_suffixes {
            if ascii_lower.ends_with(suffix) {
                t.truncate(t.len() - suffix.len());
                t = t.trim().to_string();
                changed = true;
                break;
            }
        }
        if changed {
            continue;
        }
        for marker in marker_suffixes {
            if let Some(pos) = ascii_lower.rfind(marker) {
                t.truncate(pos);
                t = t.trim().to_string();
                changed = true;
                break;
            }
        }
        if !changed {
            break;
        }
    }
    t
}

/// Normalizes a URL for duplicate comparison while preserving case-sensitive
/// paths, query parameters, and hash routes (such as `/Report` vs `/report` or `#/inbox` vs `#/sent`).
pub(crate) fn normalize_url_for_dedup(url: &str) -> String {
    let trimmed = url.trim();
    let Some(scheme_end) = trimmed.find("://") else {
        return trimmed.to_string();
    };
    let scheme = trimmed[..scheme_end].to_ascii_lowercase();
    let rest = &trimmed[scheme_end + 3..];
    let authority_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..authority_end];
    let suffix = &rest[authority_end..];

    let (userinfo, hostport) = match authority.rfind('@') {
        Some(at) => (&authority[..=at], &authority[at + 1..]),
        None => ("", authority),
    };

    let normalized_hostport = if hostport.starts_with('[') {
        // IPv6 literal, optionally followed by :port
        match hostport.rfind("]:") {
            Some(idx) => {
                let host = hostport[..=idx].to_ascii_lowercase();
                let port = &hostport[idx + 2..];
                if (scheme == "http" && port == "80") || (scheme == "https" && port == "443") {
                    host
                } else {
                    format!("{host}:{port}")
                }
            }
            None => hostport.to_ascii_lowercase(),
        }
    } else {
        match hostport.rsplit_once(':') {
            Some((host, port)) if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => {
                let host_l = host.to_ascii_lowercase();
                if (scheme == "http" && port == "80") || (scheme == "https" && port == "443") {
                    host_l
                } else {
                    format!("{host_l}:{port}")
                }
            }
            _ => hostport.to_ascii_lowercase(),
        }
    };

    // Strip a bare trailing "/" only when there is no path segment (keep case-sensitive paths, queries, and hashes)
    let normalized_suffix = if suffix == "/" {
        ""
    } else if let Some(after_slash) = suffix.strip_prefix('/') {
        if after_slash.starts_with('?') || after_slash.starts_with('#') {
            after_slash
        } else {
            suffix
        }
    } else {
        suffix
    };

    format!("{scheme}://{userinfo}{normalized_hostport}{normalized_suffix}")
}

fn looks_like_url(s: &str) -> bool {
    let s = s.trim();
    if s.is_empty() || s.contains(' ') {
        return false;
    }
    let lower = s.to_lowercase();
    lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("edge://")
        || lower.starts_with("chrome://")
        || lower.starts_with("file://")
        || lower.starts_with("about:")
        || s.contains('.')
        || lower.starts_with("localhost")
}

fn normalize_url(val: &str) -> String {
    let val = val.trim();
    if val.is_empty() {
        return String::new();
    }
    if val.contains("://") || val.to_lowercase().starts_with("about:") {
        return val.to_string();
    }
    if looks_like_url(val) {
        return format!("https://{val}");
    }
    val.to_string()
}

unsafe fn element_name(el: &IUIAutomationElement) -> String {
    el.CurrentName()
        .map(|s| s.to_string().trim().to_string())
        .unwrap_or_default()
}

unsafe fn element_class(el: &IUIAutomationElement) -> String {
    el.CurrentClassName()
        .map(|s| s.to_string())
        .unwrap_or_default()
}

unsafe fn is_tab_selected(el: &IUIAutomationElement) -> bool {
    el.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId)
        .and_then(|p| p.CurrentIsSelected())
        .map(|b| b.as_bool())
        .unwrap_or(false)
}

unsafe fn select_tab_element(el: &IUIAutomationElement) -> Result<(), String> {
    if let Ok(pat) =
        el.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId)
    {
        pat.Select().map_err(err_str)?;
        return Ok(());
    }
    if let Ok(pat) = el.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
        pat.Invoke().map_err(err_str)?;
        return Ok(());
    }
    Err("Tab does not support selection or invocation.".into())
}

unsafe fn invoke_button(btn: &IUIAutomationElement) -> Result<(), String> {
    let pat = btn
        .GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
        .map_err(err_str)?;
    pat.Invoke().map_err(err_str)
}

unsafe fn find_close_button(
    automation: &IUIAutomation,
    tab: &IUIAutomationElement,
) -> Option<IUIAutomationElement> {
    let walker = automation.RawViewWalker().ok()?;
    let mut child = walker.GetFirstChildElement(tab).ok();
    let mut name_fallback: Option<IUIAutomationElement> = None;

    while let Some(el) = child {
        if el.CurrentControlType().ok() == Some(UIA_ButtonControlTypeId) {
            let cls = element_class(&el);
            if cls.eq_ignore_ascii_case("EdgeTabCloseButton")
                || cls.eq_ignore_ascii_case("TabCloseButton")
            {
                return Some(el);
            }
            if name_fallback.is_none() && element_name(&el).to_lowercase().contains("close") {
                name_fallback = Some(el.clone());
            }
        }
        child = walker.GetNextSiblingElement(&el).ok();
    }
    name_fallback
}

unsafe fn is_element_visible_on_screen(el: &IUIAutomationElement) -> bool {
    let offscreen = el
        .CurrentIsOffscreen()
        .map(|b| b.as_bool())
        .unwrap_or(true);
    if offscreen {
        return false;
    }
    el.CurrentBoundingRectangle()
        .map(|r| (r.right - r.left) > 0 && (r.bottom - r.top) > 0)
        .unwrap_or(false)
}

unsafe fn find_mute_button(
    automation: &IUIAutomation,
    tab: &IUIAutomationElement,
) -> Option<IUIAutomationElement> {
    if let Ok(ctrl) = automation.ControlViewWalker() {
        let mut child = ctrl.GetFirstChildElement(tab).ok();
        while let Some(el) = child {
            if el.CurrentControlType().ok() == Some(UIA_ButtonControlTypeId) {
                let cls = element_class(&el);
                let name = element_name(&el).to_lowercase();
                if cls.eq_ignore_ascii_case("AlertIndicatorButton")
                    || name.contains("mute")
                    || name.contains("audio")
                {
                    return Some(el);
                }
            }
            child = ctrl.GetNextSiblingElement(&el).ok();
        }
    }

    if let Ok(raw) = automation.RawViewWalker() {
        let mut child = raw.GetFirstChildElement(tab).ok();
        while let Some(el) = child {
            if el.CurrentControlType().ok() == Some(UIA_ButtonControlTypeId) {
                let cls = element_class(&el);
                if cls.eq_ignore_ascii_case("AlertIndicatorButton")
                    && is_element_visible_on_screen(&el)
                {
                    return Some(el);
                }
            }
            child = raw.GetNextSiblingElement(&el).ok();
        }
    }
    None
}

unsafe fn detect_tab_audio_state(
    automation: &IUIAutomation,
    tab: &IUIAutomationElement,
    raw_name: &str,
) -> String {
    let lower = raw_name.to_lowercase();
    if lower.contains("audio muted") || lower.contains(" - muted") {
        return "muted".into();
    }
    if lower.contains("audio playing") || lower.contains("playing audio") {
        return "playing".into();
    }

    if let Ok(ctrl) = automation.ControlViewWalker() {
        let mut child = ctrl.GetFirstChildElement(tab).ok();
        while let Some(el) = child {
            if el.CurrentControlType().ok() == Some(UIA_ButtonControlTypeId) {
                let cls = element_class(&el);
                let name = element_name(&el).to_lowercase();
                if cls.eq_ignore_ascii_case("AlertIndicatorButton") || name.contains("mute") {
                    if name.contains("unmute") {
                        return "muted".into();
                    }
                    if name.contains("mute") {
                        return "playing".into();
                    }
                }
            }
            child = ctrl.GetNextSiblingElement(&el).ok();
        }
    }
    "none".into()
}

unsafe fn inspect_window_chrome(
    automation: &IUIAutomation,
    hwnd: HWND,
    tabs_needed: bool,
) -> Result<(Vec<TabInfo>, String, String), String> {
    let root = automation.ElementFromHandle(hwnd).map_err(err_str)?;
    let cache = automation.CreateCacheRequest().map_err(err_str)?;
    cache
        .AddProperty(UIA_ControlTypePropertyId)
        .map_err(err_str)?;
    cache.AddProperty(UIA_NamePropertyId).map_err(err_str)?;
    cache
        .AddProperty(UIA_AutomationIdPropertyId)
        .map_err(err_str)?;
    cache.SetTreeScope(TreeScope_Element).map_err(err_str)?;
    let true_cond = automation.CreateTrueCondition().map_err(err_str)?;

    let mut stack = vec![root];
    let mut tabs = Vec::new();
    let mut active_url = String::new();
    let mut fallback_edit_url = String::new();
    let mut active_tab_title = String::new();
    let mut visited = 0usize;

    while let Some(parent) = stack.pop() {
        visited += 1;
        if visited > 1200 {
            break;
        }
        let children_vec: Vec<IUIAutomationElement> =
            if let Ok(children) = parent.FindAllBuildCache(TreeScope_Children, &true_cond, &cache) {
                let count = children.Length().unwrap_or(0);
                (0..count).filter_map(|i| children.GetElement(i).ok()).collect()
            } else {
                Vec::new()
            };

        let mut next_nodes = Vec::with_capacity(children_vec.len());

        for el in children_vec {
            let Ok(kind) = el.CachedControlType() else {
                continue;
            };
            if kind == UIA_DocumentControlTypeId {
                continue;
            }
            if tabs_needed && kind == UIA_TabItemControlTypeId {
                let raw_name = el
                    .CachedName()
                    .map(|s| s.to_string().trim().to_string())
                    .unwrap_or_default();
                if !raw_name.is_empty() {
                    let selected = is_tab_selected(&el);
                    let audio = detect_tab_audio_state(automation, &el, &raw_name);
                    let pinned = raw_name.to_lowercase().contains(" - pinned");
                    if selected && active_tab_title.is_empty() {
                        active_tab_title = clean_tab_title(&raw_name);
                    }
                    tabs.push(TabInfo {
                        index: tabs.len() as i32,
                        title: raw_name,
                        selected,
                        audio,
                        pinned,
                    });
                }
                continue;
            }
            if kind == UIA_EditControlTypeId && active_url.is_empty() {
                let auto_id = el
                    .CachedAutomationId()
                    .map(|s| s.to_string())
                    .unwrap_or_default();
                let name = el.CachedName().map(|s| s.to_string()).unwrap_or_default();
                if let Ok(val_pat) =
                    el.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
                {
                    if let Ok(val) = val_pat.CurrentValue() {
                        let val_str = val.to_string();
                        let trimmed = val_str.trim();
                        if !trimmed.is_empty() {
                            let auto_l = auto_id.to_lowercase();
                            let name_l = name.to_lowercase();
                            let is_addr = auto_id == "view_1017"
                                || auto_id == "view_1022"
                                || auto_l.contains("address")
                                || name_l.contains("address")
                                || name_l.contains("url");
                            if is_addr {
                                active_url = normalize_url(trimmed);
                            } else if fallback_edit_url.is_empty() && looks_like_url(trimmed) {
                                fallback_edit_url = normalize_url(trimmed);
                            }
                        }
                    }
                }
                continue;
            }
            next_nodes.push(el);
        }

        // Push in reverse so DFS visits left-to-right / top-to-bottom order
        for node in next_nodes.into_iter().rev() {
            stack.push(node);
        }
    }

    if active_url.is_empty() && !fallback_edit_url.is_empty() {
        active_url = fallback_edit_url;
    }

    // Minimized Edge windows mark their tab strip non-control, so ControlView/FindAll returns 0 tabs;
    // RawViewWalker still traverses every TabItem cleanly in ~20ms without restoring the window.
    if tabs_needed && tabs.is_empty() {
        if let Ok(walker) = automation.RawViewWalker() {
            let mut wstack = vec![automation.ElementFromHandle(hwnd).map_err(err_str)?];
            let mut wvisited = 0usize;
            while let Some(el) = wstack.pop() {
                wvisited += 1;
                if wvisited > 2000 {
                    break;
                }
                let Ok(kind) = el.CurrentControlType() else {
                    continue;
                };
                if kind == UIA_DocumentControlTypeId {
                    continue;
                }
                if kind == UIA_TabItemControlTypeId {
                    let raw_name = element_name(&el);
                    if !raw_name.is_empty() {
                        let selected = is_tab_selected(&el);
                        let audio = detect_tab_audio_state(automation, &el, &raw_name);
                        let pinned = raw_name.to_lowercase().contains(" - pinned");
                        if selected && active_tab_title.is_empty() {
                            active_tab_title = clean_tab_title(&raw_name);
                        }
                        tabs.push(TabInfo {
                            index: tabs.len() as i32,
                            title: raw_name,
                            selected,
                            audio,
                            pinned,
                        });
                    }
                    continue;
                }
                if kind == UIA_EditControlTypeId && active_url.is_empty() {
                    let auto_id = el.CurrentAutomationId().map(|s| s.to_string()).unwrap_or_default();
                    let name = element_name(&el);
                    if let Ok(val_pat) =
                        el.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
                    {
                        if let Ok(val) = val_pat.CurrentValue() {
                            let val_str = val.to_string();
                            let trimmed = val_str.trim();
                            if !trimmed.is_empty() {
                                let auto_l = auto_id.to_lowercase();
                                let name_l = name.to_lowercase();
                                if auto_id == "view_1017"
                                    || auto_id == "view_1022"
                                    || auto_l.contains("address")
                                    || name_l.contains("address")
                                    || name_l.contains("url")
                                {
                                    active_url = normalize_url(trimmed);
                                }
                            }
                        }
                    }
                    continue;
                }
                let mut kids = Vec::new();
                let mut child = walker.GetFirstChildElement(&el).ok();
                while let Some(c) = child {
                    kids.push(c.clone());
                    child = walker.GetNextSiblingElement(&c).ok();
                }
                for kid in kids.into_iter().rev() {
                    wstack.push(kid);
                }
            }
        }
    }

    Ok((tabs, active_url, active_tab_title))
}

unsafe fn find_tab_elements(
    automation: &IUIAutomation,
    hwnd: HWND,
) -> Result<Vec<(IUIAutomationElement, String)>, String> {
    let root = automation.ElementFromHandle(hwnd).map_err(err_str)?;
    let cache = automation.CreateCacheRequest().map_err(err_str)?;
    cache
        .AddProperty(UIA_ControlTypePropertyId)
        .map_err(err_str)?;
    cache.AddProperty(UIA_NamePropertyId).map_err(err_str)?;
    cache.SetTreeScope(TreeScope_Element).map_err(err_str)?;
    let true_cond = automation.CreateTrueCondition().map_err(err_str)?;

    let mut stack = vec![root];
    let mut tabs = Vec::new();
    let mut visited = 0usize;

    while let Some(parent) = stack.pop() {
        visited += 1;
        if visited > 1200 {
            break;
        }
        let children_vec: Vec<IUIAutomationElement> =
            if let Ok(children) = parent.FindAllBuildCache(TreeScope_Children, &true_cond, &cache) {
                let count = children.Length().unwrap_or(0);
                (0..count).filter_map(|i| children.GetElement(i).ok()).collect()
            } else {
                Vec::new()
            };

        let mut next_nodes = Vec::with_capacity(children_vec.len());

        for el in children_vec {
            let Ok(kind) = el.CachedControlType() else {
                continue;
            };
            if kind == UIA_DocumentControlTypeId {
                continue;
            }
            if kind == UIA_TabItemControlTypeId {
                let raw_name = el
                    .CachedName()
                    .map(|s| s.to_string().trim().to_string())
                    .unwrap_or_default();
                if !raw_name.is_empty() {
                    tabs.push((el, raw_name));
                }
                continue;
            }
            next_nodes.push(el);
        }

        for node in next_nodes.into_iter().rev() {
            stack.push(node);
        }
    }

    if tabs.is_empty() {
        if let Ok(walker) = automation.RawViewWalker() {
            let mut wstack = vec![automation.ElementFromHandle(hwnd).map_err(err_str)?];
            let mut wvisited = 0usize;
            while let Some(el) = wstack.pop() {
                wvisited += 1;
                if wvisited > 2000 {
                    break;
                }
                let Ok(kind) = el.CurrentControlType() else {
                    continue;
                };
                if kind == UIA_DocumentControlTypeId {
                    continue;
                }
                if kind == UIA_TabItemControlTypeId {
                    let raw_name = element_name(&el);
                    if !raw_name.is_empty() {
                        tabs.push((el, raw_name));
                    }
                    continue;
                }
                let mut kids = Vec::new();
                let mut child = walker.GetFirstChildElement(&el).ok();
                while let Some(c) = child {
                    kids.push(c.clone());
                    child = walker.GetNextSiblingElement(&c).ok();
                }
                for kid in kids.into_iter().rev() {
                    wstack.push(kid);
                }
            }
        }
    }

    Ok(tabs)
}

unsafe fn wait_for_tab_elements(
    automation: &IUIAutomation,
    hwnd: HWND,
    attempts: usize,
) -> Result<Vec<(IUIAutomationElement, String)>, String> {
    let mut tabs = Vec::new();
    for _ in 0..attempts {
        tabs = find_tab_elements(automation, hwnd)?;
        if !tabs.is_empty() {
            return Ok(tabs);
        }
        thread::sleep(Duration::from_millis(40));
    }
    Ok(tabs)
}

pub(crate) fn match_tab_index(
    names: &[String],
    tab_index: i32,
    tab_title: &str,
    allow_index_fallback: bool,
) -> Option<usize> {
    let clean_target = clean_tab_title(tab_title);

    if !tab_title.trim().is_empty() {
        // 1. Exact raw name match
        let exact_matches: Vec<usize> = names
            .iter()
            .enumerate()
            .filter(|(_, n)| n.as_str() == tab_title)
            .map(|(idx, _)| idx)
            .collect();
        if !exact_matches.is_empty() {
            if exact_matches.len() == 1 {
                return Some(exact_matches[0]);
            }
            if tab_index >= 0 && exact_matches.contains(&(tab_index as usize)) {
                return Some(tab_index as usize);
            }
            if allow_index_fallback {
                return exact_matches
                    .into_iter()
                    .min_by_key(|idx| (*idx as i32 - tab_index).abs());
            }
            // Multiple tabs share this exact title and the saved index no longer matches:
            // refuse to guess on destructive/mutating actions.
            return None;
        }

        // 2. Exact cleaned-title match (case-insensitive)
        if !clean_target.is_empty() {
            let clean_matches: Vec<usize> = names
                .iter()
                .enumerate()
                .filter(|(_, n)| clean_tab_title(n).eq_ignore_ascii_case(&clean_target))
                .map(|(idx, _)| idx)
                .collect();
            if !clean_matches.is_empty() {
                if clean_matches.len() == 1 {
                    return Some(clean_matches[0]);
                }
                if tab_index >= 0 && clean_matches.contains(&(tab_index as usize)) {
                    return Some(tab_index as usize);
                }
                if allow_index_fallback {
                    return clean_matches
                        .into_iter()
                        .min_by_key(|idx| (*idx as i32 - tab_index).abs());
                }
                return None;
            }
        }
    }

    // Never fall back to index for destructive/mutating actions
    if allow_index_fallback && tab_title.trim().is_empty() && tab_index >= 0 {
        let idx = tab_index as usize;
        if idx < names.len() {
            return Some(idx);
        }
    }

    None
}

pub fn list_tabs(executable: &str) -> Result<Vec<WindowInfo>, String> {
    let _com = ComGuard::init().map_err(|e| format!("CoInitializeEx: {e}"))?;
    let automation: IUIAutomation = unsafe {
        CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("CoCreateInstance: {e}"))?
    };
    let hwnds = find_edge_windows(executable).map_err(|e| format!("find_edge_windows: {e}"))?;
    let mut result = Vec::with_capacity(hwnds.len());

    for hwnd in hwnds {
        let title = window_title(hwnd);
        let pid = process_id(hwnd);
        let minimized = unsafe { IsIconic(hwnd).as_bool() };
        let (tabs, active_url, active_tab_title) =
            unsafe { inspect_window_chrome(&automation, hwnd, true) }
                .unwrap_or_else(|_| (Vec::new(), String::new(), String::new()));

        result.push(WindowInfo {
            hwnd: hwnd.0 as isize as i64,
            pid,
            title,
            minimized,
            active_url,
            active_tab_title,
            tabs,
        });
    }

    Ok(result)
}

pub fn active_tab(executable: &str) -> Result<ActiveTabResult, String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };
    let hwnds = find_edge_windows(executable)?;
    if hwnds.is_empty() {
        return Ok(ActiveTabResult {
            found: false,
            hwnd: None,
            title: None,
            active_tab_title: None,
            minimized: None,
            url: None,
        });
    }

    let target = hwnds
        .iter()
        .copied()
        .find(|h| !unsafe { IsIconic(*h).as_bool() })
        .unwrap_or(hwnds[0]);

    let title = window_title(target);
    let minimized = unsafe { IsIconic(target).as_bool() };
    let (_, active_url, active_tab_title) =
        unsafe { inspect_window_chrome(&automation, target, true) }
            .unwrap_or_else(|_| (Vec::new(), String::new(), String::new()));

    Ok(ActiveTabResult {
        found: true,
        hwnd: Some(target.0 as isize as i64),
        title: Some(title),
        active_tab_title: Some(active_tab_title),
        minimized: Some(minimized),
        url: Some(active_url),
    })
}

pub fn focus_window(hwnd_val: i64) -> Result<bool, String> {
    let hwnd = HWND(hwnd_val as isize as *mut c_void);
    focus_hwnd(hwnd)
}

pub fn activate_tab(hwnd_val: i64, tab_index: i32, tab_title: &str) -> Result<bool, String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };
    let hwnd = HWND(hwnd_val as isize as *mut c_void);
    let was_minimized = focus_hwnd(hwnd)?;

    let attempts = if was_minimized { 15 } else { 3 };
    let tabs = unsafe { wait_for_tab_elements(&automation, hwnd, attempts)? };
    let names: Vec<String> = tabs.iter().map(|(_, n)| n.clone()).collect();
    let Some(idx) = match_tab_index(&names, tab_index, tab_title, true) else {
        return Err("Could not find that tab in Microsoft Edge. Refresh the list and try again.".into());
    };

    unsafe {
        select_tab_element(&tabs[idx].0)?;
    }
    let _ = focus_hwnd(hwnd);
    Ok(was_minimized)
}

pub fn close_tab(hwnd_val: i64, tab_index: i32, tab_title: &str) -> Result<(), String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };
    let hwnd = HWND(hwnd_val as isize as *mut c_void);
    if !unsafe { IsWindow(hwnd).as_bool() } {
        return Err("Edge window is no longer open.".into());
    }

    let mut tabs = unsafe { find_tab_elements(&automation, hwnd)? };
    if tabs.is_empty() && unsafe { IsIconic(hwnd).as_bool() } {
        let _ = restore_if_minimized(hwnd)?;
        tabs = unsafe { wait_for_tab_elements(&automation, hwnd, 15)? };
    }

    let before_count = tabs.len();
    let names: Vec<String> = tabs.iter().map(|(_, n)| n.clone()).collect();
    // Strict match only: never close a different tab if the list is stale
    let Some(idx) = match_tab_index(&names, tab_index, tab_title, false) else {
        return Err("Could not safely identify that tab in Edge. Refresh the list and try again.".into());
    };

    let chosen = tabs[idx].0.clone();
    let previous_selected = tabs
        .iter()
        .enumerate()
        .find(|(i, (el, _))| *i != idx && unsafe { is_tab_selected(el) })
        .map(|(_, (el, _))| el.clone());

    let mut switched = false;
    unsafe {
        let close_btn = find_close_button(&automation, &chosen);
        let visible = close_btn
            .as_ref()
            .map(|b| is_element_visible_on_screen(b))
            .unwrap_or(false);

        if let Some(btn) = close_btn.filter(|_| visible) {
            invoke_button(&btn)?;
        } else {
            select_tab_element(&chosen)?;
            switched = true;
            thread::sleep(Duration::from_millis(60));
            let btn = find_close_button(&automation, &chosen)
                .ok_or_else(|| "This tab has no close button (it may be pinned).".to_string())?;
            invoke_button(&btn)?;
        }
    }

    let mut closed = wait_until_tab_count_drops(&automation, hwnd, before_count);

    // Retry once by selecting the tab if Edge ignored an offscreen close button
    if !closed && !switched {
        unsafe {
            if select_tab_element(&chosen).is_ok() {
                switched = true;
                thread::sleep(Duration::from_millis(60));
                if let Some(btn) = find_close_button(&automation, &chosen) {
                    let _ = invoke_button(&btn);
                }
            }
        }
        closed = wait_until_tab_count_drops(&automation, hwnd, before_count);
    }

    if switched {
        if let Some(prev) = previous_selected {
            unsafe {
                let _ = select_tab_element(&prev);
            }
        }
    }

    if !closed {
        return Err("Microsoft Edge did not close that tab.".into());
    }

    Ok(())
}

fn wait_until_tab_count_drops(
    automation: &IUIAutomation,
    hwnd: HWND,
    before_count: usize,
) -> bool {
    let deadline = Instant::now() + Duration::from_millis(300);
    while Instant::now() < deadline {
        if !unsafe { IsWindow(hwnd).as_bool() } {
            // Closing the last tab closes the window itself
            return true;
        }
        if let Ok(after) = unsafe { find_tab_elements(automation, hwnd) } {
            if after.len() < before_count {
                return true;
            }
        }
        thread::sleep(Duration::from_millis(35));
    }
    false
}

pub fn toggle_mute_tab(
    hwnd_val: i64,
    tab_index: i32,
    tab_title: &str,
) -> Result<ToggleMuteResult, String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };
    let hwnd = HWND(hwnd_val as isize as *mut c_void);
    if !unsafe { IsWindow(hwnd).as_bool() } {
        return Err("Edge window is no longer open.".into());
    }

    let mut tabs = unsafe { find_tab_elements(&automation, hwnd)? };
    if tabs.is_empty() && unsafe { IsIconic(hwnd).as_bool() } {
        let _ = restore_if_minimized(hwnd)?;
        tabs = unsafe { wait_for_tab_elements(&automation, hwnd, 15)? };
    }

    let names: Vec<String> = tabs.iter().map(|(_, n)| n.clone()).collect();
    let Some(idx) = match_tab_index(&names, tab_index, tab_title, false) else {
        return Err("Could not safely identify that tab in Edge. Refresh the list and try again.".into());
    };

    unsafe {
        let mute_btn = find_mute_button(&automation, &tabs[idx].0)
            .ok_or_else(|| "This tab isn't playing or muting audio.".to_string())?;
        let was_muted = element_name(&mute_btn).to_lowercase().contains("unmute");
        invoke_button(&mute_btn)?;
        Ok(ToggleMuteResult { muted: !was_muted })
    }
}

pub fn mute_all_playing(executable: &str) -> Result<MuteAllResult, String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };
    let mut muted_titles = Vec::new();
    let mut unchecked_minimized_windows = 0i32;

    for hwnd in find_edge_windows(executable)? {
        let minimized = unsafe { IsIconic(hwnd).as_bool() };
        let tabs = match unsafe { find_tab_elements(&automation, hwnd) } {
            Ok(t) => t,
            Err(_) => {
                if minimized {
                    unchecked_minimized_windows += 1;
                }
                continue;
            }
        };
        if tabs.is_empty() && minimized {
            unchecked_minimized_windows += 1;
            continue;
        }
        for (tab, raw_name) in tabs {
            unsafe {
                let Some(mute_btn) = find_mute_button(&automation, &tab) else {
                    continue;
                };
                let is_unmute = element_name(&mute_btn).to_lowercase().contains("unmute");
                if !is_unmute && invoke_button(&mute_btn).is_ok() {
                    muted_titles.push(clean_tab_title(&raw_name));
                }
            }
        }
    }

    Ok(MuteAllResult {
        muted_count: muted_titles.len() as i32,
        titles: muted_titles,
        unchecked_minimized_windows,
    })
}

unsafe fn read_address_bar_url(automation: &IUIAutomation, hwnd: HWND) -> String {
    inspect_window_chrome(automation, hwnd, false)
        .map(|(_, url, _)| url)
        .unwrap_or_default()
}

/// Selects `el` in `hwnd`, confirms it is selected both before and after reading the address bar,
/// and returns its live URL (or `None` if selection could not be confirmed).
unsafe fn confirm_tab_live_url(
    automation: &IUIAutomation,
    hwnd: HWND,
    el: &IUIAutomationElement,
) -> Option<String> {
    if !is_tab_selected(el) {
        if select_tab_element(el).is_err() {
            return None;
        }
        let deadline = Instant::now() + Duration::from_millis(250);
        while !is_tab_selected(el) {
            if Instant::now() >= deadline {
                return None;
            }
            thread::sleep(Duration::from_millis(20));
        }
        thread::sleep(Duration::from_millis(40));
    }

    if !is_tab_selected(el) {
        return None;
    }
    let url = read_address_bar_url(automation, hwnd);
    if url.is_empty() || !is_tab_selected(el) {
        return None;
    }
    Some(url)
}

/// Closes duplicate open tabs across visible Edge windows after confirming every candidate tab's
/// live URL directly from Edge's address bar. Never closes pinned tabs, currently active tabs,
/// or tabs whose live URL cannot be re-confirmed right before closing.
pub fn close_duplicate_tabs(executable: &str) -> Result<DuplicateCleanupResult, String> {
    let _com = ComGuard::init()?;
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(err_str)? };

    struct ScannedTab {
        win_idx: usize,
        hwnd: HWND,
        tab_index: usize,
        clean_title: String,
        selected: bool,
        pinned: bool,
        live_url: Option<String>,
        element: IUIAutomationElement,
    }

    let hwnds = find_edge_windows(executable)?;
    let mut unchecked_minimized_windows = 0i32;
    let mut windows_original_selected: HashMap<isize, IUIAutomationElement> = HashMap::new();
    let mut all_tabs: Vec<ScannedTab> = Vec::new();

    for (win_idx, hwnd) in hwnds.into_iter().enumerate() {
        if unsafe { IsIconic(hwnd).as_bool() } {
            unchecked_minimized_windows += 1;
            continue;
        }
        let Ok(tab_els) = (unsafe { find_tab_elements(&automation, hwnd) }) else {
            continue;
        };
        let active_url = unsafe { read_address_bar_url(&automation, hwnd) };

        for (tab_index, (el, raw_name)) in tab_els.into_iter().enumerate() {
            let selected = unsafe { is_tab_selected(&el) };
            let pinned = raw_name.to_ascii_lowercase().contains(" - pinned");
            let clean_title = clean_tab_title(&raw_name);
            if selected {
                windows_original_selected.insert(hwnd.0 as isize, el.clone());
            }
            let live_url = if selected && !active_url.is_empty() && unsafe { is_tab_selected(&el) }
            {
                Some(active_url.clone())
            } else {
                None
            };
            all_tabs.push(ScannedTab {
                win_idx,
                hwnd,
                tab_index,
                clean_title,
                selected,
                pinned,
                live_url,
                element: el,
            });
        }
    }

    if all_tabs.len() < 2 {
        return Ok(DuplicateCleanupResult {
            closed_count: 0,
            duplicate_groups: 0,
            skipped_count: 0,
            unchecked_minimized_windows,
        });
    }

    // Only probe background tabs whose cleaned title appears more than once (candidate duplicates)
    let mut title_counts: HashMap<String, usize> = HashMap::new();
    for tab in &all_tabs {
        let key = tab.clean_title.trim().to_lowercase();
        if key.is_empty() || key == "new tab" || key == "untitled" {
            continue;
        }
        *title_counts.entry(key).or_insert(0) += 1;
    }

    // Confirm live URLs for candidate background tabs (skipping any whose selection wasn't confirmed)
    let mut probed_windows: HashMap<isize, HWND> = HashMap::new();
    for tab in &mut all_tabs {
        if tab.live_url.is_some() {
            continue;
        }
        let key = tab.clean_title.trim().to_lowercase();
        if title_counts.get(&key).copied().unwrap_or(0) < 2 {
            continue;
        }
        probed_windows.insert(tab.hwnd.0 as isize, tab.hwnd);
        if let Some(url) = unsafe { confirm_tab_live_url(&automation, tab.hwnd, &tab.element) } {
            tab.live_url = Some(url);
        }
    }

    // Group strictly by live-confirmed normalized URL (case-sensitive path, query, and hash)
    let mut url_groups: HashMap<String, Vec<usize>> = HashMap::new();
    for (idx, tab) in all_tabs.iter().enumerate() {
        let Some(ref url) = tab.live_url else {
            continue;
        };
        let lower = url.to_ascii_lowercase();
        if lower == "edge://newtab"
            || lower == "edge://newtab/"
            || lower == "chrome://newtab"
            || lower == "chrome://newtab/"
            || lower == "about:blank"
        {
            continue;
        }
        let key = normalize_url_for_dedup(url);
        url_groups.entry(key).or_default().push(idx);
    }

    struct ClosePlan {
        target_idx: usize,
        keeper_idx: usize,
        url_key: String,
    }

    let mut duplicate_groups = 0i32;
    let mut plans: Vec<ClosePlan> = Vec::new();

    for (url_key, mut group) in url_groups {
        if group.len() < 2 {
            continue;
        }
        duplicate_groups += 1;
        // Keep pinned and originally-selected tabs first, otherwise keep the earliest tab
        group.sort_by_key(|&i| {
            let t = &all_tabs[i];
            (!t.pinned, !t.selected, t.win_idx, t.tab_index)
        });
        let keeper_idx = group[0];
        for &i in group.iter().skip(1) {
            let t = &all_tabs[i];
            if !t.pinned && !t.selected {
                plans.push(ClosePlan {
                    target_idx: i,
                    keeper_idx,
                    url_key: url_key.clone(),
                });
            }
        }
    }

    // Close from highest tab_index to lowest per window
    plans.sort_by(|a, b| {
        let ta = &all_tabs[a.target_idx];
        let tb = &all_tabs[b.target_idx];
        (ta.hwnd.0 as isize)
            .cmp(&(tb.hwnd.0 as isize))
            .then_with(|| tb.tab_index.cmp(&ta.tab_index))
    });

    let mut closed_count = 0i32;
    let mut skipped_count = 0i32;
    let mut confirmed_keepers: HashMap<(usize, String), bool> = HashMap::new();

    for plan in plans {
        let keeper = &all_tabs[plan.keeper_idx];
        let target = &all_tabs[plan.target_idx];

        if !unsafe { IsWindow(target.hwnd).as_bool() } || !unsafe { IsWindow(keeper.hwnd).as_bool() }
        {
            skipped_count += 1;
            continue;
        }

        // Re-confirm the surviving keeper tab is still at the same live URL (cached per keeper)
        let keeper_ok = *confirmed_keepers
            .entry((plan.keeper_idx, plan.url_key.clone()))
            .or_insert_with(|| {
                probed_windows.insert(keeper.hwnd.0 as isize, keeper.hwnd);
                unsafe { confirm_tab_live_url(&automation, keeper.hwnd, &keeper.element) }
                    .map(|u| normalize_url_for_dedup(&u) == plan.url_key)
                    .unwrap_or(false)
            });
        if !keeper_ok {
            skipped_count += 1;
            continue;
        }

        // Re-confirm the target tab's CURRENT live URL right before closing (guards against mid-scan navigation)
        probed_windows.insert(target.hwnd.0 as isize, target.hwnd);
        let Some(current_url) =
            (unsafe { confirm_tab_live_url(&automation, target.hwnd, &target.element) })
        else {
            skipped_count += 1;
            continue;
        };
        if normalize_url_for_dedup(&current_url) != plan.url_key {
            skipped_count += 1;
            continue;
        }

        let before_count = match unsafe { find_tab_elements(&automation, target.hwnd) } {
            Ok(els) => els.len(),
            Err(_) => {
                skipped_count += 1;
                continue;
            }
        };

        let closed = unsafe {
            if let Some(btn) = find_close_button(&automation, &target.element) {
                invoke_button(&btn).is_ok()
                    && wait_until_tab_count_drops(&automation, target.hwnd, before_count)
            } else {
                false
            }
        };

        if closed {
            closed_count += 1;
        } else {
            skipped_count += 1;
        }
    }

    // Restore each probed window back to its original active tab
    for hwnd_key in probed_windows.keys() {
        if let Some(orig) = windows_original_selected.get(hwnd_key) {
            unsafe {
                let _ = select_tab_element(orig);
            }
        }
    }

    Ok(DuplicateCleanupResult {
        closed_count,
        duplicate_groups,
        skipped_count,
        unchecked_minimized_windows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_edge_tab_suffixes() {
        assert_eq!(
            clean_tab_title("Example Domain - Memory usage - 51.9 MB"),
            "Example Domain"
        );
        assert_eq!(
            clean_tab_title("New Tab - Sleeping - Memory usage - 31.3 MB"),
            "New Tab"
        );
        assert_eq!(
            clean_tab_title("Lo-Fi Radio - Audio playing - Memory usage - 80 MB"),
            "Lo-Fi Radio"
        );
        assert_eq!(clean_tab_title("Docs - Audio muted"), "Docs");
        // Multi-byte Unicode characters whose lowercase changes UTF-8 byte length must never panic
        assert_eq!(clean_tab_title("ẞ - Memory usage - 1 MB"), "ẞ");
        assert_eq!(clean_tab_title("İstanbul - Audio playing"), "İstanbul");
        assert_eq!(
            clean_tab_title("日本語 - Inactive tab - 12 MB freed up"),
            "日本語"
        );
    }

    #[test]
    fn dedup_url_normalization_preserves_case_and_hash_routes() {
        assert_ne!(
            normalize_url_for_dedup("https://example.com/Report"),
            normalize_url_for_dedup("https://example.com/report")
        );
        assert_ne!(
            normalize_url_for_dedup("https://example.com/#/inbox"),
            normalize_url_for_dedup("https://example.com/#/sent")
        );
        assert_eq!(
            normalize_url_for_dedup("HTTPS://Example.COM:443/Docs?a=1#Top"),
            normalize_url_for_dedup("https://example.com/Docs?a=1#Top")
        );
        assert_eq!(
            normalize_url_for_dedup("https://example.com/"),
            normalize_url_for_dedup("https://example.com")
        );
    }

    #[test]
    fn strict_matching_rejects_stale_or_substring_targets() {
        let names = vec![
            "GitHub - Pull Requests".to_string(),
            "Google Docs".to_string(),
        ];
        assert_eq!(match_tab_index(&names, 1, "Google", false), None);
        assert_eq!(match_tab_index(&names, 0, "Missing Tab", false), None);
        assert_eq!(
            match_tab_index(&names, 1, "Google Docs - Memory usage - 20 MB", false),
            Some(1)
        );

        // Shifted duplicate titles must refuse to guess on destructive actions
        let dup_names = vec![
            "Inbox".to_string(),
            "Docs".to_string(),
            "Inbox".to_string(),
        ];
        assert_eq!(match_tab_index(&dup_names, 1, "Inbox", false), None);
        assert_eq!(match_tab_index(&dup_names, 2, "Inbox", false), Some(2));
    }

    #[test]
    fn normalizes_windows_paths() {
        assert_eq!(
            normalize_path(r"\\?\C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
            normalize_path("c:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
        );
    }

    #[test]
    #[ignore = "live Windows Edge integration test"]
    fn live_edge_e2e() {
        let exe = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe";
        let start = Instant::now();
        let wins = list_tabs(exe).expect("list_tabs failed");
        println!(
            "list_tabs took {}ms, windows={}",
            start.elapsed().as_millis(),
            wins.len()
        );
        assert!(!wins.is_empty(), "No Edge window open");
        let w = &wins[0];
        println!(
            "hwnd={} tabs={} activeTabTitle='{}' activeUrl='{}'",
            w.hwnd,
            w.tabs.len(),
            w.active_tab_title,
            w.active_url
        );
        assert!(w.tabs.len() >= 2, "Expected at least 2 tabs");
        assert!(!w.active_url.is_empty(), "Expected activeUrl");

        let act = active_tab(exe).expect("active_tab failed");
        assert!(act.found && !act.url.as_deref().unwrap_or("").is_empty());

        let mute = mute_all_playing(exe).expect("mute_all_playing failed");
        assert_eq!(mute.muted_count, 0);

        // Minimize window and verify list_tabs + activate_tab restores it & switches tabs
        let hwnd = HWND(w.hwnd as isize as *mut c_void);
        unsafe {
            let _ = ShowWindow(hwnd, SW_MINIMIZE);
        }
        thread::sleep(Duration::from_millis(600));
        let wins_min = list_tabs(exe).expect("list_tabs minimized failed");
        let w_min = wins_min.iter().find(|x| x.hwnd == w.hwnd).expect("minimized window missing");
        println!("minimized: min={} tabs={} activeUrl='{}'", w_min.minimized, w_min.tabs.len(), w_min.active_url);
        assert!(w_min.minimized);
        assert_eq!(w_min.tabs.len(), w.tabs.len());

        let iana = w_min
            .tabs
            .iter()
            .find(|t| t.title.contains("IANA"))
            .expect("IANA tab missing");
        let restored = activate_tab(w.hwnd, iana.index, &iana.title).expect("activate_tab failed");
        assert!(restored);
        thread::sleep(Duration::from_millis(400));
        assert!(!unsafe { IsIconic(hwnd).as_bool() });
        let after_act = active_tab(exe).expect("active_tab after activate failed");
        println!("after activate: {:?}", after_act.url);
        assert!(after_act.url.as_deref().unwrap_or("").contains("iana.org"));

        // Strict matching must reject nonexistent tab title on close_tab
        assert!(close_tab(w.hwnd, 0, "Nonexistent Tab Title").is_err());

        // Close duplicate Example Domain background tab via live-verified close_duplicate_tabs
        let dedup = close_duplicate_tabs(exe).expect("close_duplicate_tabs failed");
        println!(
            "after close_duplicate_tabs: closed={} groups={} skipped={}",
            dedup.closed_count, dedup.duplicate_groups, dedup.skipped_count
        );
        assert_eq!(dedup.closed_count, 1);

        let after_close = list_tabs(exe).expect("list_tabs after close failed");
        let w_after = after_close.iter().find(|x| x.hwnd == w.hwnd).expect("window missing after close");
        println!(
            "after close_duplicate_tabs: tabs {} -> {}, activeStill='{}'",
            w.tabs.len(),
            w_after.tabs.len(),
            w_after.active_tab_title
        );
        assert_eq!(w_after.tabs.len(), w.tabs.len() - 1);
        assert!(w_after.active_tab_title.contains("IANA"));
    }
}
