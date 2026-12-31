import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { listDevices, listRoutesForDevice, TscliError } from "./api/tscli";
import { ErrorList } from "./components/ErrorList";
import { deviceLabel } from "./lib/format";
import { Device, DeviceRoute } from "./types";

interface RouteFailure {
  d: Device;
  kind: string;
  hint: string;
  diagnostic: string;
}

function describeRouteFailure(d: Device, e: unknown): RouteFailure {
  if (e instanceof TscliError) {
    return {
      d,
      kind: e.kind,
      hint: (e.hint ?? e.message.split("\n")[0]).slice(0, 160),
      diagnostic: e.toDiagnostic(),
    };
  }
  const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
  return { d, kind: "unknown", hint: msg.slice(0, 160), diagnostic: msg };
}

/**
 * N4 — Subnet routes. `list routes` requires --device (verified), so this fans
 * out one cached call per device and groups the advertised/enabled prefixes.
 * A per-device read failure (missing routes scope, request error) is NOT folded
 * into an empty list (NFR-3): failures are collected and rendered as their own
 * section, distinct from genuine "no routes" results. Total failure (e.g. the
 * device list itself) still routes through ErrorList.
 * This view is read-only; route approval (`set device routes`) lives in the
 * device row's Manage actions (DeviceListView), not here.
 */
export default function SubnetRoutes() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const devices = await listDevices();
    const settled = await Promise.all(
      devices.map(async (d): Promise<{ d: Device; routes?: DeviceRoute[]; failure?: RouteFailure }> => {
        try {
          return { d, routes: await listRoutesForDevice(d.id) };
        } catch (e) {
          return { d, failure: describeRouteFailure(d, e) };
        }
      }),
    );
    return {
      withRoutes: settled.filter((r) => (r.routes?.length ?? 0) > 0).map((r) => ({ d: r.d, routes: r.routes ?? [] })),
      failures: settled.flatMap((r) => (r.failure ? [r.failure] : [])),
    };
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Subnet Routes" />;

  const { withRoutes, failures } = data ?? { withRoutes: [], failures: [] as RouteFailure[] };
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter routes…">
      {withRoutes.map(({ d, routes }) => (
        <List.Section key={d.id} title={`${deviceLabel(d)} · ${routes.length}`}>
          {routes.map((r) => (
            <RouteRow key={`${d.id}:${r.prefix}`} d={d} r={r} />
          ))}
        </List.Section>
      ))}
      {failures.length > 0 && (
        <List.Section title={`Could not check ${failures.length} device${failures.length === 1 ? "" : "s"}`}>
          {failures.map((f) => (
            <List.Item
              key={f.d.id}
              title={deviceLabel(f.d)}
              subtitle={f.hint}
              icon={Icon.ExclamationMark}
              accessories={[{ text: `routes unknown · ${f.kind}` }]}
              actions={
                <ActionPanel>
                  <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
                  <Action.CopyToClipboard title="Copy Error Diagnostic" content={f.diagnostic} icon={Icon.Clipboard} />
                  <Action.OpenInBrowser
                    title="Open Device in Admin Console"
                    url={`https://login.tailscale.com/admin/machines/${f.d.id}`}
                    icon={Icon.Globe}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {!isLoading && withRoutes.length === 0 && failures.length === 0 && (
        <List.Section title="Subnet Routes">
          <List.Item
            title="No advertised subnet routes"
            subtitle="Enable 'Use as subnet router' on a device; approve advertised routes from its Manage actions."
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
