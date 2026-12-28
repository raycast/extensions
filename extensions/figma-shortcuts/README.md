# Figma Shortcuts

A [Raycast](https://raycast.com) extension for quickly finding and copying Figma keyboard shortcuts.

## Features

- **Search** across 170+ shortcuts by name, category, or keyword (e.g. "autolayout", "bold", "align")
- **12 categories**: Tools, View, Zoom, Arrange, Auto Layout, Components, Text, Editing, Shape, Selection, Cursor, Transform
- **Platform support**: macOS and Windows — set once in Raycast Preferences, switch anytime from the search bar dropdown
- **Copy to clipboard**: press `Enter` to copy the shortcut (e.g. `Cmd+Shift+A`), `Shift+Enter` to copy the action name
- **Up to date**: shortcuts checked against the Figma Help Center (December 2026), U.S. QWERTY / Generic keyboard layout

## Usage

1. Open Raycast (`Alt+Space`)
2. Type `figma shortcut`
3. Search for a shortcut (e.g. `autolayout`, `mask`, `flip`)
4. Press `Enter` to copy the shortcut to your clipboard

## Platform Configuration

Go to **Raycast Preferences → Extensions → Figma Shortcuts → Platform** and select your OS:

| Platform | Modifier names used                                        |
| -------- | ---------------------------------------------------------- |
| macOS    | `Cmd` (Command), `Alt` (Option), `Ctrl` (Control), `Shift` |
| Windows  | `Ctrl`, `Alt`, `Shift`                                     |

> Figma has no native Linux app. In the browser on Linux, use the Windows shortcuts.

> Using a non-US keyboard? Some shortcuts are remapped in Figma — see
> [Select keyboard layout](https://help.figma.com/hc/en-us/articles/5665442977431-Select-keyboard-layout).

## Shortcuts Reference

### Tools

| Action                    | macOS         | Windows        |
| ------------------------- | ------------- | -------------- |
| Move                      | `V`           | `V`            |
| Hand (Pan)                | `H`           | `H`            |
| Scale                     | `K`           | `K`            |
| Frame                     | `F`           | `F`            |
| Section                   | `Shift+S`     | `Shift+S`      |
| Rectangle                 | `R`           | `R`            |
| Ellipse                   | `O`           | `O`            |
| Line                      | `L`           | `L`            |
| Arrow                     | `Shift+L`     | `Shift+L`      |
| Pen                       | `P`           | `P`            |
| Pencil                    | `Shift+P`     | `Shift+P`      |
| Text                      | `T`           | `T`            |
| Place Image or Video      | `Cmd+Shift+K` | `Ctrl+Shift+K` |
| Comment                   | `C`           | `C`            |
| Color Picker (Eyedropper) | `I`           | `I`            |
| Slice                     | `S`           | `S`            |
| Zoom Tool (hold)          | `Z`           | `Z`            |
| Actions Menu              | `Cmd+K`       | `Ctrl+K`       |
| Quick Actions             | `Cmd+/`       | `Ctrl+/`       |
| Toggle Dev Mode           | `Shift+D`     | `Shift+D`      |
| Measurement (Dev Mode)    | `Shift+M`     | `Shift+M`      |
| Annotation (Dev Mode)     | `Shift+T`     | `Shift+T`      |
| Run Last Plugin           | `Cmd+Alt+P`   | `Ctrl+Alt+P`   |

### View

| Action                   | macOS           | Windows          |
| ------------------------ | --------------- | ---------------- |
| Show / Hide UI           | `Cmd+\`         | `Ctrl+\`         |
| Show / Hide Left Sidebar | `Cmd+Shift+\`   | `Ctrl+Shift+\`   |
| Multiplayer Cursors      | `Cmd+Alt+\`     | `Ctrl+Alt+\`     |
| Rulers                   | `Shift+R`       | `Shift+R`        |
| Show Outlines            | `Cmd+Shift+O`   | `Ctrl+Shift+O`   |
| Pixel Preview            | `Ctrl+P`        | `Ctrl+Alt+P`     |
| Layout Guides            | `Shift+G`       | `Shift+G`        |
| Pixel Grid               | `Shift+'`       | `Shift+'`        |
| Snap to Pixel Grid       | `Cmd+Shift+'`   | `Ctrl+Shift+'`   |
| Show / Hide Comments     | `Shift+C`       | `Shift+C`        |
| Layers Panel             | `Alt+1`         | `Alt+1`          |
| Assets Panel             | `Alt+2`         | `Alt+2`          |
| Design Panel             | `Alt+8`         | `Alt+8`          |
| Prototype Panel          | `Alt+9`         | `Alt+9`          |
| Presentation View        | `Cmd+Alt+Enter` | `Ctrl+Alt+Enter` |
| Keyboard Shortcuts Panel | `Ctrl+Shift+?`  | `Ctrl+Shift+?`   |

### Zoom

| Action                           | macOS       | Windows     |
| -------------------------------- | ----------- | ----------- |
| Zoom In                          | `Cmd++`     | `Ctrl++`    |
| Zoom Out                         | `Cmd+-`     | `Ctrl+-`    |
| Zoom to 100%                     | `Shift+0`   | `Shift+0`   |
| Zoom to Fit                      | `Shift+1`   | `Shift+1`   |
| Zoom to Selection                | `Shift+2`   | `Shift+2`   |
| Zoom to Next Frame               | `N`         | `N`         |
| Zoom to Previous Frame           | `Shift+N`   | `Shift+N`   |
| Go to Next Frame (keep zoom)     | `End`       | `End`       |
| Go to Previous Frame (keep zoom) | `Home`      | `Home`      |
| Next Page                        | `Page Down` | `Page Down` |
| Previous Page                    | `Page Up`   | `Page Up`   |

### Arrange

| Action                        | macOS         | Windows            |
| ----------------------------- | ------------- | ------------------ |
| Bring Forward                 | `Cmd+]`       | `Ctrl+]`           |
| Send Backward                 | `Cmd+[`       | `Ctrl+[`           |
| Bring to Front                | `Cmd+Alt+]`   | `Ctrl+Shift+]`     |
| Send to Back                  | `Cmd+Alt+[`   | `Ctrl+Shift+[`     |
| Align Left                    | `Alt+A`       | `Alt+A`            |
| Align Right                   | `Alt+D`       | `Alt+D`            |
| Align Top                     | `Alt+W`       | `Alt+W`            |
| Align Bottom                  | `Alt+S`       | `Alt+S`            |
| Align Horizontal Centers      | `Alt+H`       | `Alt+H`            |
| Align Vertical Centers        | `Alt+V`       | `Alt+V`            |
| Distribute Horizontal Spacing | `Ctrl+Alt+H`  | `Ctrl+Alt+Shift+H` |
| Distribute Vertical Spacing   | `Ctrl+Alt+V`  | `Ctrl+Alt+Shift+V` |
| Tidy Up                       | `Ctrl+Alt+T`  | `Ctrl+Alt+Shift+T` |
| Group Selection               | `Cmd+G`       | `Ctrl+G`           |
| Frame Selection               | `Cmd+Alt+G`   | `Ctrl+Alt+G`       |
| Ungroup                       | `Cmd+Shift+G` | `Ctrl+Shift+G`     |
| Use as Mask                   | `Cmd+Ctrl+M`  | `Ctrl+Alt+M`       |
| Flip Horizontal               | `Shift+H`     | `Shift+H`          |
| Flip Vertical                 | `Shift+V`     | `Shift+V`          |
| Lock / Unlock Layer           | `Cmd+Shift+L` | `Ctrl+Shift+L`     |
| Show / Hide Layer             | `Cmd+Shift+H` | `Ctrl+Shift+H`     |
| Collapse All Layers           | `Alt+L`       | `Alt+L`            |

### Auto Layout

| Action                                            | macOS                   | Windows                 |
| ------------------------------------------------- | ----------------------- | ----------------------- |
| Add Auto Layout                                   | `Shift+A`               | `Shift+A`               |
| Suggest Auto Layout                               | `Ctrl+Shift+A`          | `Ctrl+Alt+Shift+A`      |
| Remove Auto Layout                                | `Alt+Shift+A`           | `Alt+Shift+A`           |
| Edit Padding on All Sides (panel)                 | `Cmd+Click`             | `Ctrl+Click`            |
| Set Alignment (alignment box focused)             | `Arrow Keys`            | `Arrow Keys`            |
| Align to Edge (alignment box focused)             | `W / A / S / D`         | `W / A / S / D`         |
| Toggle Baseline Alignment (alignment box focused) | `B`                     | `B`                     |
| Toggle Auto Gap (alignment box focused)           | `X`                     | `X`                     |
| Padding on Opposite Sides (drag)                  | `Alt+Drag`              | `Alt+Drag`              |
| Padding on All Sides (drag)                       | `Alt+Shift+Drag`        | `Alt+Shift+Drag`        |
| Set Hug Contents                                  | `Double-click Edge`     | `Double-click Edge`     |
| Set Fill Container                                | `Alt+Double-click Edge` | `Alt+Double-click Edge` |

### Components

| Action               | macOS            | Windows            |
| -------------------- | ---------------- | ------------------ |
| Create Component     | `Cmd+Alt+K`      | `Ctrl+Alt+K`       |
| Detach Instance      | `Cmd+Alt+B`      | `Ctrl+Alt+B`       |
| Go to Main Component | `Ctrl+Alt+Cmd+K` | `Ctrl+Alt+Shift+K` |
| Quick Insert         | `Shift+I`        | `Shift+I`          |
| Libraries            | `Alt+3`          | `Alt+3`            |

### Text

| Action                  | macOS         | Windows        |
| ----------------------- | ------------- | -------------- |
| Bold                    | `Cmd+B`       | `Ctrl+B`       |
| Italic                  | `Cmd+I`       | `Ctrl+I`       |
| Underline               | `Cmd+U`       | `Ctrl+U`       |
| Strikethrough           | `Cmd+Shift+X` | `Ctrl+Shift+X` |
| Increase Font Size      | `Cmd+Shift+>` | `Ctrl+Shift+>` |
| Decrease Font Size      | `Cmd+Shift+<` | `Ctrl+Shift+<` |
| Increase Font Weight    | `Cmd+Alt+>`   | `Ctrl+Alt+>`   |
| Decrease Font Weight    | `Cmd+Alt+<`   | `Ctrl+Alt+<`   |
| Increase Line Height    | `Alt+Shift+>` | `Alt+Shift+>`  |
| Decrease Line Height    | `Alt+Shift+<` | `Alt+Shift+<`  |
| Increase Letter Spacing | `Alt+>`       | `Alt+>`        |
| Decrease Letter Spacing | `Alt+<`       | `Alt+<`        |
| Text Align Left         | `Cmd+Alt+L`   | `Ctrl+Alt+L`   |
| Text Align Center       | `Cmd+Alt+T`   | `Ctrl+Alt+T`   |
| Text Align Right        | `Cmd+Alt+R`   | `Ctrl+Alt+R`   |
| Text Justify            | `Cmd+Alt+J`   | `Ctrl+Alt+J`   |
| Bulleted List           | `Cmd+Shift+8` | `Ctrl+Shift+8` |
| Numbered List           | `Cmd+Shift+7` | `Ctrl+Shift+7` |

### Editing

| Action                    | macOS         | Windows        |
| ------------------------- | ------------- | -------------- |
| Undo                      | `Cmd+Z`       | `Ctrl+Z`       |
| Redo                      | `Cmd+Shift+Z` | `Ctrl+Shift+Z` |
| Copy                      | `Cmd+C`       | `Ctrl+C`       |
| Cut                       | `Cmd+X`       | `Ctrl+X`       |
| Paste                     | `Cmd+V`       | `Ctrl+V`       |
| Paste over Selection      | `Cmd+Shift+V` | `Ctrl+Shift+V` |
| Paste to Replace          | `Cmd+Shift+R` | `Ctrl+Shift+R` |
| Copy as PNG               | `Cmd+Shift+C` | `Ctrl+Shift+C` |
| Duplicate                 | `Cmd+D`       | `Ctrl+D`       |
| Copy Properties           | `Cmd+Alt+C`   | `Ctrl+Alt+C`   |
| Paste Properties          | `Cmd+Alt+V`   | `Ctrl+Alt+V`   |
| Delete                    | `Backspace`   | `Delete`       |
| Rename Layer              | `Cmd+R`       | `Ctrl+R`       |
| Edit Shape, Image or Text | `Enter`       | `Enter`        |
| Done Editing              | `Escape`      | `Escape`       |
| Find and Replace          | `Cmd+F`       | `Ctrl+F`       |
| Export                    | `Cmd+Shift+E` | `Ctrl+Shift+E` |
| Save to Version History   | `Cmd+Alt+S`   | `Ctrl+Alt+S`   |

### Shape

| Action                     | macOS             | Windows           |
| -------------------------- | ----------------- | ----------------- |
| Paint Bucket (vector edit) | `B`               | `B`               |
| Bend Tool (vector edit)    | `Cmd (hold)`      | `Ctrl (hold)`     |
| Remove Fill                | `Alt+/`           | `Alt+/`           |
| Remove Stroke              | `Shift+/`         | `Shift+/`         |
| Swap Fill and Stroke       | `Shift+X`         | `Shift+X`         |
| Outline Stroke             | `Cmd+Alt+O`       | `Ctrl+Alt+O`      |
| Join Selection             | `Cmd+J`           | `Ctrl+J`          |
| Smooth Join Selection      | `Cmd+Shift+J`     | `Ctrl+Shift+J`    |
| Delete and Heal            | `Shift+Backspace` | `Shift+Backspace` |
| Union Selection            | `Alt+Shift+U`     | `Alt+Shift+U`     |
| Subtract Selection         | `Alt+Shift+S`     | `Alt+Shift+S`     |
| Intersect Selection        | `Alt+Shift+I`     | `Alt+Shift+I`     |
| Exclude Selection          | `Alt+Shift+E`     | `Alt+Shift+E`     |
| Flatten Selection          | `Cmd+E`           | `Ctrl+E`          |

### Selection

| Action                   | macOS         | Windows        |
| ------------------------ | ------------- | -------------- |
| Select All               | `Cmd+A`       | `Ctrl+A`       |
| Select Inverse           | `Cmd+Shift+A` | `Ctrl+Shift+A` |
| Select Matching Layers   | `Cmd+Alt+A`   | `Ctrl+Alt+A`   |
| Deep Select              | `Cmd+Click`   | `Ctrl+Click`   |
| Deep Select with Marquee | `Cmd+Drag`    | `Ctrl+Drag`    |
| Select Children          | `Enter`       | `Enter`        |
| Select Parent            | `Shift+Enter` | `Shift+Enter`  |
| Select Next Sibling      | `Tab`         | `Tab`          |
| Select Previous Sibling  | `Shift+Tab`   | `Shift+Tab`    |
| Deselect All             | `Escape`      | `Escape`       |

### Cursor

| Action                          | macOS                    | Windows                  |
| ------------------------------- | ------------------------ | ------------------------ |
| Measure to Selection            | `Alt (hover)`            | `Alt (hover)`            |
| Duplicate while Moving          | `Alt (while dragging)`   | `Alt (while dragging)`   |
| Resize from Center              | `Alt (while resizing)`   | `Alt (while resizing)`   |
| Resize Proportionally           | `Shift (while resizing)` | `Shift (while resizing)` |
| Crop Image / Ignore Constraints | `Cmd (while resizing)`   | `Ctrl (while resizing)`  |
| Move while Drawing              | `Space (while drawing)`  | `Space (while drawing)`  |

### Transform

| Action               | macOS               | Windows              |
| -------------------- | ------------------- | -------------------- |
| Resize Frame to Fit  | `Cmd+Alt+Shift+R`   | `Ctrl+Alt+Shift+R`   |
| Rotate 1°            | `Cmd+Alt+Up / Down` | `Ctrl+Alt+Up / Down` |
| Show Rotation Origin | `Alt+R`             | `Alt+R`              |
| Nudge (small)        | `Arrow Keys`        | `Arrow Keys`         |
| Nudge (big)          | `Shift+Arrow Keys`  | `Shift+Arrow Keys`   |
| Set Opacity 10%      | `1`                 | `1`                  |
| Set Opacity 20%      | `2`                 | `2`                  |
| Set Opacity 30%      | `3`                 | `3`                  |
| Set Opacity 40%      | `4`                 | `4`                  |
| Set Opacity 50%      | `5`                 | `5`                  |
| Set Opacity 60%      | `6`                 | `6`                  |
| Set Opacity 70%      | `7`                 | `7`                  |
| Set Opacity 80%      | `8`                 | `8`                  |
| Set Opacity 90%      | `9`                 | `9`                  |
| Set Opacity 100%     | `0`                 | `0`                  |
| Set Opacity 0%       | `00`                | `00`                 |

## Development

```bash
npm install
npm run dev      # start in Raycast dev mode
npm run build    # production build
npm run lint     # run linter
```

## License

MIT
