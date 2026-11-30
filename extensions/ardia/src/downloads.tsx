import { Action, ActionPanel, Alert, Icon, List, confirmAlert } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, call } from "./lib";

type D = { id: string; filename: string; path?: string; state: string; paused: boolean; url: string };

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => (await call<{ items: D[] }>("downloads.list")).items,
  );
  const m = (title: string, method: string, d: D) => (
    <Action title={title} onAction={() => act(title, () => call(method, { id: d.id }), revalidate)} />
  );
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search downloads">
      {(data ?? []).map((d) => (
        <List.Item
          key={d.id}
          icon={Icon.Download}
          title={d.filename}
          subtitle={d.path}
          accessories={[{ text: d.paused ? "paused" : d.state }]}
          actions={
            <ActionPanel>
              {m("Open", "downloads.open", d)}
              {m("Reveal in Finder", "downloads.reveal", d)}
              {m("Pause", "downloads.pause", d)}
              {m("Resume", "downloads.resume", d)}
              {m("Cancel", "downloads.cancel", d)}
              {m("Remove from List", "downloads.remove", d)}
              <Action
                title="Clear All"
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: "Clear all downloads from the list?",
                      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Clear downloads", () => call("downloads.clear"), revalidate);
                }}
              />
              <Action.CopyToClipboard title="Copy Source URL" content={d.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
