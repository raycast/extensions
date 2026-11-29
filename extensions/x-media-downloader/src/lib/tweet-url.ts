const TWEET_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
]);

export interface ParsedTweet {
  username: string;
  tweetId: string;
}

export function parseTweetUrl(input: string | null | undefined): ParsedTweet | null {
  const trimmed = input?.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (!TWEET_HOSTS.has(url.hostname.toLowerCase())) return null;

  const match = url.pathname.match(/^\/([^/]+)\/status\/(\d+)/i);
  if (!match) return null;

  return { username: match[1], tweetId: match[2] };
}
