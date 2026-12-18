import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getRunning, stop } from "./games";
import { versionLabel } from "./instances";
import { OneClientError } from "./oneclient";

export default function StopInstance() {
  const { data, error, isLoading, revalidate } = usePromise(getRunning, [], { onError: () => {} });
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Which instance?">
      {error ? (
        <OneClientError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Moon} title="Nothing Is Running" actions={<ActionPanel>{refresh}</ActionPanel>} />
      )}
      {data?.map((game) => (
        <List.Item
          key={game.pid}
          icon="extension-icon.png"
          title={game.name}
          subtitle={versionLabel(game)}
          actions={
            <ActionPanel>
              <Action
                title="Stop Instance"
                icon={Icon.Stop}
                style={Action.Style.Destructive}
                onAction={async () => {
                  await stop(game);
                  revalidate();
                }}
              />
              {refresh}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
