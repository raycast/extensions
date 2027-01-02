/**
 * Sunsama web links. Pure, so they're unit-testable — no Raycast or MCP
 * imports here.
 */

/**
 * An address from Sunsama as a URL, or undefined unless it is a web address.
 * Any other scheme would reach whichever app on the computer claims it.
 */
export function webUrl(address: string | undefined): URL | undefined {
  if (!address) return undefined;
  try {
    const url = new URL(address);
    return /^https?:$/.test(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Whether a URL is on a site, such as trello.com, or a subdomain of it. */
export function isOnSite(url: URL, site: string): boolean {
  return url.hostname === site || url.hostname.endsWith(`.${site}`);
}

/**
 * The workspace slug from whatever the user pasted: a full task URL, the
 * workspace URL, or the bare slug. Returns null when there's nothing usable.
 */
export function workspaceSlug(input: string | undefined): string | null {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return null;

  // Prefer the slug out of a URL, so pasting a full task link works.
  const fromUrl = trimmed.match(/\/group\/([^/?#\s]+)/);
  const slug = fromUrl ? fromUrl[1] : trimmed.replace(/^\/+|\/+$/g, "");

  // Anything with a slash, space, or protocol left in it isn't a slug.
  return /^[\w.-]+$/.test(slug) ? slug : null;
}

/**
 * The Sunsama web link for a task. Sunsama scopes tasks to a workspace, and
 * the MCP server doesn't expose the slug, so it has to come from the setting —
 * callers resolve it with `workspaceSlug` first and skip the link without one.
 */
export function taskWebUrl(slug: string, taskId: string): string {
  return `https://app.sunsama.com/group/${slug}?taid=${encodeURIComponent(taskId)}`;
}

/**
 * The link "Open in Sunsama" uses for a task. Deep links
 * (`sunsama://action/details/<id>`) open the desktop app and need no
 * workspace; otherwise it's the web link, which needs the workspace slug.
 * Returns undefined when neither can be built.
 */
export function taskUrl(
  taskId: string,
  slug: string | null,
  useDeepLinks: boolean,
): string | undefined {
  if (useDeepLinks) {
    return `sunsama://action/details/${encodeURIComponent(taskId)}`;
  }
  return slug ? taskWebUrl(slug, taskId) : undefined;
}
