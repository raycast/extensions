import { MAX_PAGE_CHARS, readPage } from "../lib/brightdata";

type Input = {
  /**
   * The full URL of the public page to read, including https://. Use a URL the user gave or one returned by search-web; never guess a URL.
   */
  url: string;
};

/**
 * Read any public web page through Bright Data, which handles blocks and CAPTCHAs, and return its content as Markdown.
 */
export default async function tool(input: Input) {
  const markdown = await readPage(input.url);
  const truncated = markdown.length > MAX_PAGE_CHARS;
  return {
    url: input.url,
    content: truncated ? markdown.slice(0, MAX_PAGE_CHARS) : markdown,
    truncated,
  };
}
