# Keyboard Shortcut Cheatsheet

Keep the shortcuts you actually use, organized by app. On macOS, press a key combination to record it or save a shortcut straight from the active app’s menu. On Windows, type your own shortcuts and organize them by category. No account or API key is required.

## Save your first shortcut

1. Focus an app you use, then open **Save Keyboard Shortcut** in Raycast.
2. On macOS, the form selects the active app when available. You can also search installed apps by name and icon, or choose **Other** for a global shortcut. On Windows, pick or create a category.
3. On macOS, choose **Record Hotkey** (`⌘R`), press the combination, then reopen Raycast to continue in the form. On either platform you can type the keys or choose **Insert Special Key** for arrows, navigation keys, or F1–F20. For example, type `Win+R` on Windows.
4. Give the shortcut an action name, add optional tags, and choose **Save Shortcut**. **Preview on List** shows how the entry will look before you save it.

Saving a shortcut documents it; it does not create or change a system hotkey.

## Find and use a shortcut

- **Search Keyboard Shortcuts** finds saved entries by keys, action name, or tag. Filter by category or tag, pin frequently used entries, or reorder adjacent visible pins with **Move Pin Earlier** and **Move Pin Later** when the search field is empty.
- On macOS, the **Active App** section appears first. If an entry in that section contains a recognized single key combination, press `Enter` to **Send Shortcut to Active App**, or choose **Actions → Edit Shortcut** to edit it. Raycast sends the stored keys, so update the entry if you remap them in the app. For all other saved entries, `Enter` opens the editor.
- **Browse App Menu Shortcuts** (macOS only) reads shortcuts exposed by the active app’s current menu. For example, focus Safari, open the command, then search for `New Tab`. Choose **Add to My Cheatsheet** to save it without running it. **Run Menu Item** (`Enter` in this command only) invokes the selected menu item instead.

## macOS permissions and recording limits

To browse or run menu items or send a saved chord, allow **Raycast** in **System Settings → Privacy & Security → Accessibility**, then focus the target app and reopen the command. Manual entry and library search do not require this permission. Apps without an accessible menu may return no items.

The recorder captures one chord, not a sequence. **Cancel** or a 10-second timeout leaves the field unchanged. Press Escape to record it, or click **Use Esc** while holding the desired modifiers. For a function key, you may need to hold **Fn/Globe**. Modifier-only presses, media keys, and shortcuts intercepted by macOS may not record; enter them manually as notes instead. Keypad and left/right modifier variants are not reliably distinguished. Replay supports recognized single chords, including F1–F20 and printable ASCII on the current layout; sequences and arbitrary Unicode text are not replayed.

## Storage, import, and export

Entries are stored locally in Raycast `LocalStorage`. The extension does not send your shortcuts or app list to a service. **Export to ~/Downloads** writes a timestamped JSON file without replacing earlier exports and copies the JSON to your clipboard. Exported files and clipboard contents include your saved titles, keys, and tags; review them before sharing. **Copy All as Markdown** is available for a readable list.

**Import from JSON** accepts a local file or pasted text. Existing title/key pairs are skipped. Example:

```json
[{ "category": "Safari", "title": "New Tab", "keys": "⌘T", "tags": ["tabs"] }]
```

## Credits

Based on [Shortcut Library](https://www.raycast.com/rhrabun/shortcut-library) by Roman (`rhrabun`), licensed under the MIT License. The original library was inspired by Omarchy’s keybindings browser.

```text
MIT License

Copyright (c) 2026 roman

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
