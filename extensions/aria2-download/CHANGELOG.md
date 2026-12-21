# Aria2 Download Changelog

## [Security, Watcher & Heatmap Fixes] - {PR_MERGE_DATE}

- Fix `autoStopWhenIdle` in `Watch-Aria2.ps1` on Windows PowerShell 5.1, poll newest stopped tasks, and guard `watch.pid` cleanup.
- Parse HTTP 400 JSON-RPC error payloads in both TypeScript and PowerShell so unauthorized and RPC errors are surfaced accurately.
- Fix proportional chunk heatmap aggregation for completed downloads, eliminate heatmap render race conditions, include theme appearance in cache hashes, and prune stale PNG files.
- Harden `aria2.runtime.conf` with owner-only ACLs, validate URLs/headers/output filenames and prevent cross-origin credential leakage in Add Download, cap `.torrent` reads at 20 MiB, and escape Markdown in task detail.
- Align `chunkColumns` preference wording, fix `Configuration` cache/number handling, use standard Raycast shortcuts, and handle `Toggle Aria2` RPC error state explicitly.

## [Initial Version] - 2026-11-15

- Manage direct URLs, torrents, magnet/BT downloads, and LinkSwift netdisk pushes in one aria2 queue
- Start aria2 on demand and optionally stop it after all downloads finish
- Inspect task progress, chunk heatmap, peers, speed, and ETA
- Configure aria2 HTTP, BitTorrent, RPC, and notification settings
