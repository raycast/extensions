import { Color, Icon, Image } from "@raycast/api";

import { LinkBuilder } from "../../sourcegraph";
import { Notification } from "../../sourcegraph/notifications";
import { NotificationSeverity } from "../../sourcegraph/gql/operations";

const link = new LinkBuilder("notifications");

export const severityIcons: Record<NotificationSeverity, Image.ImageLike> = {
  [NotificationSeverity.Danger]: { source: Icon.XMarkCircle, tintColor: Color.Red },
  [NotificationSeverity.Warning]: { source: Icon.Warning, tintColor: Color.Orange },
  [NotificationSeverity.Success]: { source: Icon.CheckCircle, tintColor: Color.Green },
  [NotificationSeverity.Info]: { source: Icon.Info, tintColor: Color.Blue },
};

/**
 * instanceURL links to the home page of the instance.
 */
export function instanceURL(instance: string) {
  return link.new({ instance }, "/");
}

/**
 * notificationURL resolves the notification's link, which is usually a path on the instance.
 */
export function notificationURL(instance: string, n: Notification) {
  return n.href && URL.canParse(n.href) ? n.href : link.new({ instance }, n.href ?? "/");
}

/**
 * notificationLinkLabel describes what opening the notification's link does.
 */
export function notificationLinkLabel(instance: string, n: Notification) {
  const host = new URL(notificationURL(instance, n)).host;
  return host === new URL(instance).host ? "Open in Sourcegraph" : `Open on ${host}`;
}

/**
 * plainText turns the first line of a Markdown notification message into plain text.
 */
export function plainText(markdown: string) {
  return markdown
    .split("\n")[0]
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

/**
 * unsupportedMessage explains that the instance is older than the notifications API.
 */
export function unsupportedMessage(name: string, version: string) {
  return { title: "Requires Sourcegraph 8.3 or later", description: `${name} runs Sourcegraph ${version}` };
}
