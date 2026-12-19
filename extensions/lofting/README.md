# Lofting

Copy a web page, or a whole site, into Figma as editable layers: frames, text you can edit, pictures and icons, with
layers named after the page's UI components (MUI, shadcn/ui and others). Then paste into Figma with Cmd+V.

## Commands

- **Copy Page to Figma** copies the address you type. With none, it takes the open tab of the browser you were in
  (Safari, Chrome, Arc, Brave, Edge, Vivaldi or Opera), else an address on the clipboard.
- **Copy Whole Site** finds the site's pages from its sitemap, or from its links, and copies one page of each kind (10
  unless you give a number), side by side in one paste.

## Setup

It runs [Lofting's command line](https://www.npmjs.com/package/lofting) (`npx lofting`), so it needs:

- [Node.js](https://nodejs.org) 20 or later. The first copy downloads Lofting from npm; later ones use npm's cache.
- [Google Chrome](https://www.google.com/chrome/). Lofting opens the page in it, out of sight.

The first time it reads a browser's tab, macOS asks whether Raycast may control that browser.

## What it can't do

- Pages behind a login: its browser isn't signed in to anything. Use the Lofting browser extension for those
  ([Chrome](https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli),
  [Firefox](https://addons.mozilla.org/en-US/firefox/addon/lofting/)).
- Animations: it copies one moment.

The copy stays on your Mac, and this extension sends no usage counts. More at [lofting.dev](https://lofting.dev).
Lofting is not affiliated with Figma.
