import { Action, ActionPanel, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { act, call } from "./lib";

type Device = { id: string; name: string; kind: string };

function deviceIcon(kind: string): Icon {
  if (kind === "phone") return Icon.Mobile;
  return kind === "mac" ? Icon.Monitor : Icon.Devices;
}

/** Submenu with the synced devices a tab can be sent to; they are only looked up once it is opened. */
export function SendToDevice({ tab, profile }: { tab: string; profile: string }) {
  const [opened, setOpened] = useState(false);
  const { data, error, isLoading } = usePromise(
    (id: string) => call<Device[]>("sync.devices", { profile: id }),
    [profile],
    { execute: opened, failureToastOptions: { title: "Could not list devices" } },
  );
  return (
    <ActionPanel.Submenu
      title="Send to Device"
      icon={Icon.Airplane}
      isLoading={isLoading}
      onOpen={() => setOpened(true)}
    >
      {(data ?? []).map((d) => (
        <Action
          key={d.id}
          title={d.name}
          icon={deviceIcon(d.kind)}
          onAction={() => act(`Send to ${d.name}`, () => call("sync.sendTab", { tab, device: d.id }))}
        />
      ))}
      {!isLoading && !error && data?.length === 0 && <Action title="No Other Devices in Sync" icon={Icon.Info} />}
    </ActionPanel.Submenu>
  );
}
