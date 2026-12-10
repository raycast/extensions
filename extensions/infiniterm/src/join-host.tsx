import { Action, ActionPanel, Form, Icon, Keyboard, List, openExtensionPreferences, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import { joinHost, supportsJoin } from "./lib/ift.ts";
import { colorProblem, hostLabel, hostProblem, listJoinedHosts, newJoinArgs, rejoinArgs } from "./lib/joins.ts";

type Values = { host: string; name: string; color: string };

// The app's palette only lists hosts joined before; a first join needs `ift join`, which this form runs.
function NewHostForm() {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    validation: {
      host: (v) => hostProblem(v?.trim() ?? ""),
      color: (v) => colorProblem(v?.trim() ?? ""),
    },
    onSubmit: async (values) => {
      const name = values.name.trim() || undefined;
      const color = values.color.trim() || undefined;
      // On failure the form stays open with the values, so the host can be corrected.
      if (await joinHost(newJoinArgs({ host: values.host.trim(), name, color }))) pop();
    },
  });

  return (
    <Form
      navigationTitle="Join New Host"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Join Host" icon={Icon.Network} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Host" placeholder="user@host or an ssh alias" {...itemProps.host} />
      <Form.TextField title="Name" placeholder="Optional, the window and Dock title" {...itemProps.name} />
      <Form.TextField title="Color" placeholder="Optional, six hex digits like 3b82f6" {...itemProps.color} />
      <Form.Description text="The host needs key or password ssh login, with ift and iftd installed there." />
    </Form>
  );
}

export default function Command() {
  const { data: supported, isLoading, error } = useCachedPromise(supportsJoin, [], { keepPreviousData: false });
  const [hosts] = useState(listJoinedHosts);

  // Both failures come down to the ift Path preference, so offer it right here.
  const fixPath = (
    <ActionPanel>
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Cannot run ift"
          description={error.message}
          actions={fixPath}
        />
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
          actions={fixPath}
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
