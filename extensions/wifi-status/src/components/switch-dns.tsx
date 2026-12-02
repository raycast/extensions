import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { switchDns } from "./fix-actions";
import { getRoute } from "../lib/collect";
import { exec } from "../lib/exec";
import {
  currentDns,
  DNS_PRESETS,
  sameServers,
  serviceForInterface,
  trafficPort,
  wifiInterface,
  type DnsPreset,
} from "../lib/fixes";

async function load() {
  // The port that carries traffic (Ethernet, or the port beneath a VPN), not always Wi-Fi.
  const wifi = await wifiInterface();
  const iface = trafficPort(await getRoute(exec, wifi), wifi);
  const service = iface ? await serviceForInterface(iface) : null;
  const servers = service ? await currentDns(service) : [];
  return { iface, service, servers };
}

function matches(preset: DnsPreset, servers: string[]): boolean {
  return sameServers(servers, DNS_PRESETS[preset].servers);
}

export default function SwitchDns() {
  const { data, isLoading, revalidate } = useCachedPromise(load);
  const servers = data?.servers ?? [];
  const custom = data && servers.length > 0 && !(["cloudflare", "google"] as const).some((p) => matches(p, servers));
  return (
    <List isLoading={isLoading} navigationTitle="Switch DNS">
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
                    onAction={() => switchDns(preset, data?.iface ?? null, revalidate)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
