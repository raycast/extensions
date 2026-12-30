/**
 * A site refusing every further request for now: HTTP 429, YouTube's bot check
 * ("Sign in to confirm you're not a bot") and its rate-limit notice ("This
 * content isn't available, try again later"). One matcher for the three places
 * that must agree: the probe and the playlist download stop at such a line,
 * and a YouTube one starts the cooldown.
 */
const SITE_BLOCK =
  /\bHTTP (?:Error )?429\b|Too Many Requests|confirm you['’]?re not a bot|This content isn['’]?t available,\s*try again later|\brate[- ]limit(?:ed)?\b/i;

/** True when `text` (a tool's error output, or one line of it) says the site is refusing requests for now. */
export function isSiteBlock(text: string): boolean {
  return SITE_BLOCK.test(text);
}

/** True for one line of yt-dlp's stderr that is such an error — not a warning that only mentions a retry. */
export function isSiteBlockError(line: string): boolean {
  return /^ERROR:/.test(line.trim()) && isSiteBlock(line);
}

/**
 * What a toast says instead of the site's own words. A bot check reads "Sign
 * in to confirm…" and yt-dlp adds cookie advice, but a block is no login
 * problem: signing in doesn't lift it, and only puts the account at risk.
 */
export const SITE_BLOCK_REASON = "The site is refusing downloads for now (a rate limit or a bot check).";
export const SITE_BLOCK_MESSAGE = `${SITE_BLOCK_REASON} Try again later.`;
