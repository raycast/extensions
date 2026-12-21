import { Action, ActionPanel, Icon, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { listDevices, resolveSelfDevice, setStoredSelfDevice } from "./api/tscli";
import { DeviceListView } from "./components/DeviceListView";
import { ErrorList } from "./components/ErrorList";
import { deviceLabel, sortDevices } from "./lib/format";
import { syncDevicesWidgetSnapshot } from "./lib/widgetSync";
import { Device } from "./types";

/**
 * COMPARISON #2 — My Devices (🟡 ownership = same tailnet user as this machine).
 * Self-device resolution priority: binding > preference > CGNAT IP > exact name > unique fuzzy.
 * Verified reality: admin-console renames + uniform hostnames break name matching, so the
 * unresolved state offers a first-class "choose this machine" picker (stores selfDeviceId).
 */
export default function MyDevices() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [self, devices] = await Promise.all([resolveSelfDevice(), listDevices()]);
    void syncDevicesWidgetSnapshot(); // foreground fetch = widget freshness signal (see lib/widgetSync)
    return { self, devices };
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="My Devices" />;

  const self = data?.self;
  if (!self?.device) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Filter my devices…">
        <List.Section title="My Devices">
          <List.Item
            title="This machine is not bound yet"
            subtitle={
              self?.source === "none"
                ? `Name/IP heuristics were inconclusive (candidates: ${self.candidates.join(", ")}). Pick your device below — the choice is stored for all commands.`
                : "Stored binding no longer matches a device; re-pick below."
            }
            icon={Icon.PersonCircle}
            actions={
              <ActionPanel>
                <Action title="Try Heuristics Again" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
                <Action
                  title="Clear Stale Binding"
                  icon={Icon.Trash}
                  onAction={async () => {
                    await setStoredSelfDevice(null);
                    await showHUD("Binding cleared");
                    void revalidate();
                  }}
                />
              </ActionPanel>
            }
          />
        </List.Section>
        <List.Section title={`Choose this machine · ${(data?.devices ?? []).length}`}>
          {sortDevices(data?.devices ?? []).map((d) => (
            <PickRow key={d.id} d={d} onBound={() => void revalidate()} />
          ))}
        </List.Section>
      </List>
    );
  }

  const mine = sortDevices(
    (data?.devices ?? []).filter((d) => (self.device?.user ? d.user === self.device.user : d.id === self.device?.id)),
  );
  return (
    <DeviceListView
      title={`My Devices (${deviceLabel(self.device)}${self.source === "fuzzy" ? ", auto-matched" : ""})`}
      devices={mine}
      loading={isLoading}
      reload={() => void revalidate()}
    />
  );
}

function PickRow({ d, onBound }: { d: Device; onBound: () => void }) {
  return (
    <List.Item
      title={deviceLabel(d)}
      subtitle={`${d.os ?? "?"} · ${d.ips.join(", ")} · ${d.user ?? ""}`}
      icon={Icon.Network}
      keywords={[d.name, ...d.ips]}
      actions={
        <ActionPanel>
          <Action
            title="Set as This Machine"
            icon={Icon.Person}
            onAction={async () => {
              await setStoredSelfDevice(d.id);
              await showHUD(`${deviceLabel(d)} bound as this machine`);
              onBound();
            }}
          />
        </ActionPanel>
      }
    />
  );
}
