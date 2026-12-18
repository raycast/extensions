# Mobile Deeplinks Changelog

## [USB iPhone Detection] - {PR_MERGE_DATE}

- Fixed an issue that hid paired iPhones connected by USB when their Xcode connection was idle.

## [Initial Version] - 2026-12-10

- Open any custom-scheme or universal link on iOS Simulator, Android Emulator or connected device, and physical iPhone.
- Auto-detect deeplinks from the clipboard or type/paste URLs directly in the search bar.
- Display a live QR code and physical iPhone guide for every deeplink.
- Launch directly on paired physical iPhones via `xcrun devicectl` with per-scheme app selection and memory.
- Save named favorites and browse recent deeplink history locally.
