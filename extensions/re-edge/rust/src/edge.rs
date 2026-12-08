use std::{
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

use crate::{ActiveTabResult, MuteAllResult, TabInfo, ToggleMuteResult, WindowInfo};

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
        " - Audio playing",
        " - Audio muted",
        " - Playing audio",
        " - Muted",
        " - Video playing in picture-in-picture mode",
        " - Sleeping tab",
        " - Sleeping",
        " - Pinned",
        " - Memory Saver",
    ];
    let marker_suffixes = [
        " - High memory usage - ",
        " - Memory usage - ",
        " - Inactive tab - ",
    ];

    loop {
        let mut changed = false;
        let lower = t.to_lowercase();
        for suffix in static_suffixes {
            let sl = suffix.to_lowercase();
            if lower.ends_with(&sl) {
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
            let ml = marker.to_lowercase();
            if let Some(pos) = lower.rfind(&ml) {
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
        // 1. Exact raw name match (closest index if duplicates exist)
        let exact = names
            .iter()
            .enumerate()
            .filter(|(_, n)| n.as_str() == tab_title)
            .min_by_key(|(idx, _)| (*idx as i32 - tab_index).abs())
            .map(|(idx, _)| idx);
        if exact.is_some() {
            return exact;
        }

        // 2. Exact cleaned-title match (case-insensitive, closest index)
        if !clean_target.is_empty() {
            let clean_exact = names
                .iter()
                .enumerate()
                .filter(|(_, n)| clean_tab_title(n).eq_ignore_ascii_case(&clean_target))
                .min_by_key(|(idx, _)| (*idx as i32 - tab_index).abs())
                .map(|(idx, _)| idx);
            if clean_exact.is_some() {
                return clean_exact;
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

        // Close a background Example Domain tab and confirm count drops while active stays IANA
        let dup = w_min
            .tabs
            .iter()
            .rfind(|t| t.title.contains("Example Domain"))
            .expect("Example Domain tab missing");
        close_tab(w.hwnd, dup.index, &dup.title).expect("close_tab background failed");
        let after_close = list_tabs(exe).expect("list_tabs after close failed");
        let w_after = after_close.iter().find(|x| x.hwnd == w.hwnd).expect("window missing after close");
        println!(
            "after close_tab: tabs {} -> {}, activeStill='{}'",
            w.tabs.len(),
            w_after.tabs.len(),
            w_after.active_tab_title
        );
        assert_eq!(w_after.tabs.len(), w.tabs.len() - 1);
    }
}
