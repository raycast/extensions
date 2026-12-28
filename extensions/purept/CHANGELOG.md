# PurePT Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Add **PurePT Status** (`status`) to view live speeds, PT Safe Mode status, Turtle Mode state, error counts, and H&R timers.
- Add **PurePT Tracker Errors** (`errors`) to inspect diagnosed tracker and local torrent errors with passkeys redacted.
- Add **Toggle PurePT Turtle Mode** (`toggle-turtle`) to toggle Alt-Speed without modifying PT Safe Mode flags.
- Add **Re-Announce Errored Torrents** (`reannounce-errors`) for rate-limited tracker re-announces on the active server.
- Add **Add Torrent to PurePT** (`add-torrent`) to submit magnet links, HTTP(S) `.torrent` URLs, or local `.torrent` files via the `purept` CLI.
