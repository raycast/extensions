import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { ErrorView, rebootRouter, ReservationForm, runChange, useSectionOrder } from "./components";
import {
  deleteReservation,
  getDhcpLeases,
  getDhcpSettings,
  getReservations,
  setDhcpServer,
  soft,
  updateReservation,
  type DhcpSettings,
} from "./lib/api";
import { formatDuration, onOff } from "./lib/format";
import { displayMac, sameMac, toNumber } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";

async function loadDhcp() {
  return withRouter(async (client) => {
    const [settings, reservations, leases] = await Promise.all([
      getDhcpSettings(client),
      getReservations(client),
      soft(getDhcpLeases(client)).then((list) => list ?? []),
    ]);
    // `raw` is only needed for writes, which reload it; keep the cache small.
    const { raw: _raw, ...settingsWithoutRaw } = settings;
    void _raw;
    return { settings: settingsWithoutRaw as Omit<DhcpSettings, "raw">, reservations, leases };
  });
}

function leaseText(value: string): string {
  if (/^permanent$/i.test(value)) return "Permanent";
  const seconds = toNumber(value);
  return seconds === undefined ? value : (formatDuration(seconds) ?? value);
}

const SECTIONS = ["server", "reservations", "clients"] as const;
type SectionId = (typeof SECTIONS)[number];

export const dhcpPage: Page<Awaited<ReturnType<typeof loadDhcp>>> = { key: "dhcp-server", load: loadDhcp };

export default function DhcpServer() {
  const { data, isLoading, error, revalidate } = useRouterData(dhcpPage);
  const sections = useSectionOrder("dhcp-server", SECTIONS);
  const visible = SECTIONS.filter((id) => id !== "server" || Boolean(data?.settings));

  const commonActions = (section: SectionId) => (
    <>
      <ActionPanel.Section>
        <Action.Push
          title="New Reservation"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<ReservationForm onSaved={revalidate} />}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action
          title="Reboot Router"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={rebootRouter}
        />
      </ActionPanel.Section>
      {sections.actions(section, visible)}
    </>
  );

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const settings = data?.settings;
  const reservations = data?.reservations.list ?? [];

  return (
    <List isLoading={isLoading || sections.isLoading} searchBarPlaceholder="Search by name, IP or MAC address">
      {sections.render({
        server: settings && (
          <List.Section key="server" title="DHCP Server">
            <List.Item
              title="DHCP Server"
              subtitle={settings.startIp && settings.endIp ? `${settings.startIp} – ${settings.endIp}` : undefined}
              icon={{ source: Icon.Switch, tintColor: settings.enabled ? Color.Green : Color.SecondaryText }}
              accessories={[
                ...(settings.leaseTime
                  ? [{ text: `Lease ${settings.leaseTime} min`, tooltip: "Address lease time" }]
                  : []),
                ...(settings.primaryDns ? [{ text: `DNS ${settings.primaryDns}` }] : []),
                { tag: { value: onOff(settings.enabled), color: settings.enabled ? Color.Green : Color.Red } },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={settings.enabled ? "Turn off DHCP Server" : "Turn on DHCP Server"}
                    icon={Icon.Switch}
                    style={settings.enabled ? Action.Style.Destructive : Action.Style.Regular}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                    onAction={async () => {
                      const done = await runChange(
                        settings.enabled ? "Turning Off DHCP Server…" : "Turning On DHCP Server…",
                        settings.enabled ? "DHCP Server Turned Off" : "DHCP Server Turned On",
                        (client) => setDhcpServer(client, !settings.enabled),
                        settings.enabled
                          ? {
                              title: "Turn off the DHCP server?",
                              message:
                                "Devices stop getting IP addresses from the router. New and reconnecting devices, maybe including this Mac, won't get online unless another DHCP server is on the network.",
                              primary: "Turn Off",
                            }
                          : undefined,
                      );
                      if (done) revalidate();
                    }}
                  />
                  {commonActions("server")}
                </ActionPanel>
              }
            />
          </List.Section>
        ),
        reservations: (
          <List.Section
            key="reservations"
            title="Address Reservations"
            subtitle={data?.reservations.max ? `${reservations.length} of ${data.reservations.max}` : undefined}
          >
            {reservations.map((reservation) => (
              <List.Item
                key={reservation.mac}
                title={reservation.name || displayMac(reservation.mac)}
                subtitle={reservation.ip}
                keywords={[reservation.mac, displayMac(reservation.mac), reservation.ip]}
                icon={{ source: Icon.Pin, tintColor: reservation.enabled ? Color.Blue : Color.SecondaryText }}
                accessories={[
                  { text: displayMac(reservation.mac) },
                  ...(reservation.enabled ? [] : [{ tag: { value: "Off", color: Color.SecondaryText } }]),
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Edit Reservation"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={<ReservationForm existing={reservation} onSaved={revalidate} />}
                      />
                      <Action
                        title={reservation.enabled ? "Turn off Reservation" : "Turn on Reservation"}
                        icon={Icon.Switch}
                        shortcut={{ modifiers: ["cmd"], key: "t" }}
                        onAction={async () => {
                          const done = await runChange(
                            "Saving Reservation…",
                            reservation.enabled ? "Reservation Turned Off" : "Reservation Turned On",
                            (client) => updateReservation(client, reservation.mac, { enabled: !reservation.enabled }),
                          );
                          if (done) revalidate();
                        }}
                      />
                      <Action
                        title="Delete Reservation"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={async () => {
                          const done = await runChange(
                            "Deleting Reservation…",
                            "Reservation Deleted",
                            (client) => deleteReservation(client, reservation.mac),
                            {
                              title: `Delete the reservation for ${reservation.name || displayMac(reservation.mac)}?`,
                              message: `${reservation.ip} is no longer kept for this device.`,
                              primary: "Delete",
                            },
                          );
                          if (done) revalidate();
                        }}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action.CopyToClipboard
                        title="Copy IP Address"
                        content={reservation.ip}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.CopyToClipboard
                        title="Copy MAC Address"
                        content={displayMac(reservation.mac)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                      />
                    </ActionPanel.Section>
                    {commonActions("reservations")}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ),
        clients: (
          <List.Section key="clients" title="DHCP Clients" subtitle={data ? `${data.leases.length}` : undefined}>
            {(data?.leases ?? []).map((lease) => {
              const reserved = reservations.some((r) => sameMac(r.mac, lease.mac));
              return (
                <List.Item
                  key={`${lease.mac}-${lease.ip}`}
                  title={lease.name || displayMac(lease.mac)}
                  subtitle={lease.ip}
                  keywords={[lease.mac, displayMac(lease.mac), lease.ip]}
                  icon={Icon.Monitor}
                  accessories={[
                    ...(reserved ? [{ icon: Icon.Pin, tooltip: "Has a reserved address" }] : []),
                    { text: displayMac(lease.mac) },
                    { text: leaseText(lease.leaseTime), tooltip: "Lease time left" },
                  ]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        {!reserved && (
                          <Action.Push
                            title="Reserve IP Address"
                            icon={Icon.Pin}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                            target={
                              <ReservationForm
                                initial={{ mac: lease.mac, ip: lease.ip, name: lease.name }}
                                onSaved={revalidate}
                              />
                            }
                          />
                        )}
                        <Action.CopyToClipboard
                          title="Copy IP Address"
                          content={lease.ip}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action.CopyToClipboard
                          title="Copy MAC Address"
                          content={displayMac(lease.mac)}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                        />
                      </ActionPanel.Section>
                      {commonActions("clients")}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ),
      })}
    </List>
  );
}
