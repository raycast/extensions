// Which site a link belongs to, for the queue (one batch job per site at a time) and for holding a site's waiting jobs
// after it refused a download. Pure and free of Raycast, so the worker can use it.

/** Sites that are one site under another name. */
const SAME_SITE: Record<string, string> = {
  "youtu.be": "youtube.com",
  "youtube-nocookie.com": "youtube.com",
};

/**
 * The second-level labels under which a two-letter country code hands out names (`bbc.co.uk`, `abc.net.au`): there
 * the site is the last three labels, not the last two.
 */
const COUNTRY_SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu"]);

const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * The link's site: its host, lowercased, folded to the registrable domain, so that `www.tiktok.com`, `vm.tiktok.com`
 * and `m.tiktok.com` are one site that refuses together. The last two labels, or three under a country code's usual
 * second level (`news.bbc.co.uk` → `bbc.co.uk`). A heuristic, not the public suffix list: a host it folds too far only
 * holds a few more waiting jobs after a block. YouTube's other names read as `youtube.com`. An IP address and
 * `localhost` stay whole (without the port, which the host never has). Empty when the link cannot be read.
 */
export function siteOf(url: string): string {
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return "";
  }
  host = host.replace(/\.$/, "");
  // `[::1]` and `127.0.0.1` have no labels to fold, and `localhost` is one machine.
  if (host.startsWith("[") || IPV4_RE.test(host) || host === "localhost") return host;
  const labels = host.split(".").filter(Boolean);
  let keep = 2;
  if (
    labels.length >= 3 &&
    labels[labels.length - 1].length === 2 &&
    COUNTRY_SECOND_LEVEL.has(labels[labels.length - 2])
  ) {
    keep = 3;
  }
  const site = labels.slice(-keep).join(".");
  return SAME_SITE[site] ?? site;
}
