import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Rows } from "./components/rows";
import { api } from "./lib/api";
import { links } from "./lib/links";
import { localRows, readLocalNetwork } from "./lib/local-network";
import { addressRows } from "./lib/rows";
import { FLAG } from "./lib/ui";

const quiet = { onError: () => {} };

/** Two halves that don't wait for each other: this Mac's own answers show even with no internet. */
export default function Command() {
  const me = usePromise(api.me, [], quiet);
  const local = usePromise(readLocalNetwork, [], quiet);
  const reload = () => {
    me.revalidate();
    local.revalidate();
  };
  return (
    <List isLoading={me.isLoading || local.isLoading} searchBarPlaceholder="Filter details">
      <List.Section title="Public">
        {me.data && !me.error ? (
          <Rows
            rows={addressRows(me.data)}
            url={links.ip(me.data.ip)}
            json={me.data}
            reload={reload}
          />
        ) : (
          me.error &&
          !me.isLoading && (
            <List.Item
              icon={{ source: Icon.ExclamationMark, tintColor: FLAG }}
              title="Couldn't check your public IP"
              subtitle={me.error.message}
              actions={
                <ActionPanel>
                  <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={reload} />
                </ActionPanel>
              }
            />
          )
        )}
      </List.Section>
      <List.Section title="This Mac" subtitle="Read from macOS, never sent">
        {local.data ? (
          <Rows rows={localRows(local.data)} url={links.vpn()} json={local.data} reload={reload} />
        ) : (
          !local.isLoading && <List.Item icon={Icon.WifiDisabled} title="Not on a network" />
        )}
      </List.Section>
    </List>
  );
}
