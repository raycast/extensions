# SOFA for Raycast

Browse Apple software releases from [SOFA](https://sofa.macadmins.io), the Simple Organized Feed for Apple Software Updates by Mac Admins Open Source. Covers macOS, iOS and iPadOS, Safari, tvOS, watchOS and visionOS.

This is an independent extension and not made by the SOFA project. No account, API key or CLI is needed: the extension reads the public v2 feeds at `https://sofafeed.macadmins.io/v2/`.

## Commands

**Browse Releases** lists every release per major version with build, release date, SOFA's update priority, the number of fixed CVEs and the actively exploited ones. From a release you can open Apple's security notes, list its CVEs, copy version, build or a short summary, and for macOS download the matching InstallAssistant package or IPSW.

**Search CVEs** searches all CVEs of all feeds by ID, component, impact or release name. A CVE shows whether it is actively exploited or in the CISA KEV catalog and which releases fix it. The dropdown limits the list to exploited CVEs.

**Model Compatibility** finds a device by name, model identifier or board ID and shows which major versions it supports, with the newest version and the build meant for that device. The Mac you are working on is pinned to the top. Macs offer the installers for their newest version.

**Latest Releases in Menu Bar** shows the latest macOS or iOS version in the menu bar, refreshes hourly and marks releases that appeared since you last looked. It also lists the current XProtect version.

## Raycast AI

Mention `@sofa` in Raycast AI to ask in plain language. All tools only read the feeds.

| Tool                 | Answers                                                     |
| -------------------- | ----------------------------------------------------------- |
| Get Latest Releases  | "What is the current macOS version?"                        |
| Check Version        | "Is macOS 26.5 still up to date? What is it missing?"       |
| List Releases        | "What did Apple release this month?"                        |
| Get Release Details  | "What does iOS 27.2.1 fix?"                                 |
| Search CVEs          | "Which actively exploited CVEs were fixed in macOS lately?" |
| Get CVE Details      | "Which versions fix CVE-2026-111497?"                       |
| Find Models          | "Can a MacBook Pro 16-inch 2019 run macOS 27?"              |
| Get macOS Installers | "Give me the IPSW link for the newest macOS."               |

SOFA has component, impact and description only for part of the CVEs, so a question about a component such as WebKit does not find every CVE.

## How the data is handled

Feeds are cached for one hour and reused when a download fails, so the commands open instantly and keep working offline. `Reload Feeds` (⌘R) downloads them again.

The models of the macOS feed carry their supported versions directly. For the other platforms, a device counts as supported by a major version when one of its releases lists the device.

## Development

```bash
npm install
npm run dev      # run in Raycast with hot reload
npm test         # unit tests for the feed normalization
npm run lint
```

`src/sofa/` holds the data layer: `feeds.ts` downloads and caches, `normalize.ts` turns the raw feeds into one dataset, `query.ts` answers the questions of the AI tools (both pure functions, covered by the tests), `types.ts` describes the data. The AI tools are in `src/tools/`; `npm run test-evals` runs the evals from `package.json`. The commands are in `src/*.tsx`, shared UI in `src/components/`.

`npm run update-fixtures` refreshes `test/fixtures/` with trimmed copies of the live feeds. `scripts/make-icon.py` redraws the icon.
