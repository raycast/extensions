import { Alert, Device } from "./documents";
import { searchFor } from "./search";
import { ago, clean } from "./text";

/** A row of the menu, short enough for one line. */
export type AlertRow = { title: string; subtitle: string; tooltip: string; search: string; isAboutThisMac: boolean };

/**
 * The alerts as the menu shows them. Raycast runs the wrong action for an item identical to another
 * of the same menu, so two alerts whose words are the same once cut are told apart by address, and
 * one that still says nothing the other does not is left out.
 */
export function alertRows(alerts: Alert[], devices: Pick<Device, "name">[], asOf: number): AlertRow[] {
  const cut = alerts.map(({ text, detail }) => ({ title: clean(text, 60), detail: detail && clean(detail, 40) }));
  const rows = alerts.map((alert, index) => {
    const { title, detail } = cut[index];
    const isRepeated = cut.filter((other) => other.title === title && other.detail === detail).length > 1;
    return {
      title,
      subtitle: [detail, isRepeated && alert.ipv4, ago(alert.at, asOf)].filter(Boolean).join("  ·  "),
      tooltip: alert.detail ?? alert.device,
      search: searchFor(alert, devices),
      // an alert about a server left running here is about this Mac's ports
      isAboutThisMac: alert.kind === "hangingListener",
    };
  });
  return rows.filter(
    (row, index) => rows.findIndex(({ title, subtitle }) => title === row.title && subtitle === row.subtitle) === index,
  );
}

/** A title for each device of a list: its name, and its address where another has the same one. */
export const deviceTitles = (devices: { device: string; ipv4: string | null }[]): string[] =>
  devices.map(({ device, ipv4 }) =>
    ipv4 && devices.filter((other) => other.device === device).length > 1 ? `${device} (${ipv4})` : device,
  );
