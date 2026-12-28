import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { APP_URL } from "./api";

const PAGES: [string, string, Icon][] = [
  ["Home", "/home", Icon.House],
  ["Create Post", "/create-post", Icon.Pencil],
  ["Calendar", "/calendar", Icon.Calendar],
  ["Posts", "/posts", Icon.List],
  ["Inbox", "/inbox", Icon.Message],
  ["Comments", "/comments", Icon.SpeechBubble],
  ["Analytics", "/analytics", Icon.BarChart],
  ["Media Library", "/media-library", Icon.Image],
  ["Accounts", "/accounts", Icon.Person],
  ["Team", "/team", Icon.TwoPeople],
  ["Billing", "/billing", Icon.CreditCard],
  ["Settings", "/settings", Icon.Gear],
];

export default function Command() {
  return (
    <List searchBarPlaceholder="Search pages">
      {PAGES.map(([title, path, icon]) => (
        <List.Item
          key={path}
          icon={icon}
          title={title}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={`${APP_URL}${path}`} />
              <Action.CopyToClipboard title="Copy Link" content={`${APP_URL}${path}`} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
