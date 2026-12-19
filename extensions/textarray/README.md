# TextArray for Raycast

Run 900+ [TextArray](https://textarray.com) text tools on your selected text or
clipboard, without leaving the keyboard. Case conversion, encoding, cleaning,
formatting, ciphers, generators and more.

**Everything runs locally.** The tools are the exact same pure functions that
power the website, bundled into the extension at build time — no network calls,
nothing leaves your machine. "Open on textarray.com" carries the input in the
URL fragment (`#s=…`), which the browser never sends to a server.

## Usage

### Run TextArray Tool

1. Select text in any app (or copy it).
2. Run **Run TextArray Tool** in Raycast.
3. Search for a tool, or narrow the list with the category filter, then:
   - `↵` — paste the result into the frontmost app
   - `⌘C` — copy the result to the clipboard
   - `⌘Y` — preview the result and its tally first
   - `⌘E` — set the tool's options (password length, target case…); saved per tool
   - `⌘⇧I` — use the result as the next input and chain another tool
   - `⌘⇧H` — pick the input from your clipboard history
   - `⌘O` — open the full tool on textarray.com
   - `⌘R` — reload the input from the current selection
   - `⌘.` (`Ctrl+.` on Windows) — pin the tool; the last tools you used appear under **Recent**

### Run TextArray Chain

Build a chain of up to five tools (`⌘N`), for example trim → sort → remove
duplicates, and run it in one step. Chains use each tool's saved options.

### Transform Selection — a hotkey for any tool

A command without a window. It runs one tool or chain on the selection and pastes
the result. To bind a tool to its own hotkey, press `⌘⇧D` on it in
**Run TextArray Tool** to copy its deeplink, create a Quicklink with that link,
and assign the Quicklink a hotkey. Or set the command's **Default Tool**
preference and hotkey the command itself. Chains work the same way, by name.

### Generators

**Generate UUID**, **Generate Password** and **Generate Lorem Ipsum** produce a
result in one step. Change their length, count and character sets once, under
Set Options on the tool in **Run TextArray Tool**.

The **No-window commands** preference chooses whether those commands paste the
result or copy it.

## Development

The tool catalog is a self-contained bundle generated from the site's
registry — never edit `src/catalog.gen.js` / `src/catalog.gen.d.ts` by hand.

```bash
# from the repo root:
yarn raycast:gen        # rebundle src/catalog.gen.js from src/data/tools.ts

# from raycast/:
npm install
npm run dev             # ray develop
npm run build           # ray build
```

Run `yarn raycast:gen` after changing any tool so the extension can't drift from
the live tool set.
