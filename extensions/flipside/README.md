# Flipside

Scan two-sided documents on a scanner whose ADF only scans **one** side at a time. Flipside scans all the fronts, asks you to flip the stack, scans all the backs, and assembles a **correctly ordered PDF** — right from Raycast.

It talks to the scanner directly over **eSCL** (Apple AirScan / Mopria) — driverless HTTP, no SANE or vendor drivers. Built and tested against a **Brother MFC-J4550DW**, but it should work with most eSCL scanners that expose a simplex ADF.

## Commands

- **Scan Two-Sided** — the main flow: scan fronts → flip → scan backs → ordered PDF.
- **Scan One-Sided** — a single ADF pass into a PDF.
- **Reorder Scanned PDF** — fix an already-concatenated front/back PDF (e.g. from Brother iPrint&Scan) without rescanning.

## How the two-sided flow works

It's hands-free between passes — loading paper is the trigger:

1. Run **Scan Two-Sided**. Load the document into the ADF **page 1 on top, face up, top edge into the feeder**. It detects the paper and scans the fronts automatically.
2. When prompted, **flip the whole stack left-to-right** (like turning a page) and drop it back in. It detects the reload and scans the backs.
3. Even while scanning is in progress, you can rename the PDF (`⌘E`) and select a destination from **Favorites**, **Recent** folders, or **Choose Folder…** (`⌘O`) — Flipside saves the ordered PDF automatically as soon as the scan finishes. Pin or unpin favorites anytime with `⌘⇧F`, or press `⌘⇧↩` (**Start Scan Now** / **Start Back Scan Now**) to skip the auto-detect wait.

### The collation, explained

On the J4550DW with the flip above, the scanner produces:

| Pass | Scan order | Pages | Orientation |
| ---- | ---------- | ----- | ----------- |
| 1 (fronts) | 1→N | even, descending (6,4,2) | upright |
| 2 (backs)  | 1→N | odd, ascending (1,3,5)  | rotated 180° |

So Flipside rebuilds `1,2,3,…` by taking **odd pages = pass 2 rotated 180°**, **even pages = pass 1 reversed**, then interleaving. Odd total page counts (blank last back) are handled by appending the extra sheet.

## Preferences

- **Scanner Host** — IP/hostname of the scanner. Leave empty to **auto-discover** via Bonjour (`_uscan._tcp`).
- **Resolution** — 100/200/300/600 dpi (default 300).
- **Color Mode** — Color / Grayscale / Black & White.
- **Default Save Folder** — pinned as your default destination folder (defaults to Downloads).
- **Open the PDF after saving** — toggle.
