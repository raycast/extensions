import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePrivacyLists } from "../hooks/usePrivacyLists";
import { whatIsMyIPerPage } from "../utils/whatismyiper";
import { ActionOpenExtensionPreferences } from "./action-open-extension-preferences";

const icons: Record<string, Icon> = {
  "Tor Exit": Icon.EyeDisabled,
  "iCloud Private Relay": Icon.Lock,
  "VPN or Datacenter": Icon.HardDrive,
};

export function PrivacyListsSection(props: { ip: string | undefined }) {
  const { ip } = props;
  const { data } = usePrivacyLists(ip);

  if (!ip || !data || data.length === 0) {
    return null;
  }

  const copyAll = data.map((item) => `${item.title}: ${item.value}`).join("\n");

  return (
    <List.Section title="Privacy Lists" subtitle="whatismyiper.com">
      {data.map((item) => (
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
