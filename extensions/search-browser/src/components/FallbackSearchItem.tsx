import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  closeMainWindow,
  getPreferenceValues,
  popToRoot,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openUrlInSearch } from "../lib/browser";
import { SearchEngineId } from "../lib/constants";
import { openUrlInPrivateTabWithFeedback, startNewPrivateTabWithFeedback } from "../lib/private-tab-action";
import { BrowserSettingsSnapshot } from "../lib/types";
import { buildNavigableUrl } from "../lib/utils";

interface FallbackSearchItemProps {
  query: string;
  browserSettings?: BrowserSettingsSnapshot | null;
}

export function FallbackSearchItem({ query, browserSettings }: FallbackSearchItemProps) {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const preferences = getPreferenceValues<Preferences>();
  const { url, isSearch, engineName } = buildNavigableUrl(
    trimmed,
    preferences.searchEngine as SearchEngineId | undefined,
    browserSettings
  );

  const handleOpen = async () => {
    try {
      await closeMainWindow();
      await openUrlInSearch(url);
      await popToRoot();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to open in Search Browser" });
    }
  };

  const handleOpenPrivate = async () => {
    await openUrlInPrivateTabWithFeedback(url, { isSearch, engineName });
  };

  return (
    <>
      <List.Item
        id={`fallback:${trimmed}`}
        icon={isSearch ? Icon.MagnifyingGlass : Icon.Globe}
        title={isSearch ? `Search ${engineName} for "${trimmed}"` : `Open "${trimmed}" in Search Browser`}
        subtitle={isSearch ? engineName : url}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title={isSearch ? `Search ${engineName} in Search Browser` : "Open URL in Search Browser"}
                icon={isSearch ? Icon.MagnifyingGlass : Icon.Globe}
                onAction={handleOpen}
              />
              <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
              <Action
                title={isSearch ? `Search ${engineName} in Private Tab` : "Open URL in Private Tab"}
                icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                onAction={handleOpenPrivate}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action
                title="New Private Tab"
                icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                onAction={startNewPrivateTabWithFeedback}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
      <List.Item
        id={`fallback-private:${trimmed}`}
        icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
        title={isSearch ? `Search ${engineName} for "${trimmed}" in Private Tab` : `Open "${trimmed}" in Private Tab`}
        subtitle={isSearch ? engineName : url}
        accessories={[{ tag: { value: "Private", color: Color.Purple } }]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title={isSearch ? `Search ${engineName} in Private Tab` : "Open URL in Private Tab"}
                icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                onAction={handleOpenPrivate}
              />
              <Action
                title={isSearch ? `Search ${engineName} in Search Browser` : "Open URL in Search Browser"}
                icon={isSearch ? Icon.MagnifyingGlass : Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={handleOpen}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action
                title="New Private Tab"
                icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                onAction={startNewPrivateTabWithFeedback}
              />
              <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    </>
  );
}
