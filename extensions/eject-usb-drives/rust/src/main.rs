#![cfg_attr(windows, windows_subsystem = "windows")]

use raycast_rust_macros::raycast;
use serde::Serialize;

#[derive(Debug, Serialize)]
struct EjectReport {
    #[serde(rename = "schemaVersion")]
    schema_version: u32,
    status: String,
    error: Option<String>,
    results: Vec<EjectResult>,
}

#[derive(Debug, Serialize)]
struct EjectResult {
    #[serde(rename = "targetDeviceId")]
    target_device_id: Option<String>,
    models: Vec<String>,
    outcome: String,
    completion: String,
    reason: String,
    #[serde(rename = "requestStartedAt")]
    request_started_at: Option<String>,
    #[serde(rename = "requestCode")]
    request_code: Option<i32>,
    #[serde(rename = "vetoType")]
    veto_type: Option<i32>,
}

#[raycast]
fn eject() -> Result<EjectReport, String> {
    #[cfg(windows)]
    {
        windows::run()
    }
    #[cfg(not(windows))]
    {
        Err("Windows only".into())
    }
}

#[raycast]
fn eject_card_elevated() -> Result<(), String> {
    #[cfg(windows)]
    {
        windows::elevated_card()
    }
    #[cfg(not(windows))]
    {
        Err("Windows only".into())
    }
}

#[cfg(windows)]
mod windows;
