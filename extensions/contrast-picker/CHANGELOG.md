# Contrast Picker Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Pick & Check Contrast: pick text and background colors with the native macOS eyedropper, then see the result
- Check Contrast: type, paste or prefill colors from the last two clipboard entries
- WCAG 2.2 AA / AAA (normal and large text) and APCA Lc with minimum font size
- Suggested fixes that keep hue (OKLCH lightness), for text, background or both, for AA, AAA and APCA
- Copy fixes as HEX, OKLCH, RGB or nearest Tailwind color (⌘1–⌘4)
- Accepts HEX, rgb(), hsl(), oklch(), CSS names and Tailwind classes, with transparency
- Pick Palette: pick colors from the screen one after another, then press Esc
- Palette Matrix: WCAG level of every text and background pair in a palette of 2 to 10 colors
- Check Color Blindness: preview and contrast for protanopia, deuteranopia, tritanopia and achromatopsia
- Check Region: drag a box around text and get its text and background colors
- Generate Accessible Palette: 50–950 scale around one color with contrast on white and black, copy as Tailwind or CSS
- WCAG 1.4.11 Non-text Contrast (3:1) in every result, and as a fix target
