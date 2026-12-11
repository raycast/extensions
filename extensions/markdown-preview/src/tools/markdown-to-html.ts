import { renderOptions } from "../lib/raycast";
import { htmlDocument, markdownToHtml, titleFromMarkdown } from "../lib/render";

type Input = {
  /** The Markdown to convert, exactly as the user wrote it. */
  markdown: string;
  /** True to get a complete, styled HTML page instead of an HTML fragment. */
  standalone?: boolean;
};

/**
 * Converts Markdown (GitHub Flavored Markdown) to HTML, using the extension's line-break and sanitizing preferences.
 */
export default function tool(input: Input) {
  const html = markdownToHtml(input.markdown, renderOptions());
  return { html: input.standalone ? htmlDocument(titleFromMarkdown(input.markdown), html) : html };
}
