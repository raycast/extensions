function escapeTrailingHashes(line: string): string {
  let end = line.length;
  while (end > 0 && /\s/.test(line.charAt(end - 1))) end--;
  let start = end;
  while (start > 0 && line.charAt(start - 1) === "#") start--;
  return start === end ? line : `${line.slice(0, start)}\\${line.slice(start)}`;
}

// Escapes only what can start formatting. Raycast shows any other backslash escape literally,
// so escaping every punctuation mark printed "Re\\: hello".
export function escapeMarkdown(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      escapeTrailingHashes(line.replace(/[\\`*_[\]<>|~]/g, "\\$&"))
        .replace(/^(\s*)([#>+-]|=+\s*$)/, "$1\\$2")
        .replace(/^(\s*\d+)([.)])/, "$1\\$2"),
    )
    .join("\n");
}

export function sanitizeMarkdown(markdown: string): string {
  return markdown.replace(/!\[/g, "!\\[").replace(/<(?=[A-Za-z!/?])/g, "&lt;");
}
