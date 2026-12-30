export const inboxUrl = "https://www.instagram.com/direct/inbox/";
export const exploreUrl = "https://www.instagram.com/explore/";
export const reelsUrl = "https://www.instagram.com/reels/";

export const usernameHint =
  "Enter a valid Instagram username (1–30 letters, numbers, periods, or underscores) or a profile URL.";

export const threadHint =
  "Paste an Instagram group thread URL (instagram.com/direct/t/…) or a thread ID with 5 to 39 digits.";

export const launchHint = "Enter a saved nickname, @username, profile URL, or group thread URL/ID.";

const profilePathPattern = /^(?:https?:\/\/)?(?:(?:www|m)\.)?instagram\.com\/(?:_u\/)?([^/?#]+)/i;

const dmPathPattern = /^(?:https?:\/\/)?(?:www\.)?ig\.me\/m\/([^/?#]+)\/?(?:[?#].*)?$/i;

const threadPathPattern = /^(?:https?:\/\/)?(?:(?:www|m)\.)?instagram\.com\/direct\/t\/(\d+)\/?(?:[?#].*)?$/i;

/** Paths that are Instagram product pages, not profile usernames. */
const reservedFirstSegments = new Set([
  "_u", // A missing username after /_u/ must never open a DM to the prefix itself.
  "about",
  "accounts",
  "acl",
  "api",
  "challenge",
  "developer",
  "direct",
  "directory",
  "emails",
  "explore",
  "graphql",
  "legal",
  "lite",
  "live",
  "nametag",
  "oauth",
  "p",
  "privacy",
  "reel",
  "reels",
  "share",
  "stories",
  "tv",
  "web",
]);

export function isValidUsername(candidate: string): boolean {
  return (
    /^[A-Za-z0-9._]{1,30}$/.test(candidate) &&
    !candidate.startsWith(".") &&
    !candidate.endsWith(".") &&
    !candidate.includes("..")
  );
}

export function isValidThreadId(candidate: string): boolean {
  return /^\d{5,39}$/.test(candidate);
}

export function normalizeUsername(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  const profile = raw.match(profilePathPattern)?.[1];
  if (profile && reservedFirstSegments.has(profile.toLowerCase())) {
    return undefined;
  }
  const username = profile ?? raw.match(dmPathPattern)?.[1] ?? raw.replace(/^@+/, "").trim();
  return isValidUsername(username) ? username.toLowerCase() : undefined;
}

export function normalizeThreadId(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const candidate = raw.match(threadPathPattern)?.[1] ?? raw.replace(/^#/, "");
  if (!isValidThreadId(candidate)) return undefined;
  return candidate;
}

export function dmUrl(username: string): string {
  return `https://ig.me/m/${username}`;
}

export function profileUrl(username: string): string {
  return `https://www.instagram.com/${username}/`;
}

export function threadUrl(threadId: string): string {
  return `https://www.instagram.com/direct/t/${threadId}/`;
}

export type LaunchTarget =
  { kind: "user"; username: string; url: string } | { kind: "group"; threadId: string; url: string };

/** Resolve a typed query to a public Instagram deep link (no nickname lookup). */
export function resolveDirectTarget(value: string | undefined): LaunchTarget | undefined {
  // An explicit @ or profile URL still selects a numeric username.
  const threadId = normalizeThreadId(value);
  if (threadId) {
    return { kind: "group", threadId, url: threadUrl(threadId) };
  }

  const username = normalizeUsername(value);
  if (username) {
    return { kind: "user", username, url: dmUrl(username) };
  }

  return undefined;
}
