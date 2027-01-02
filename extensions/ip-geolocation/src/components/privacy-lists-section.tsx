import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { showPrivacyLists } from "../types/preferences";
import { PrivacyList } from "../types/whatismyiper";
import { whatIsMyIPerPage } from "../utils/whatismyiper";
import { ActionOpenExtensionPreferences } from "./action-open-extension-preferences";

const icons: Record<string, Icon> = {
  "Tor Exit": Icon.EyeDisabled,
  "iCloud Private Relay": Icon.Lock,
  "VPN or Datacenter": Icon.HardDrive,
};

export function PrivacyListsSection(props: { ip: string | undefined; lists: PrivacyList[] | undefined }) {
  const { ip, lists } = props;

  // The preference is checked here too, so a cached result is not shown after it is turned off.
  if (!showPrivacyLists || !ip || !lists || lists.length === 0) {
    return null;
  }

  const copyAll = lists.map((item) => `${item.title}: ${item.value}`).join("\n");

  return (
    <List.Section title="Privacy Lists" subtitle={`${ip} · whatismyiper.com`}>
      {lists.map((item) => (
        <List.Item
          key={item.title}
          icon={{
            source: icons[item.title] ?? Icon.Shield,
            tintColor: item.value === "Listed" ? Color.Orange : undefined,
          }}
          title={item.title}
          subtitle={item.value}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title={`Copy ${item.title}`} content={`${item.title}: ${item.value}`} />
              <Action.CopyToClipboard title="Copy All Privacy Lists" content={copyAll} />
              <Action.OpenInBrowser title="Open Full Report" url={whatIsMyIPerPage(ip)} />
              <ActionPanel.Section>
                <ActionOpenExtensionPreferences />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}
