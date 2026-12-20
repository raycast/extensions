// Which site a link belongs to, for the queue (one batch job per site at a time) and for holding a site's waiting jobs
// after it refused a download. Pure and free of Raycast, so the worker can use it.

/** Hosts that are one site under another name. */
const SAME_SITE: Record<string, string> = {
  "youtu.be": "youtube.com",
  "music.youtube.com": "youtube.com",
  "youtube-nocookie.com": "youtube.com",
};

/**
 * The link's host, lowercased, without a leading `www.`, `m.` or `mobile.`, with YouTube's other hosts read as
 * `youtube.com`. Empty when the link cannot be read.
 */
export function siteOf(url: string): string {
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return "";
  }
  host = host.replace(/\.$/, "").replace(/^(?:www|m|mobile)\./, "");
  return SAME_SITE[host] ?? host;
}
