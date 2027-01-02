import { getApplications, open } from "@raycast/api";
import { reportError } from "./errors";
import { isOnSite, webUrl } from "./urls";

/** Display names for Sunsama's integration/import service keys. */
const SERVICE_NAMES: Record<string, string> = {
  trello: "Trello",
  github: "GitHub",
  slack: "Slack",
  gmail: "Gmail",
  linear: "Linear",
  clickup: "ClickUp",
  todoist: "Todoist",
  asana: "Asana",
  notion: "Notion",
  googleTasks: "Google Tasks",
  googleCalendar: "Google Calendar",
  website: "Browser",
};

/** Human name for a known service key; undefined for anything unmapped. */
export function serviceName(service?: string): string | undefined {
  return service ? SERVICE_NAMES[service] : undefined;
}

// Cache the promise (not the resolved value) so concurrent calls share one
// getApplications() lookup instead of racing to populate it.
let appNamesPromise: Promise<Set<string>> | null = null;
async function isAppInstalled(name: string): Promise<boolean> {
  if (!appNamesPromise) {
    appNamesPromise = getApplications().then(
      (apps) => new Set(apps.map((a) => a.name.toLowerCase())),
    );
  }
  return (await appNamesPromise).has(name.toLowerCase());
}

/** The Todoist task id from a task URL (last path segment, minus any slug). */
function todoistTaskId(url: URL): string | null {
  // URLs may carry a slug prefix ("buy-milk-6gwW6RxjHwp8hqxr").
  const match = url.pathname.match(/^\/(?:app\/)?task\/(?:[^/]*-)?(\w+)\/?$/i);
  return match ? match[1] : null;
}

/**
 * Open an integration link, preferring the native desktop app at the exact item.
 *
 * - Trello desktop registers the `trello://` scheme — swap the protocol so it
 *   deep-links to the specific card instead of just launching the app.
 * - Todoist desktop registers `todoist://task?id=` — deep-link to the task.
 * - Slack/Linear/etc.: open the `https` URL with the default handler. When the
 *   desktop app is installed it claims its own URLs and navigates to the exact
 *   item; forcing the app via `open(url, app)` only lands on its home screen.
 *   (Slack's `slack://` scheme has no message-level form and needs a team ID the
 *   permalink doesn't carry, so the https permalink is the best we can do.)
 *
 * The address comes from Sunsama, so only a web address is opened, and it only
 * becomes an app link when it is on that app's own site.
 */
export async function openIntegration(
  address: string,
  service?: string,
): Promise<void> {
  const url = webUrl(address);
  if (!url) {
    await reportError(
      new Error("This link isn't a web address."),
      "Couldn't open link",
    );
    return;
  }
  if (
    service === "trello" &&
    isOnSite(url, "trello.com") &&
    (await isAppInstalled("Trello"))
  ) {
    await open(url.href.replace(/^https?:/, "trello:"));
    return;
  }
  if (
    service === "todoist" &&
    isOnSite(url, "todoist.com") &&
    (await isAppInstalled("Todoist"))
  ) {
    const id = todoistTaskId(url);
    if (id) {
      await open(`todoist://task?id=${id}`);
      return;
    }
  }
  await open(url.href);
}
