import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { request } from "./client";
import { devices, Host } from "./network";
import { launch } from "./status";

async function loadDevices() {
  return devices(await request<Host[]>("/lan/browser/pub/"));
}

export default function Devices() {
  const { data, error, isLoading, revalidate } = usePromise(loadDevices, [], { onError: () => undefined });
  const actions = (
    <>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <Action title="Authorize Freebox" icon={Icon.Key} onAction={() => launch("authorize-freebox")} />
    </>
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by name or IP address">
      <List.EmptyView
        title={error ? "Network Unavailable" : "No Connected Devices Found"}
        description={error?.message}
        actions={<ActionPanel>{actions}</ActionPanel>}
      />
      {!error &&
        data?.map(({ id, name, ips }) => (
          <List.Item
            key={id}
            title={name}
            subtitle={ips.join(" · ") || "No IP address"}
            keywords={ips}
            icon={Icon.Network}
            actions={
              <ActionPanel>
                {ips.map((ip) => (
                  <Action.CopyToClipboard key={ip} title={"Copy " + ip} content={ip} />
                ))}
                {actions}
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
