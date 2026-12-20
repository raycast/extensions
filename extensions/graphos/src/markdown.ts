export function codeBlock(text: string, language = ""): string {
  // A response must not be able to close its code block and render arbitrary Markdown.
  const longest = text.match(/`+/g)?.reduce((max, run) => Math.max(max, run.length), 0) ?? 0;
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}
