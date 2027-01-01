import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Recent, callTool } from "./lib";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() =>
    callTool<Recent>("get_my_recent_research", { limit: 20 }),
  );
  const rows = data?.recent_profiles ?? [];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter what you already looked up">
      <List.EmptyView
        title={error ? "Could not load" : "Nothing yet"}
        description={error ? error.message : "Nothing has been looked up on this account yet."}
        icon={Icon.MagnifyingGlass}
        actions={
          error ? (
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          ) : undefined
        }
      />
      {rows.map((r) => (
        <List.Item
          key={r.id}
          title={r.person_name ?? "Unnamed"}
          subtitle={[r.title, r.company].filter(Boolean).join(" at ")}
          accessories={[{ text: r.enriched_at ? r.enriched_at.slice(0, 10) : "" }]}
          actions={
            <ActionPanel>
              {r.mentionfox_url && <Action.OpenInBrowser title="Open in MentionFox" url={r.mentionfox_url} />}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
