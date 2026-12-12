/**
 * Makes text written by an agent, a memory page or a skill safe to show as Markdown. An image is
 * fetched the moment it is shown, and its address can carry whatever a web page told the agent to
 * put there, so images are shown as their source text instead.
 *
 * Code blocks get no exemption. Telling where one really ends means following the renderer's fence
 * rules exactly, and a mistake there lets an image through; the cost of not trying is a stray
 * backslash in code that contains image syntax.
 */
export function withoutImages(markdown: string): string {
  return markdown.replace(/!\[/g, "!\\[").replace(/<(?=\s*img\b)/gi, "&lt;");
}
