<img src="media/icon.png" width="96" height="96" alt="Contrast Picker icon">

# Contrast Picker

A [Raycast](https://raycast.com) accessibility toolkit that starts from the screen.
Pick colors with the native macOS eyedropper, or drag a box around text. No copy and paste.

- Check one pair of colors with WCAG 2.2, APCA and WCAG 1.4.11, and get a fix that keeps the hue.
- Check every pair of a palette in one matrix.
- See your colors as people with color blindness see them.
- Build an accessible 50–950 palette from one color.

## Commands

| Command                         | What it does                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Pick & Check Contrast**       | Opens the eyedropper for the text color, then for the background, then shows the result. Give it a hotkey. |
| **Check Region**                | Drag a box around text on the screen. The text color and the background are found for you.                 |
| **Check Contrast**              | Opens with typed colors, or with your last two copied colors. Shows a form when a color is missing.        |
| **Pick Palette**                | Opens the eyedropper again and again. Click each color of your palette, then press Esc to see the matrix.  |
| **Palette Matrix**              | Checks every text and background pair of 2 to 10 colors in one grid. Keeps your last palette.              |
| **Check Color Blindness**       | Shows two colors as people with protanopia, deuteranopia, tritanopia and achromatopsia see them.           |
| **Generate Accessible Palette** | Builds a 50–950 scale around one color and shows which steps pass on white and black.                      |

## Result view

- WCAG 2.2 ratio with AA / AAA badges for normal and large text
- APCA Lc, polarity and the minimum font size for your font weight
- A preview of the original pair and the suggested fix at your font size and weight
- Fixes that keep the hue and only change OKLCH lightness: change the text color, the background, or both
- A short explanation of the rules that apply to your text size

## Palette Matrix

- One grid for all pairs. Rows are the text color, columns are the background.
- Each cell shows the WCAG ratio and the best level: AAA, AA, Large (AA for large text only) or Fail.
- A list of the best pairs with APCA Lc, and a table of your colors with the nearest Tailwind class.
- Open any pair in the full contrast result to get a fix (`⌘O`).
- Show the whole matrix as seen with color blindness (`⌘⇧B`).
- Add colors from the screen (`⌘N`, or `⌘⇧N` to pick until Esc), edit (`⌘E`) or remove (`⌃X`) colors.
- Type or paste the colors as an argument, for example `#0f172a, #f8fafc, rgb(37, 99, 235)`. Spaces, commas and semicolons separate colors.
- With no colors, it opens your last palette, or your last copied colors.
- Copy the passing pairs (`⌘⇧C`), the matrix as a Markdown table, or the colors.

## Color blindness check

- A preview of your pair for normal vision, protanopia, deuteranopia, tritanopia and achromatopsia
- The WCAG ratio and APCA Lc for each vision type, checked against your fix target and font
- A warning when two colors are hard to tell apart, so you do not use color alone to show a difference
- Open it from a contrast result with `⌘⇧B`

## Accessible palette

- Your color stays exact as one step. The other steps keep its hue and follow a Tailwind-like lightness curve.
- Each step shows its WCAG ratio on white and on black, and the guide tells you which steps are safe for text.
- Copy as Tailwind v4 `@theme`, CSS variables, JSON or Tailwind v3 config (`⌘1` to `⌘4`), or one step (`⌘L`).
- Pick the base color from the screen (`⌘F`).

## Region check

- Drag a box around some text. The most common color is the background. The text is the strongest common color on it.
- Needs the Screen Recording permission for Raycast (System Settings → Privacy & Security).
- For thin text, very small text or text on a photo, pick the two colors with Pick & Check Contrast instead.

## Non-text contrast

Every result also shows WCAG 1.4.11 (3:1) for icons, borders, focus rings and chart lines.
Set **Primary Fix Target** to **WCAG Non-text** to get fixes for UI parts.

## Keyboard shortcuts

| Shortcut            | Action                                          |
| ------------------- | ----------------------------------------------- |
| `↵`                 | Copy the suggested fix in your preferred format |
| `⌘1` `⌘2` `⌘3` `⌘4` | Copy the fix as HEX, OKLCH, RGB, Tailwind       |
| `⌘⇧U`               | Use the fix (check it again as the new pair)    |
| `⌘F` / `⌘B` / `⌘⇧P` | Pick text color / background / both again       |
| `⌘T`                | Swap colors                                     |
| `⌘=` / `⌘⇧W`        | Font size / font weight                         |
| `⌘E`                | Edit colors                                     |
| `⌘⇧B`               | Check color blindness                           |
| `⌘L`                | Copy another fix                                |
| `⌘⇧C`               | Copy a plain-text report                        |

## Accepted color formats

`#a2d26b`, `a2d26b`, `#abc`, `#00000080`, `rgb(162 210 107)`, `hsl(88 52% 62%)`, `oklch(0.8 0.13 128)`, `rebeccapurple`,
Tailwind classes such as `text-slate-500`, `bg-sky-400/50` or `hover:bg-white`.
You can also paste `#767676 on #ffffff` in one field. Transparent text is blended over the background.
A transparent background is shown over white.

## Preferences

- **Primary Fix Target**: WCAG AA (default), WCAG AAA, APCA or WCAG Non-text (3:1)
- **Primary Copy Format**: the format that ↵ uses to copy the fix. HEX (default), OKLCH, RGB or Tailwind. `⌘1` to `⌘4` always use HEX, OKLCH, RGB and Tailwind.
- **Prefill from clipboard**: on by default. Needs Raycast Clipboard History for older entries.

## Credits

- APCA contrast and font lookup from [apca-w3](https://github.com/Myndex/apca-w3) (APCA 0.0.98G-4g, font table 0.1.7 G)
- Color conversion by [Color.js](https://colorjs.io)
- Color blindness simulation from Machado, Oliveira and Fernandes (2009)
- Tailwind palette from [Tailwind CSS](https://tailwindcss.com) v4
- Result view inspired by [Contrast Lab](https://www.raycast.com/fracazo/contrast-lab) by fracazo
