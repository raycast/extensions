import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { errorMessage } from "../lib/feedback";

type Props = { error?: Error; isLoading: boolean; title: string; description?: string; icon?: Icon };

export function ListEmpty({ error, isLoading, title, description, icon = Icon.MagnifyingGlass }: Props) {
  if (isLoading) return <List.EmptyView icon={Icon.Cloud} title="Loading…" />;
  if (!error) return <List.EmptyView icon={icon} title={title} description={description} />;
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Could Not Load from xCloud"
      description={errorMessage(error)}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
