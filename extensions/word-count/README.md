# Word Count

Count characters, letters, words, sentences, and paragraphs in text.

[![](https://shields.io/badge/Raycast-Cross--Extension-eee?labelColor=FF6363&logo=raycast&logoColor=fff&style=flat-square)](https://github.com/LitoMore/raycast-cross-extension-conventions)

## How counts work

Word Count uses `Intl.Segmenter` with the default locale of the Raycast runtime. For example, `你好，世界！` counts as 6 characters, 4 letters, 2 words, and 1 sentence.

The letter count includes each grapheme containing a Unicode letter, including Chinese characters. Spaces, punctuation, digits, and emoji do not add to the letter count. A combined emoji such as 👨‍👩‍👧‍👦 counts as one character.

Reading and speaking times use character counts for Chinese, Japanese, and Korean text and word counts for other text. Word boundaries can vary with the runtime's language data.

## Tips

- The command will automatically count any text in your clipboard. To clear, use `⌘ + E`.
- Press `⌘ + T` to include or exclude whitespace from the character count.

### Count from Screenshot (macOS only)

Capture text on screen and get character, letter, word, sentence, and paragraph counts using OCR.

**Requirements:** This feature uses [Raycast Cross-Extension](https://github.com/LitoMore/raycast-cross-extension-conventions) and requires the [ScreenOCR](https://www.raycast.com/huzef44/screenocr) extension to be installed on your Mac. When you run this command, it will launch ScreenOCR to capture the text and return the results back to Word Count.

- Press `Esc` to cancel screenshot capture
- Works best with clear, high-contrast text
