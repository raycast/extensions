import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { joinHost, supportsJoin } from "./lib/ift.ts";
import { colorProblem, hostLabel, hostProblem, listJoinedHosts, newJoinArgs, rejoinArgs } from "./lib/joins.ts";

type Values = { host: string; name: string; color: string };

// The app's palette only lists hosts joined before; a first join needs `ift join`, which this form runs.
function NewHostForm() {
  const { pop } = useNavigation();
  const [hostError, setHostError] = useState<string>();
  const [colorError, setColorError] = useState<string>();

  return (
    <Form
      navigationTitle="Join New Host"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Join Host"
            icon={Icon.Network}
            onSubmit={async (values: Values) => {
              const host = values.host.trim();
              const color = values.color.trim();
              const hostErr = hostProblem(host);
              const colorErr = colorProblem(color);
              setHostError(hostErr);
              setColorError(colorErr);
              if (hostErr || colorErr) return;
              const name = values.name.trim() || undefined;
              if (await joinHost(newJoinArgs({ host, name, color: color || undefined }))) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="host"
        title="Host"
        placeholder="user@host or an ssh alias"
        error={hostError}
        onChange={() => setHostError(undefined)}
      />
      <Form.TextField id="name" title="Name" placeholder="Optional, the window and Dock title" />
      <Form.TextField
        id="color"
        title="Color"
        placeholder="Optional, six hex digits like 3b82f6"
        error={colorError}
        onChange={() => setColorError(undefined)}
      />
      <Form.Description text="The host needs key or password ssh login, with ift and iftd installed there." />
    </Form>
  );
}

export default function Command() {
  const { data: supported, isLoading, error } = useCachedPromise(supportsJoin, [], { keepPreviousData: false });
  const [hosts] = useState(listJoinedHosts);

  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.ExclamationMark} title="Cannot run ift" description={error.message} />
      </List>
    );
  }

  // An ift without the verb would open an editor card for a file called "join".
  if (supported === false) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="This ift has no join verb yet"
          description="Needs infiniterm 0.6.0 or newer. Check the ift Path preference if you expected it."
        />
      </List>
    );
  }
  if (isLoading || supported === undefined) return <List isLoading />;

  const newHost = (
    <Action.Push
      title="Join New Host"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<NewHostForm />}
    />
  );

  return (
    <List searchBarPlaceholder="Search joined hosts">
      <List.EmptyView
        icon={Icon.Network}
        title="No joined hosts yet"
        description="Press Enter to join a host for the first time."
        actions={<ActionPanel>{newHost}</ActionPanel>}
      />
      {hosts.map((h) => (
        <List.Item
          key={h.folder}
          icon={Icon.Network}
          title={hostLabel(h)}
          subtitle={h.name ? h.host : undefined}
          keywords={[h.host]}
          accessories={h.joined ? [{ date: new Date(h.joined * 1000), tooltip: "Last joined" }] : []}
          actions={
            <ActionPanel>
              <Action title="Join Host" icon={Icon.Network} onAction={() => joinHost(rejoinArgs(h))} />
              {newHost}
              <Action.CopyToClipboard title="Copy Host" content={h.host} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
