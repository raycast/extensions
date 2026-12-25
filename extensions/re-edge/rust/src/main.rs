#![cfg_attr(windows, windows_subsystem = "windows")]

use raycast_rust_macros::raycast;
use serde::Serialize;

#[cfg(windows)]
mod edge;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TabInfo {
    index: i32,
    title: String,
    selected: bool,
    audio: String,
    pinned: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowInfo {
    hwnd: i64,
    pid: u32,
    title: String,
    minimized: bool,
    active_url: String,
    active_tab_title: String,
    tabs: Vec<TabInfo>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ActiveTabResult {
    found: bool,
    hwnd: Option<i64>,
    title: Option<String>,
    active_tab_title: Option<String>,
    minimized: Option<bool>,
    url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ToggleMuteResult {
    muted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MuteAllResult {
    muted_count: i32,
    titles: Vec<String>,
    unchecked_minimized_windows: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DuplicateCleanupResult {
    closed_count: i32,
    duplicate_groups: i32,
    skipped_count: i32,
    unchecked_minimized_windows: i32,
}

#[raycast]
fn list_tabs(executable: String) -> Result<Vec<WindowInfo>, String> {
    #[cfg(windows)]
    {
        edge::list_tabs(&executable)
    }
    #[cfg(not(windows))]
    {
        let _ = executable;
        Err("Windows only".into())
    }
}

#[raycast]
fn active_tab(executable: String) -> Result<ActiveTabResult, String> {
    #[cfg(windows)]
    {
        edge::active_tab(&executable)
    }
    #[cfg(not(windows))]
    {
        let _ = executable;
        Err("Windows only".into())
    }
}

#[raycast]
fn activate_tab(hwnd: i64, tab_index: i32, tab_title: String) -> Result<bool, String> {
    #[cfg(windows)]
    {
        edge::activate_tab(hwnd, tab_index, &tab_title)
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd, tab_index, tab_title);
        Err("Windows only".into())
    }
}

#[raycast]
fn close_tab(hwnd: i64, tab_index: i32, tab_title: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        edge::close_tab(hwnd, tab_index, &tab_title)
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd, tab_index, tab_title);
        Err("Windows only".into())
    }
}

#[raycast]
fn toggle_mute_tab(hwnd: i64, tab_index: i32, tab_title: String) -> Result<ToggleMuteResult, String> {
    #[cfg(windows)]
    {
        edge::toggle_mute_tab(hwnd, tab_index, &tab_title)
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd, tab_index, tab_title);
        Err("Windows only".into())
    }
}

#[raycast]
fn mute_all_playing(executable: String) -> Result<MuteAllResult, String> {
    #[cfg(windows)]
    {
        edge::mute_all_playing(&executable)
    }
    #[cfg(not(windows))]
    {
        let _ = executable;
        Err("Windows only".into())
    }
}

#[raycast]
fn close_duplicate_tabs(executable: String) -> Result<DuplicateCleanupResult, String> {
    #[cfg(windows)]
    {
        edge::close_duplicate_tabs(&executable)
    }
    #[cfg(not(windows))]
    {
        let _ = executable;
        Err("Windows only".into())
    }
}

#[raycast]
fn focus_window(hwnd: i64) -> Result<bool, String> {
    #[cfg(windows)]
    {
        edge::focus_window(hwnd)
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        Err("Windows only".into())
    }
}
