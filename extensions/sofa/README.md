# SOFA for Raycast

Browse Apple software releases from [SOFA](https://sofa.macadmins.io), the Simple Organized Feed for Apple Software Updates by Mac Admins Open Source. Covers macOS, iOS and iPadOS, Safari, tvOS, watchOS and visionOS.

This is an independent extension and not made by the SOFA project. No account, API key or CLI is needed: the extension reads the public v2 feeds at `https://sofafeed.macadmins.io/v2/`.

## Commands

**Browse Releases** lists every release per major version with build, release date, SOFA's update priority, the number of fixed CVEs and the actively exploited ones. From a release you can open Apple's security notes, list its CVEs, copy version, build or a short summary, and for macOS download the matching InstallAssistant package or IPSW, copy the product keys per build or open the update planner. Each release shows until when it stays installable and when devices with a deferral are offered it.

**Search CVEs** searches all CVEs of all feeds by ID, component, impact or release name. A CVE shows whether it is actively exploited or in the CISA KEV catalog and which releases fix it. The dropdown limits the list to exploited CVEs.

**Plan macOS Update** follows [SOFA's update planner](https://sofa.macadmins.io/updates/): pick a release, the build, whether the Macs update or upgrade, your deferral and a deadline. You get the product keys, the `AutoInstallProductKeys` command that installs the update tonight, the DDM declarations for enforcement and for deferral and downloads, and commands to check a Mac. It warns when a release has been replaced, because its keys never arm.

**Model Compatibility** finds a device by name, model identifier or board ID and shows which major versions it supports, with the newest version and the build meant for that device. The Mac you are working on is pinned to the top. Macs offer the installers for their newest version.

**Latest Releases in Menu Bar** shows the latest macOS or iOS version in the menu bar, refreshes hourly and marks releases that appeared since you last looked. It also lists the current developer betas and the XProtect version.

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
| Get Betas            | "Which macOS beta is out right now?"                        |
| Plan macOS Update    | "Give me the product keys to install macOS 27.3 tonight."   |

SOFA has component, impact and description only for part of the CVEs, so a question about a component such as WebKit does not find every CVE.

## How the data is handled

Feeds are kept in a cache, so the commands open instantly and keep working offline. At most once an hour the extension asks SOFA's small `index.json` whether anything changed and downloads only the feeds whose content hash differs, with ETags, as [SOFA asks its users to](https://sofa.macadmins.io/feed/). `Reload Feeds` (⌘R) checks right away.

Set **Your Deferral (Days)** in the extension preferences to see, for every release, the date your managed devices are offered it.

The planner writes nothing to a Mac or an MDM; it produces text to copy. `AutoInstallProductKeys` is an undocumented preference, so test it on every new macOS before relying on it.

The models of the macOS feed carry their supported versions directly. For the other platforms, a device counts as supported by a major version when one of its releases lists the device.
