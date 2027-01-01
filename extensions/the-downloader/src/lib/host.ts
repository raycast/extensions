// A link's site as the lists show it. No Raycast here: the menu bar's model uses it and stays pure (kinds.ts, which
// re-exports it, draws with Raycast's icons).

/** The link's host without `www.`, or the link itself when it cannot be read. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
