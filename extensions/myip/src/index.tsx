import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getLocalIPv4, getLocalIPv6 } from "./ip";
import { usePublicIps } from "./use-public-ips";
import LookUp from "./lookup";

export default function Command() {
  const {
    data: local = { ipv4: [], ipv6: [] },
    isLoading: isLocalLoading,
    revalidate: revalidateLocal,
  } = usePromise(async () => ({ ipv4: getLocalIPv4(), ipv6: getLocalIPv6() }), []);
  const publicIps = usePublicIps();
  const isLoading = isLocalLoading || publicIps.isLoading;

  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        void revalidateLocal();
        publicIps.refresh();
      }}
    />
  );
  const provider = publicIps.provider;
  const settingsActions = (
    <ActionPanel.Section title="IP Settings">
      <Action title={`Public IP Provider · ${provider}`} icon={Icon.Globe} onAction={openExtensionPreferences} />
      <Action title="Configure Custom Endpoint" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <ActionPanel.Submenu
        title={`Connection · ${publicIps.directConnection ? "Direct" : "Default"}`}
        icon={Icon.Network}
      >
        <Action
          title="Default (Respect Proxy)"
          icon={!publicIps.directConnection ? Icon.CheckCircle : Icon.Circle}
          onAction={() => publicIps.setDirect(false)}
        />
        <Action
          title="Direct (Bypass HTTP/SOCKS Proxy)"
          icon={publicIps.directConnection ? Icon.CheckCircle : Icon.Circle}
          onAction={() => publicIps.setDirect(true)}
        />
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );
  const rowActions = (title: string, address?: string, isPublic = false) => (
    <ActionPanel>
      {address ? (
        <ActionPanel.Section>
          <Action.CopyToClipboard title={`Copy ${title}`} content={address} />
          {isPublic ? <Action.Push title="IP Lookup" icon={Icon.Eye} target={<LookUp ip={address} />} /> : null}
        </ActionPanel.Section>
      ) : null}
      <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
      {settingsActions}
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter IP addresses">
      <List.Section title="Public IP Addresses">
        {publicIps.lookupFailed ? (
          <List.Item
            title="Couldn't Get Your Public IP"
            subtitle="Try another IP service in the extension settings"
            icon={Icon.Warning}
            actions={
              <ActionPanel>
                <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
                {refreshAction}
              </ActionPanel>
            }
          />
        ) : null}

        <List.Item
          title={publicIps.ipv4 ?? publicIps.ipv4Status}
          subtitle="Public IPv4"
          icon={Icon.Globe}
          actions={rowActions("Public IPv4", publicIps.ipv4, true)}
        />
        <List.Item
          title={publicIps.ipv6 ?? publicIps.ipv6Status}
          subtitle="Public IPv6"
          icon={Icon.Globe}
          actions={rowActions("Public IPv6", publicIps.ipv6, true)}
        />
      </List.Section>
      {publicIps.ipv4 || publicIps.ipv6 ? (
        <List.Section title="IP Details">
          {(
            [
              ["IPv4", publicIps.ipv4],
              ["IPv6", publicIps.ipv6],
            ] as const
          ).map(([family, ip]) =>
            ip ? (
              <List.Item
                key={family}
                title={`IP Lookup (${family})`}
                subtitle="Details via ipapi.co"
                icon={Icon.Eye}
                accessories={[{ text: ip }]}
                actions={
                  <ActionPanel>
                    <Action.Push title="IP Lookup" icon={Icon.Eye} target={<LookUp ip={ip} />} />
                  </ActionPanel>
                }
              />
            ) : null,
          )}
        </List.Section>
      ) : null}
      <List.Section title="Local Network Addresses">
        {local.ipv4.map((item) => (
          <List.Item
            key={`ipv4-${item.interfaceName}-${item.address}`}
            title={item.address}
            subtitle={`IPv4 · ${item.interfaceName}`}
            icon={Icon.Network}
            actions={rowActions("Local IPv4", item.address)}
          />
        ))}
        {local.ipv6.map((item) => (
          <List.Item
            key={`ipv6-${item.interfaceName}-${item.address}`}
            title={item.address}
            subtitle={`IPv6 · ${item.interfaceName}`}
            icon={Icon.Network}
            actions={rowActions("Local IPv6", item.address)}
          />
        ))}
        {!local.ipv4.length && !local.ipv6.length ? (
          <List.Item
            title={isLocalLoading ? "Fetching…" : "No local addresses found"}
            icon={Icon.Network}
            actions={rowActions("Local IP")}
          />
        ) : null}
      </List.Section>
    </List>
  );
}
