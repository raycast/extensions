# Emmet Everywhere

A Raycast extension that brings Emmet abbreviations to every app.

1. Run "Expand Emmet Abbreviation" in Raycast
2. Type an abbreviation, e.g. `ul>li.item$*3>a{Link $}`
3. Press **↵** to expand it and preview the HTML
4. Press **↵** again to close the window and paste the HTML into the frontmost app (configurable, see Output)

## Output

The "Output" preference sets what the second **↵** does: paste (default), copy to the clipboard only, or both. **⌘↵** only copies, or pastes if "Copy to Clipboard" is selected.

## Indentation

Set the "Indentation" preference to a tab (default) or 1–8 spaces.

## Maximum Repeats

The "Maximum Repeats" preference sets the highest number of repeated elements in one abbreviation (default: 1,000). With a limit of 100, `li*500` creates only 100 items. This way, a typo like `li*100000` does not block Raycast.

## Cursor (optional)

Off by default. Turn it on with "Place cursor at the first edit point". After pasting, the cursor then jumps to the first empty edit point (tag content or attribute). If all edit points have default values, the first one is selected.

This works by simulating arrow keys, which has some limitations:

- Raycast needs permission under Privacy & Security → Accessibility and Automation ("System Events").
- The position may be off if the editor wraps long lines or reformats pasted code.
- With long HTML, the jump takes a moment. Wait until the cursor has settled before typing.
