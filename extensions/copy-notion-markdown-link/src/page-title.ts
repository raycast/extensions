/**
 * Notion desktop window titles are `{page title} | {workspace name}`.
 * The workspace suffix is only the last ASCII ` | ` segment.
 */
const WORKSPACE_SEPARATOR = " | ";

/**
 * Returns the link title for a Notion window title.
 *
 * With `includeWorkspaceName` off, the trailing workspace segment is removed.
 * Full-width pipes (`｜`) and any earlier ASCII `|` stay in the page title.
 * A title with no ` | ` suffix is returned unchanged. If removing the suffix
 * would leave an empty title, the original title is kept.
 */
export function pageTitleFromWindowTitle(windowTitle: string, includeWorkspaceName: boolean): string {
  const trimmed = windowTitle.trim();
  if (includeWorkspaceName) {
    return trimmed;
  }

  const separatorIndex = trimmed.lastIndexOf(WORKSPACE_SEPARATOR);
  if (separatorIndex === -1) {
    return trimmed;
  }

  const pageTitle = trimmed.slice(0, separatorIndex).trim();
  return pageTitle.length === 0 ? trimmed : pageTitle;
}

/** Page title used inside a Markdown link, with square brackets escaped. */
export function markdownLinkTitle(windowTitle: string, includeWorkspaceName: boolean): string {
  const pageTitle = pageTitleFromWindowTitle(windowTitle, includeWorkspaceName);
  if (pageTitle.length === 0) {
    return "Notion Page";
  }

  return pageTitle.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
}
