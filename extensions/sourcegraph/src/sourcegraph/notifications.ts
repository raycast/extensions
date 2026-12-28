import { getPreferenceValues, launchCommand, LaunchType, showHUD } from "@raycast/api";

import { instanceName, newOAuthClient, Sourcegraph, sourcegraphInstance, usesOAuth } from ".";
import {
  DismissNotificationDocument,
  DismissNotificationMutation,
  DismissNotificationMutationVariables,
  GetNotificationsDocument,
  GetNotificationsQuery,
  GetNotificationsQueryVariables,
  GetSiteNotificationsDocument,
  GetSiteNotificationsQuery,
  GetSiteNotificationsQueryVariables,
  NotificationFragment,
} from "./gql/operations";
import { checkHasNotifications } from "./version";

export type Notification = NotificationFragment;

/**
 * Which notifications to show: the viewer's own, the site's (for administrators), or both.
 */
export type NotificationSource = "all" | "personal" | "site";

/**
 * fetchNotifications returns up to `first` undismissed notifications from the given source,
 * most recent first, with the total number of undismissed notifications, or null if the viewer
 * isn't signed in. Only viewers with the NOTIFICATIONS#READ permission get site notifications.
 */
export async function fetchNotifications(
  src: Sourcegraph,
  source: NotificationSource,
  first: number,
): Promise<{ canSeeSiteNotifications: boolean; notifications: Notification[]; totalCount: number } | null> {
  const { data } = await src.client.query<GetNotificationsQuery, GetNotificationsQueryVariables>({
    query: GetNotificationsDocument,
    variables: { first, includePersonal: source !== "site" },
    fetchPolicy: "no-cache",
  });
  const user = data.currentUser;
  if (!user) {
    return null;
  }
  // Administrators can also get this permission from an RBAC role without being site admins.
  const canSeeSiteNotifications = user.permissions.nodes.some((p) => p.displayName === "NOTIFICATIONS#READ");
  let notifications = user.notifications?.nodes ?? [];
  let totalCount = user.notifications?.totalCount ?? 0;
  if (source !== "personal" && canSeeSiteNotifications) {
    const site = await src.client.query<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>({
      query: GetSiteNotificationsDocument,
      variables: { first },
      fetchPolicy: "no-cache",
    });
    notifications = [...notifications, ...site.data.site.notifications.nodes]
      .sort((a, b) => Date.parse(b.lastOccurredAt) - Date.parse(a.lastOccurredAt))
      .slice(0, first);
    totalCount += site.data.site.notifications.totalCount;
  }
  return { canSeeSiteNotifications, notifications, totalCount };
}

export async function dismissNotification(src: Sourcegraph, id: string) {
  await src.client.mutate<DismissNotificationMutation, DismissNotificationMutationVariables>({
    mutation: DismissNotificationDocument,
    variables: { id },
  });
}

/**
 * Inbox is what the widget and menu bar show. They often run in the background, where they
 * can't start an OAuth sign-in, so they show a signed-out state instead.
 */
export type Inbox =
  | { status: "error"; instance: string; message: string }
  | { status: "unsupported"; instance: string; name: string; version: string }
  | { status: "signed-out"; instance: string; name: string; canSignIn: boolean }
  | {
      status: "ok";
      instance: string;
      name: string;
      canSeeSiteNotifications: boolean;
      notifications: Notification[];
      totalCount: number;
    };

/**
 * loadInbox loads up to 12 notifications from the configured instance. It returns errors as a
 * state, so they replace cached notifications: opening the widget or menu first renders the
 * cached state, and Raycast garbles items added to a menu that is already open.
 */
export async function loadInbox(source: NotificationSource): Promise<Inbox> {
  const prefs = getPreferenceValues<Preferences>();
  const instance = prefs.customInstance.replace(/\/$/, "");
  const failed = (err: unknown): Inbox => ({
    status: "error",
    instance,
    message: err instanceof Error ? err.message : String(err),
  });
  let support: { supported: boolean; version: string };
  try {
    support = await checkHasNotifications(instance, prefs);
  } catch (err) {
    return failed(err);
  }
  if (!support.supported) {
    return { status: "unsupported", instance, name: new URL(instance).host, version: support.version };
  }
  let src: Sourcegraph | null;
  try {
    src = await sourcegraphInstance();
  } catch (err) {
    // When refreshing an OAuth session fails, its tokens are removed and sourcegraphInstance
    // falls back to an interactive sign-in, which Raycast refuses in the background.
    if (prefs.customInstanceToken || (await newOAuthClient(instance).getTokens())) {
      return failed(err);
    }
    return { status: "signed-out", instance, name: new URL(instance).host, canSignIn: true };
  }
  if (!src) {
    return failed("No Sourcegraph connection configured");
  }
  const name = instanceName(src) || src.instance;
  try {
    const result = src.token ? await fetchNotifications(src, source, 12) : null;
    if (!result) {
      return { status: "signed-out", instance: src.instance, name, canSignIn: usesOAuth(src) };
    }
    return { status: "ok", instance: src.instance, name, ...result };
  } catch (err) {
    return failed(err);
  }
}

/**
 * signIn starts the OAuth sign-in. Only call it from a user action.
 */
export async function signIn() {
  // An expired OAuth session is also authorized again interactively by sourcegraphInstance.
  const src = await sourcegraphInstance();
  if (src && usesOAuth(src)) {
    // A stored token the instance rejects, such as a revoked one, would be reused by authorize.
    if (src.token) {
      await src.oauth.client.removeTokens();
    }
    await src.oauth.authorize();
  }
}

/**
 * dismissFromInbox dismisses a notification, for use with useCachedPromise's mutate.
 */
export async function dismissFromInbox(id: string) {
  const src = await sourcegraphInstance();
  if (!src) {
    throw new Error("No Sourcegraph connection configured");
  }
  await dismissNotification(src, id);
}

/**
 * withoutNotification returns the inbox without the given notification, as an optimistic update.
 */
export function withoutNotification(inbox: Inbox | undefined, id: string) {
  return inbox?.status === "ok"
    ? {
        ...inbox,
        notifications: inbox.notifications.filter((n) => n.id !== id),
        totalCount: Math.max(0, inbox.totalCount - 1),
      }
    : inbox;
}

/**
 * openNotificationsCommand opens the Notifications command, which fails when it is disabled.
 */
export async function openNotificationsCommand() {
  try {
    await launchCommand({ name: "notificationsInstance", type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Could Not Open Notifications");
  }
}

/**
 * refreshMenuBar reloads the notifications menu bar after a change elsewhere, such as a dismissal.
 */
export async function refreshMenuBar() {
  // Fails when the menu bar command is disabled, which needs no refresh.
  await launchCommand({ name: "notificationsMenuBarInstance", type: LaunchType.Background }).catch(() => {});
}
