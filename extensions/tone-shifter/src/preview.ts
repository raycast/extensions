const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const words = new Intl.Segmenter(undefined, { granularity: "word" });

export function measure(text: string) {
  let characters = 0;
  let wordCount = 0;
  const segments = graphemes.segment(text)[Symbol.iterator]();
  while (!segments.next().done) characters += 1;
  for (const segment of words.segment(text)) if (segment.isWordLike) wordCount += 1;
  return { characters, words: wordCount };
}

export function literalText(text: string) {
  // Backslash-escaped brackets and parentheses can become math delimiters in Raycast.
  return text
    .replace(/[\\`*_{}[\]()<>#+.!|~&$\-]/g, (char) => `&#${char.charCodeAt(0)};`)
    .replace(/\r\n?|\n/g, "  \n");
}

export function preview(text: string, output: string) {
  const before = measure(text);
  const after = measure(output);
  const compact = Math.max(before.characters, after.characters) > 300;
  const same = text.trim() === output.trim();
  const wordCount = `${before.words.toLocaleString()} → ${after.words.toLocaleString()}`;
  const characterCount = `${before.characters.toLocaleString()} → ${after.characters.toLocaleString()}`;
  const markdown = [
    same ? "### No changes needed" : "### Rewrite",
    literalText(output),
    compact ? `---\n\nWords **${wordCount}** · Characters **${characterCount}**` : "",
    !compact && !same ? `---\n\n**Original**\n\n> ${literalText(text).replace(/\n/g, "\n> ")}` : "",
  ].filter(Boolean).join("\n\n");
  return { markdown, compact, wordCount, characterCount };
}
