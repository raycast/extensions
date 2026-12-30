import { launchCommand, LaunchType, LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { escapeSoqlString, getAllOrgMetadata, getConnection, isSalesforceId, listOrgs, SalesforceOrg } from "./sfdx";
import { withTimeout } from "./utils";

// Connecting and the one-row User query, the first time only (then it's cached). Leaves a widget time to show
// an error card inside Raycast's 30 seconds.
const CURRENT_USER_TIMEOUT_MS = 8000;

/**
 * Shared helpers for widgets: pick which org a widget reads from, and turn
 * failures into the short title/subtitle pair a Widget.EmptyState shows.
 */

export interface WidgetOrg {
  org: SalesforceOrg;
  /** Alias or username, ready to pass to sfdx.ts helpers such as getConnection. */
  target: string;
  /** Display name: the user's custom label, else the alias, else the username. */
  label: string;
}

export type WidgetErrorKind = "no-org" | "org-not-found" | "auth-expired" | "offline" | "other";

export class WidgetOrgError extends Error {
  constructor(
    public kind: WidgetErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "WidgetOrgError";
  }
}

/**
 * Resolve the org a widget should read from.
 * @param preferredOrg an alias (any of the org's aliases), username or QuickForce label, matched in that order and
 * ignoring case. Blank means the sf CLI default org. A label shared by several orgs is refused as unclear.
 */
export async function resolveWidgetOrg(preferredOrg?: string): Promise<WidgetOrg> {
  const wanted = preferredOrg?.trim();
  const orgs = await listOrgs();

  const metadata = await getAllOrgMetadata();
  let org: SalesforceOrg | undefined;
  if (wanted) {
    const lower = wanted.toLowerCase();
    org =
      orgs.find((o) => o.alias.toLowerCase() === lower || o.username.toLowerCase() === lower) ??
      orgs.find((o) => o.aliases?.some((a) => a.toLowerCase() === lower));
    if (!org) {
      const labelled = orgs.filter((o) => metadata[o.username]?.label?.trim().toLowerCase() === lower);
      if (labelled.length > 1) {
        throw new WidgetOrgError(
          "org-not-found",
          `Several orgs are labelled "${wanted}": use an alias instead (${labelled.map((o) => o.alias).join(", ")})`,
        );
      }
      org = labelled[0];
    }
    if (!org) throw new WidgetOrgError("org-not-found", `No authenticated org named "${wanted}"`);
  } else {
    org = orgs.find((o) => o.isDefaultUsername);
    if (!org) throw new WidgetOrgError("no-org", "No default org is set");
  }

  const target = org.alias || org.username;
  return { org, target, label: metadata[org.username]?.label || target };
}

const CURRENT_USER_ID_KEY_PREFIX = "current-user-id:";

/**
 * The signed-in Salesforce user's ID for an org, for queries such as "my tasks".
 * Cached in LocalStorage per username (`current-user-id:<username>`), since it never changes for a login.
 * @param target alias or username to connect with (WidgetOrg.target)
 * @param username the org's login username (WidgetOrg.org.username)
 */
export async function getCurrentUserId(target: string, username: string): Promise<string> {
  const key = `${CURRENT_USER_ID_KEY_PREFIX}${username}`;
  const cached = await LocalStorage.getItem<string>(key);
  if (cached && isSalesforceId(cached)) return cached;

  const result = await withTimeout(
    (async () => {
      const conn = await getConnection(target);
      return conn.query<{ Id: string }>(`SELECT Id FROM User WHERE Username = '${escapeSoqlString(username)}' LIMIT 1`);
    })(),
    CURRENT_USER_TIMEOUT_MS,
    "Finding your Salesforce user",
  );
  const id = result.records[0]?.Id;
  if (!id) throw new Error(`Couldn't find the Salesforce user ${username}`);
  await LocalStorage.setItem(key, id);
  return id;
}

/** Classify any thrown value so a widget can show the right empty state. */
export function classifyWidgetError(error: unknown): WidgetErrorKind {
  if (error instanceof WidgetOrgError) return error.kind;
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (
    /expired access\/refresh token|invalid_grant|INVALID_SESSION_ID|RefreshTokenAuthError|refresh token/i.test(text)
  ) {
    return "auth-expired";
  }
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|network|socket hang up|timed out/i.test(text)) {
    return "offline";
  }
  return "other";
}

/** Title and subtitle for a Widget.EmptyState describing a failure. */
export function describeWidgetError(error: unknown, preferredOrg?: string): { title: string; subtitle: string } {
  switch (classifyWidgetError(error)) {
    case "no-org":
      return {
        title: "No default org",
        subtitle: "Set one in Manage Orgs",
      };
    case "org-not-found":
      return {
        title: `Org "${preferredOrg?.trim() ?? ""}" not found`,
        subtitle: "Check widget settings",
      };
    case "auth-expired":
      return { title: "Org login expired", subtitle: "Log in again in Manage Orgs" };
    case "offline":
      return { title: "Can't reach Salesforce", subtitle: "Check your connection" };
    default:
      return { title: "Couldn't load", subtitle: error instanceof Error ? error.message : String(error) };
  }
}

/** Run a widget action, showing a failure toast instead of an error card if it throws. */
export async function runWidgetAction(failureTitle: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    await showFailureToast(error, { title: failureTitle });
  }
}

/** Open the Manage Salesforce Orgs command, the fix for most widget error states. */
export function openManageOrgs(): Promise<void> {
  return runWidgetAction("Couldn't open Manage Salesforce Orgs", () =>
    launchCommand({ name: "list-orgs", type: LaunchType.UserInitiated }),
  );
}
