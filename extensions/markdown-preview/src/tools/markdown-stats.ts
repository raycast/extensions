import { markdownStats } from "../lib/stats";

type Input = {
  /** The Markdown text to measure. */
  markdown: string;
};

/**
 * Counts the words (without Markdown syntax), characters, lines and headings of a Markdown text and estimates its reading time in minutes.
 */
export default function tool(input: Input) {
  return markdownStats(input.markdown);
}
