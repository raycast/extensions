/**
 * Makes text written by an agent, a memory page or a skill safe to show as Markdown. An image is
 * fetched the moment it is shown, and its address can carry whatever a web page told the agent to
 * put there, so images are shown as their source text instead. Code blocks are left as they are.
 */
export function withoutImages(markdown: string): string {
  let fenced = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      return line.replace(/!\[/g, "!\\[").replace(/<(?=\s*img\b)/gi, "&lt;");
    })
    .join("\n");
}
