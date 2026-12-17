import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { listDevices, listRoutesForDevice } from "./api/tscli";
import { ErrorList } from "./components/ErrorList";
import { deviceLabel } from "./lib/format";
import { Device, DeviceRoute } from "./types";

/**
 * N4 — Subnet routes. `list routes` requires --device (verified), so this fans
 * out one cached call per device and groups the advertised/enabled prefixes.
 * Route approval (`set device routes`, devices:routes write) is deferred to M3.
 */
export default function SubnetRoutes() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const devices = await listDevices();
    const rows = await Promise.all(
      devices.map(async (d) => ({ d, routes: await listRoutesForDevice(d.id).catch(() => [] as DeviceRoute[]) })),
    );
    return rows.filter((r) => r.routes.length > 0);
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Subnet Routes" />;

  const withRoutes = data ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter routes…">
      {withRoutes.map(({ d, routes }) => (
        <List.Section key={d.id} title={`${deviceLabel(d)} · ${routes.length}`}>
          {routes.map((r) => (
            <RouteRow key={`${d.id}:${r.prefix}`} d={d} r={r} />
          ))}
        </List.Section>
      ))}
      {!isLoading && withRoutes.length === 0 && (
        <List.Section title="Subnet Routes">
          <List.Item
            title="No advertised subnet routes"
            subtitle="Enable 'Use as subnet router' on a device, then approve the route here in M3."
            icon={Icon.Info}
          />
        </List.Section>
      )}
    </List>
  );
}

function RouteRow({ d, r }: { d: Device; r: DeviceRoute }) {
  return (
    <List.Item
      title={r.prefix}
      subtitle={r.enabled ? "Enabled" : "Advertised · not enabled"}
      icon={r.enabled ? Icon.Checkmark : Icon.Clock}
      accessories={[{ text: deviceLabel(d) }]}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Prefix" content={r.prefix} icon={Icon.Clipboard} />
          <Action.OpenInBrowser
            title="Open Device in Admin Console"
            url={`https://login.tailscale.com/admin/machines/${d.id}`}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}
