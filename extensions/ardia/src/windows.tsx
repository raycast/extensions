import { Action, ActionPanel, Alert, Color, Icon, List, closeMainWindow, confirmAlert } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, call } from "./lib";

type Win = { id: string; kind?: string; focused?: boolean; profile?: string; profileName?: string; activeTab?: string };

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const w = await call<Win[] | { windows: Win[] }>("windows");
    return Array.isArray(w) ? w : w.windows;
  });
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Windows">
      {(data ?? []).map((w) => (
        <List.Item
          key={w.id}
          icon={Icon.Window}
          title={w.profileName ?? w.profile ?? w.id}
          subtitle={w.kind}
          accessories={w.focused ? [{ tag: { value: "focused", color: Color.Green } }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Focus"
                onAction={() =>
                  act(
                    "Focus window",
                    async () => {
                      await call("windows.focus", { window: w.id });
                      await closeMainWindow();
                    },
                    revalidate,
                  )
                }
              />
              <Action
                title="New Window"
                icon={Icon.Plus}
                onAction={() => act("New window", () => call("windows.create", {}), revalidate)}
              />
              <Action
                title="Close Window"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: "Close this window?",
                      message: `${w.profileName ?? w.id}`,
                      primaryAction: { title: "Close", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Close window", () => call("windows.close", { window: w.id }), revalidate);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
