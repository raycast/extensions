# USB-C Inspector Changelog

## [Fix Slow Reopen After Interrupted Install] - {PR_MERGE_DATE}

- Closing a command while the WhatCable CLI was still installing no longer makes the next open wait two minutes; it now recovers within about ten seconds
- Download folders left behind by an interrupted install are cleaned up on the next install

## [Fix CLI Install Hanging] - 2026-12-02

- Fixed the first-run WhatCable CLI install never finishing on recent Raycast versions (Node 26). The download is now unpacked with macOS's built-in `ditto` instead of `extract-zip`, and a failed unpack shows an error instead of loading forever

## [1.0.1] - 2026-08-25

- Shorten the Store listing and overview so they fit the Store card and read more naturally

## [Initial Version] - 2026-08-25

- Show All USB-C Ports with plain-English headlines from the official WhatCable CLI
- Check Connected Cables for USB-C and MagSafe ports that currently have something plugged in
- List-with-details layout with Status, Connected, Power, and Data metadata
- Automatic download of the notarized WhatCable CLI from GitHub Releases (SHA-256 verified)
