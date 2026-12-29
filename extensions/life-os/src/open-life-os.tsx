import { Action, ActionPanel, List } from "@raycast/api";
import { PAGES, SITE } from "./places";

export default function OpenLifeOs() {
  return (
    <List searchBarPlaceholder="Which page?">
      {PAGES.map((page) => (
        <List.Item
          key={page.path}
          title={page.title}
          subtitle={page.about}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title={`Open ${page.title}`} url={`${SITE}${page.path}`} />
              <Action.CopyToClipboard title="Copy Link" content={`${SITE}${page.path}`} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
