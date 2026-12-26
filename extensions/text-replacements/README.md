# Text Replacements

Use **Manage Text Replacements** to search and edit the shortcuts in macOS System Settings. You can also copy or paste their expansions.

## Import selected Raycast snippets into macOS

1. Run Raycast’s **Export Snippets** command to save a JSON file.

   If you want to clean up the export first, you can use [Snippet Manager for Raycast](https://wgeng.site/raycast-snippet-manager/) to find duplicates, compare similar snippets, and edit keywords or tags. This optional, independent tool processes the file locally in your browser. Choose **Export JSON** to download a cleaned copy for the next step.

2. Run **Import Snippets to Text Replacements**, choose the file, and press Return. The extension compares the export with macOS before showing the list. Nothing starts selected.
3. Search by name, keyword, or text. Press Return to toggle one snippet or ⇧⌘A to select all eligible matches across **New Shortcuts** and **Keyword Conflicts**. Your selections persist across searches. Press ⇧⌘D to clear them.
4. On a selectable row, press ⌘Return to review only your selected shortcuts. New shortcuts are included by default. For each conflict, compare the current and proposed text and press Return if you want to overwrite the existing text.
5. In review, press ⌘Return to hide or show the text comparison. Press ⇧⌘Return to apply the selected changes and confirm the totals across all searches. The action and confirmation appear in red if the batch includes overwrites. Press Escape to go back without saving.

The selection list marks a keyword with **Conflict** when macOS has a different expansion. Hover over the tag to preview the current text. Selecting a conflict only brings it into review. A blue shield means macOS will keep its existing text. An orange pencil marks an approved overwrite.

**Skipped** entries appear only in the selection list and cannot be selected. **Unchanged** means the shortcut and text already match. **Multiple Matches** means several macOS entries use the same shortcut. The extension also skips conflicting definitions in the export, snippets without a usable keyword or text, and snippets with Raycast [dynamic placeholders](https://manual.raycast.com/dynamic-placeholders).

This is a manual, one-way import. Repeat it with a fresh export to pick up later changes. The command never deletes shortcuts or changes your Raycast library. If a shortcut you are adding or updating changes in macOS before you confirm, the import stops without saving the batch. Return to the file picker and choose **Browse Snippets** again to refresh the comparison.

The extension processes the file locally and writes directly to the macOS text replacement database. Raycast’s [JSON exports](https://manual.raycast.com/import-export) are unencrypted. Keep your export private. Apple handles [sync across devices](https://support.apple.com/guide/mac-help/mchl2a7bd795/mac) when you use iCloud Drive.

## Import macOS replacements into Raycast

Run **Import Text Replacements to Snippets** to send your active macOS text replacements to Raycast’s snippet importer.
