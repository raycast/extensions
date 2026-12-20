import { openExtensionPreferences, Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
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
        title="Actualiser"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      {error && <Action title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
      <Action title="Associer la Freebox" icon={Icon.Key} onAction={() => launch("authorize-freebox")} />
    </>
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Rechercher par nom ou adresse IP">
      <List.EmptyView
        title={error ? "Réseau indisponible" : "Aucun appareil connecté"}
        description={error?.message}
        actions={<ActionPanel>{actions}</ActionPanel>}
      />
      {!error &&
        data?.map(({ id, name, ips }) => (
          <List.Item
            key={id}
            title={name}
            subtitle={ips.join(" · ") || "Aucune adresse IP"}
            keywords={ips}
            icon={Icon.Network}
            actions={
              <ActionPanel>
                {ips.map((ip) => (
                  <Action.CopyToClipboard key={ip} title={"Copier " + ip} content={ip} />
                ))}
                {actions}
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
