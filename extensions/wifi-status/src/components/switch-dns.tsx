import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { restoreDns, switchDns } from "./fix-actions";
import { getRoute } from "../lib/collect";
import { exec } from "../lib/exec";
import {
  currentDns,
  DNS_PRESETS,
  isCustomDns,
  sameServers,
  serviceForInterface,
  trafficPort,
  wifiInterface,
  type DnsPreset,
} from "../lib/fixes";
import { loadPreviousDns } from "../lib/raycast/storage";

async function load() {
  // The port that carries traffic (Ethernet, or the port beneath a VPN), not always Wi-Fi.
  const wifi = await wifiInterface();
  const iface = trafficPort(await getRoute(exec, wifi), wifi);
  const service = iface ? await serviceForInterface(iface) : null;
  const servers = service ? await currentDns(service) : [];
  // Servers a switch replaced, while they aren't the ones in use again.
  const saved = service ? await loadPreviousDns(service).catch(() => null) : null;
  const previous = saved && !sameServers(servers, saved.servers) ? saved : null;
  return { iface, service, servers, previous };
}

function matches(preset: DnsPreset, servers: string[]): boolean {
  return sameServers(servers, DNS_PRESETS[preset].servers);
}

export default function SwitchDns() {
  const { data, isLoading, revalidate } = useCachedPromise(load);
  const servers = data?.servers ?? [];
  // Servers set by hand: switching overwrites them (you are asked first, and they are kept for Restore).
  const custom = Boolean(data && isCustomDns(servers));
  return (
    <List isLoading={isLoading} navigationTitle="Switch DNS" searchBarPlaceholder="Filter DNS providers">
      <List.Section
        title={data?.service ? `DNS for ${data.service}` : "DNS"}
        subtitle={custom ? `Now: ${servers.join(", ")}` : undefined}
      >
        {(Object.keys(DNS_PRESETS) as DnsPreset[]).map((preset) => {
          const active = data ? matches(preset, servers) : false;
          return (
            <List.Item
              key={preset}
              title={DNS_PRESETS[preset].title}
              subtitle={DNS_PRESETS[preset].servers.join(", ") || "Whatever the router hands out"}
              icon={active ? Icon.CheckCircle : Icon.Circle}
              accessories={active ? [{ text: "Active" }] : []}
              actions={
                <ActionPanel>
                  <Action
                    title={`Use ${DNS_PRESETS[preset].title}`}
                    icon={Icon.Switch}
                    style={custom ? Action.Style.Destructive : Action.Style.Regular}
                    onAction={() => switchDns(preset, data?.iface ?? null, revalidate)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
        {data?.previous && (
          <List.Item
            key="previous"
            title="Previous DNS"
            subtitle={data.previous.servers.join(", ")}
            icon={Icon.ArrowCounterClockwise}
            accessories={[{ text: "Set by hand" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Restore Previous DNS"
                  icon={Icon.ArrowCounterClockwise}
                  onAction={() => restoreDns(data.previous!, revalidate)}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
