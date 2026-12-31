# Raycast Hotkeys Map

An interactive macOS keyboard visualizer, conflict resolver, ergonomic advisor, and practice trainer for your Raycast hotkeys and aliases—paired with a quick-glance Menu Bar cheat sheet.

## View the map in Raycast

Run **View Hotkeys Map** to see the keyboard inside Raycast. Press `⌥1` for Keyboard Map, `⌥2` for Free Keys, or `⌥3` for Heatmap. Use `⇧⌘M` to choose a modifier and `⇧⌘0` to clear it. The editor uses `⌥1`–`⌥4` for views (Map, Free Keys, Heatmap, Strain) and `⇧⌘M` / `⇧⌘0` (or `⌥M` / `⌥0`) for the modifier filter. In Raycast, open the action panel (`⌘K`) to see the shortcuts or change your keyboard layout, keymap (QWERTY, QWERTZ, AZERTY, Dvorak, Colemak), and profile. You can also set your defaults in the extension preferences. A number on a key counts its bindings. An exclamation mark identifies a conflict.

Press Return for **Find Shortcut**. Search by name, key, group, or alias. To find an exact binding, type its symbols (`⇧⌘V`) or its modifier names in any order (`cmd+shift+v`). Use the arrow keys to browse matches, view ergonomics ratings, press Return to copy, or choose **Open Key in Editor** to jump straight to that key. Selecting a shortcut or alias from **Hotkeys Menu Bar** opens its details directly.

On first use, the view shows a labeled starter map. Choose **Open in Editor** to import or sync your own shortcuts, then **Refresh Map** (`⌘R`) to reload saved changes.

## Features

- **Interactive Keyboard Map & Keymaps:** ANSI & ISO layouts across MacBook, TKL (F-Row), and Full (Numpad) profiles with QWERTY, QWERTZ, AZERTY, Dvorak, and Colemak keymaps and color-coded, toggleable groups.
- **Exact Modifier & Hyper Key Filtering:** Filter by `✦ Hyper`, `✦⇧ Hyper+Shift`, `⌃⌥`, `⇧⌘`, `⌥⌘`, `⇧⌥`, single modifiers, or `Double-Tap (×2)` with live physical key highlights (distinguishing the mapped Hyper Key from its underlying base modifiers).
- **Drag-and-Drop Rebinding, Diff Preview & Undo/Redo:** Drag shortcuts directly onto keys on the visual keyboard with live conflict and ergonomics preview, review a Before → After Diff Preview modal before applying changes, and undo/redo edits with `⌘Z` / `⇧⌘Z`.
- **Conflict Resolver, App Presets & Importers:** Detect duplicate Raycast bindings, coexistence clashes, and overlaps with macOS or other apps. Scan enabled macOS system shortcuts (`com.apple.symbolichotkeys.plist`), scan any running macOS app's menu bar, load built-in presets (Arc, Figma, Linear, Notion), or import VS Code / Cursor / Obsidian / Karabiner-Elements / BetterTouchTool configs.
- **Spaced-Repetition Practice & Finger-Load Ergonomics:** Spaced-Repetition Practice Trainer with Drill by Group, persistent stats, and optional native `CGEventTap` global hotkey interception (Safe Practice) so Raycast doesn't trigger while drilling; Per-Finger Load chart and Same-Hand Strain keyboard overlay mode; Free Keys drafting, Heatmap, Live Keyboard Test, Aliases audit, `⌘K` Command Palette, SVG Export, JSON Import/Export, and Print / PDF Cheat Sheet.
- **Hotkeys Menu Bar & Preferences:** Quick-glance menu bar cheat sheet grouped by category, plus Raycast extension preferences for default layout, keymap, profile, theme, and Hyper Key Shift setting.

## Free vs. Raycast Pro (Optional MCP Sync)

All core features—including the interactive keyboard map, Free Keys drafting, rebinding/clearing, ergonomic suggestions, conflict resolution, native app/macOS scanning, JSON import/export, practice trainer, and menu bar cheat sheet—work on **Raycast Free** with no extra setup.

If you have **Raycast Pro**, you can optionally connect to Raycast's local **MCP Server** (`http://127.0.0.1:8267/mcp`) for automatic live syncing of your Raycast hotkeys, aliases, and Hyper Key settings, plus one-click **Apply via MCP** for pending rebinds and clears:

1. In Raycast, open **Settings → MCP** (`raycast://settings/mcp`), enable the local MCP Server, and share the **Settings** extension.
2. Copy your local Bearer token.
3. In Raycast **Settings → Extensions → Raycast Hotkeys Map → Open Hotkeys Map**, paste it into **MCP Bearer Token**.
4. Quit and reopen the Hotkeys Map viewer, then choose **Tools → MCP Sync → Sync Now**.

If you previously configured a token in the viewer, set it again in Raycast preferences. To change or remove it, edit the preference, then quit and reopen the viewer.

## Native macOS Window

**Open Hotkeys Map** launches a lightweight native macOS `WKWebView` window built via Raycast's official Swift package integration (`swift/HotkeysViewer`), with single-instance focus, remembered window position/size, native Print/PDF, native Save dialogs for JSON/SVG exports, and native macOS menu bar & system shortcut scanning.

## Accessibility Permission

Scanning a running app's menu bar shortcuts (**+ Add App → Scan Menu Bar**) and optional **Safe Practice** global shortcut interception during Practice mode use macOS Accessibility APIs. When prompted, grant Accessibility access to **Raycast** under **System Settings → Privacy & Security → Accessibility**, then retry. All other features work without Accessibility permission.
