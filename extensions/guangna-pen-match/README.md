# Guangna Pen Match

Pick any color on your screen and instantly see which **Guangna direct-liquid acrylic marker pens** match it best, ranked from closest to furthest.

Works on Raycast for **macOS** and **Windows**.

## Commands

| Command | What it does |
| --- | --- |
| **Pick Pen Color** | Opens the screen color picker. Click any pixel and the list of matching pens opens. |
| **Find Pen by Color** | Type a color (`#C2413B`, `c2413b`, `rgb(194 65 59)`, `194 65 59`) to get matches, a pen number (`605`) to find pens similar to that pen, or a name (`rose`) to search the catalog. |

Each result shows the pen's swatch, number and name, and how close it is to your color:

| Tag | ΔE 2000 | Meaning |
| --- | --- | --- |
| Practically identical | < 1 | You can't tell them apart |
| Very close | < 2.5 | Only noticeable side by side |
| Close | < 5 | Same color, slightly different |
| Similar | < 10 | Same color family |
| Loose match / Different color | ≥ 10 | Best available, but clearly different |

Matches are ranked with CIEDE2000, a standard formula for how different two colors look to the human eye.

### Actions

- Copy the pen number, number + name, or hex
- Find pens similar to this one (⌘⇧F / Ctrl+Shift+F)
- Pick another color (⌘⇧P / Ctrl+Shift+P)
- Toggle the detail panel (⌘D / Ctrl+D)

### Preferences

- **Include metallic pens**: also suggest the metallic set (330–377).
- **Number of matches**: how many pens to list.

## Requirements

Screen picking is done by the free [Color Picker](https://www.raycast.com/thomas/color-picker) extension. Install it from the Store; the first time you run **Pick Pen Color** without it, you'll be taken to its Store page.

## About the pen colors

The catalog holds 488 pens: 440 standard and 48 metallic. Pen numbers and names come from the official Guangna color chart, and each color was sampled from its printed swatch.

- Colors come from a printed chart, not from the real ink, so treat matches as a strong hint rather than an exact answer.
- Very dark pens are printed almost black on the chart, so they all match black closely.
- Metallic pens are matched on their flat printed color; the shine isn't captured.

## Development

```bash
npm install
npm run dev      # live reload inside Raycast
npm test         # color math and data tests
npm run lint
```
