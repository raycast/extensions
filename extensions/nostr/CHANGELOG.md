# Nostr Changelog

## [Trending notes] - {PR_MERGE_DATE}

- Add **View Trending Notes** command (no secret key required; no relay config)
- New store screenshots for View Trending Notes
- Trending source: nostr.wine; render note images; video links; author name + avatar
- NIP-10 replies + NIP-18 quoted notes; resolve `nostr:npub`/`nostr:nprofile` mentions to names
- Hide trending notes from accounts with no Nostr profile (bot spam)
- Updated default relays (drop unreachable `relay.nostr.band` and auth-only `nostr.wine` relay); `relays` preference optional; `privateKey` optional
- Publish Note: wait for relays and report how many accepted the note (previously showed success before sending); clear prompt + shortcut to preferences when no private key is set

## [Small Fixes] - 2025-05-16

- Fix Readme
- Update screenshots to show both the extension's settings and main command

## [Initial version] - 2025-04-25
