import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { IPCHECK_URL } from "../lib/constants";
import { countryCodeToFlagEmoji, countryName } from "../lib/geo";
import { SourceFailure } from "../lib/types";
import { loadWidgetIPs, WidgetIP } from "../lib/widget-ips";

/** Raycast shows at most this many items and warns about the rest. */
const MAX_ITEMS = 12;

/** IPv6 addresses up to this length fit the narrowest card in large type. */
const MAX_FULL_IPV6_LENGTH = 16;

export default function MyIP() {
  const { firstSource, alsoShow, cardStyle, hideIPs } = getPreferenceValues<Preferences.Widgets.MyIp>();
  const { data, isLoading, revalidate } = useCachedPromise(loadWidgetIPs, [firstSource, alsoShow]);

  const failure = data?.firstFailure;
  const ips = (data?.ips ?? []).slice(0, failure ? MAX_ITEMS - 1 : MAX_ITEMS);

  const actions = (
    <ActionPanel>
      <Action
        title="Show All My IPs"
        icon={Icon.List}
        onAction={() => launchCommand({ name: "main", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={async () => {
          await revalidate();
        }}
      />
      <Action.OpenInBrowser title="Open IPCheck.ing" url={IPCHECK_URL} />
    </ActionPanel>
  );

  if (cardStyle === "list") {
    return (
      <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
        <Widget.EmptyState title="No IP to show" />
        {failure && (
          <Widget.List.Item
            title="Not available"
            icon={{ value: Icon.XMarkCircle, tooltip: failure.message }}
            accessories={[{ text: failure.source }]}
          />
        )}
        {ips.map((item) => (
          <Widget.List.Item
            key={item.entry.ip}
            id={item.entry.ip}
            {...listText(item, hideIPs)}
            icon={{ value: listIcon(item), tooltip: tooltip(item, hideIPs) }}
            actions={<IPActions ip={item.entry.ip} />}
          />
        ))}
      </Widget.List>
    );
  }

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="No IP to show" />
      {failure && <UnavailableStat failure={failure} />}
      {ips.map((item) => (
        <Widget.Stats.Item
          key={item.entry.ip}
          id={item.entry.ip}
          {...largeText(item, hideIPs)}
          tooltip={tooltip(item, hideIPs)}
          actions={<IPActions ip={item.entry.ip} />}
        />
      ))}
    </Widget.Stats>
  );
}

function UnavailableStat({ failure }: { failure: SourceFailure }) {
  return <Widget.Stats.Item value="Not available" title={failure.source} tooltip={failure.message} />;
}

/** The card's own actions follow these when the card shows a single IP. */
function IPActions({ ip }: { ip: string }) {
  return (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy IP" content={ip} />
      <Action
        title="Show Details"
        icon={Icon.Sidebar}
        onAction={() => launchCommand({ name: "query-ip", type: LaunchType.UserInitiated, arguments: { ip } })}
      />
    </ActionPanel>
  );
}

function largeText(item: WidgetIP, hideIPs: boolean): { value: string; title: string } {
  const { flag, city, country, place } = location(item);
  const { family, kind } = item.entry;

  if (hideIPs) {
    const value = city ?? country ?? (kind === "local" ? "Local" : "Hidden");
    return { value, title: joinParts([flag, city && country ? `${country} · ${family}` : family]) };
  }

  const value = shortenIPv6(item.entry.ip);
  if (kind === "local") return { value, title: `Local · ${item.entry.source}` };
  return { value, title: joinParts([flag, place]) || item.entry.source };
}

function listText(item: WidgetIP, hideIPs: boolean): { title: string; accessories: Widget.Accessory[] } {
  const { city, country } = location(item);
  const { family, kind, source, ip } = item.entry;

  if (hideIPs) {
    return { title: city ?? country ?? (kind === "local" ? "Local" : "Hidden"), accessories: [{ text: family }] };
  }

  const detail = kind === "local" ? source : (city ?? country);
  return { title: shortenIPv6(ip), accessories: detail ? [{ text: detail }] : [] };
}

function listIcon(item: WidgetIP): string {
  if (item.entry.kind === "local") return Icon.Monitor;
  return location(item).flag || Icon.Globe;
}

function tooltip(item: WidgetIP, hideIPs: boolean): string {
  const sources = item.sources.join(", ");
  return hideIPs ? sources : `${item.entry.ip} · ${sources}`;
}

/** The looked-up city when there is one, else the country the source itself reported. */
function location({ entry, geo }: WidgetIP): { flag: string; city?: string; country?: string; place: string } {
  const code = geo?.countryCode ?? entry.countryCode;
  const country = countryName(code);

  return {
    flag: code ? countryCodeToFlagEmoji(code) : "",
    city: geo?.city,
    country,
    place: geo?.place || country || "",
  };
}

/** "2408:8207:246d:e0::7a1c" → "2408:8207:…:7a1c". Copying and the tooltip keep the full address. */
function shortenIPv6(ip: string): string {
  if (!ip.includes(":") || ip.length <= MAX_FULL_IPV6_LENGTH) return ip;

  const groups = ip.split(":");
  return `${groups[0]}:${groups[1]}:…:${groups[groups.length - 1]}`;
}

function joinParts(parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
