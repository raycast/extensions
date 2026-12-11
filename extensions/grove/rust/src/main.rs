//! Native helpers for Grove on Windows, called from TypeScript through Raycast's Rust support
//! (`import { … } from "rust:../../rust"`): each call runs this program once with the function
//! name as its argument and the JSON-encoded arguments on stdin.

mod vs;

use raycast_rust_macros::raycast;
use serde::Serialize;

#[derive(Serialize)]
struct SolutionSwitch {
    window: Option<u64>,
    notes: String,
}

/// Finds the running Visual Studio that has `path` open and brings its main window to the
/// front. `window` is that window's handle, or missing when no Visual Studio has the solution
/// open. `notes` says what was seen and tried, for grove.log.
#[raycast]
fn switch_to_solution(path: String) -> Result<SolutionSwitch, String> {
    let mut notes = Vec::new();
    let found = vs::find_open_solution(&path, &mut notes).map_err(|e| e.to_string())?;
    let window = found.inspect(|&window| {
        vs::activate(window, &mut notes);
    });
    Ok(SolutionSwitch {
        window,
        notes: notes.join("; "),
    })
}

/// Brings `window` to the front again if it is no longer there. Returns what was tried, or
/// nothing when it was still in front.
#[raycast]
fn ensure_foreground(window: u64) -> String {
    if vs::is_foreground(window) {
        return String::new();
    }
    let mut notes = Vec::new();
    vs::activate(window, &mut notes);
    notes.join("; ")
}
