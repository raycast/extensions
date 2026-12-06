import { List, ActionPanel, Action, Icon, popToRoot } from "@raycast/api";
import { useEffect } from "react";
import { useCapacitiesStore } from "./helpers/storage";
import { switchToSpace } from "./helpers/switchSpace";

export default function Command() {
  const { isLoading, store, triggerLoading } = useCapacitiesStore();

  useEffect(() => {
    triggerLoading();
  }, []);

  return (
    <List isLoading={isLoading}>
      {store?.spaces.map((space) => (
        <List.Item
          key={space.id}
          title={space.title}
          icon={Icon.Desktop}
          actions={
            <ActionPanel>
              <Action
                title="Open in Capacities"
                icon="capacities.png"
                onAction={async () => {
                  await switchToSpace(space, store.spaces);
                  await popToRoot();
                }}
              />
              <Action.OpenInBrowser
                url={`https://app.capacities.io/${space.id}`}
                title="Open in Browser"
                onOpen={() => {
                  popToRoot();
                }}
              />
              <Action.CopyToClipboard content={space.id} title="Copy Space ID" />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
