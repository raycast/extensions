import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { modShift } from "./shortcuts";
import { links } from "./api";
import { IpRecord } from "./types";
import { asLabel, flag, listMatch, NOT_CHECKED, place, vpnListMatch } from "./format";
import AsnView from "./views/asn-view";
import WhoisView from "./views/whois-view";
import { ApiSection } from "./api-section";

type Metadata = typeof Detail.Metadata | typeof List.Item.Detail.Metadata;

function tagColor(value: boolean | null | undefined): Color {
  return value === true ? Color.Orange : Color.SecondaryText;
}

/** Location, network and privacy list rows for one address. Used by Detail and List detail views. */
export function IpMetadata({ record, rdns, Metadata }: { record: IpRecord; rdns?: string | null; Metadata: Metadata }) {
  const { location, network, privacy } = record;
  const where = place(location);
  const as = network ? asLabel(network.asn, network.as_name) : null;
  const coordinates =
    location?.latitude != null && location?.longitude != null
      ? `${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)}`
      : null;
  // undefined = not checked (row hidden); null = checked, no PTR record.
  const reverse = rdns !== undefined ? rdns : (record.rdns ?? undefined);
  const attribution = record.meta?.attribution ?? [];

  return (
    <Metadata>
      <Metadata.Label title="IP Address" text={record.ip} />
      <Metadata.Label title="Version" text={`IPv${record.version}`} />
      <Metadata.Separator />
      <Metadata.Label
        title="Location"
        text={where ? `${flag(location?.country_code)} ${where}`.trim() : NOT_CHECKED}
        icon={Icon.Pin}
      />
      {coordinates ? <Metadata.Label title="Coordinates" text={coordinates} /> : null}
      {location?.timezone ? <Metadata.Label title="Time Zone" text={location.timezone} /> : null}
      <Metadata.Label title="Network" text={as ?? NOT_CHECKED} icon={Icon.Network} />
      {network?.prefix ? <Metadata.Label title="Prefix" text={network.prefix} /> : null}
      {network?.as_domain ? (
        <Metadata.Link title="Domain" text={network.as_domain} target={`https://${network.as_domain}`} />
      ) : null}
      {reverse !== undefined ? <Metadata.Label title="Reverse DNS" text={reverse ?? "No PTR record"} /> : null}
      <Metadata.Separator />
      <Metadata.TagList title="Tor Exit">
        <Metadata.TagList.Item text={listMatch(privacy?.tor)} color={tagColor(privacy?.tor)} />
      </Metadata.TagList>
      <Metadata.TagList title="iCloud Private Relay">
        <Metadata.TagList.Item
          text={listMatch(privacy?.icloud_private_relay)}
          color={tagColor(privacy?.icloud_private_relay)}
        />
      </Metadata.TagList>
      <Metadata.TagList title="VPN or Datacenter List">
        <Metadata.TagList.Item
          text={vpnListMatch(privacy?.vpn_or_datacenter)}
          color={tagColor(privacy?.vpn_or_datacenter)}
        />
      </Metadata.TagList>
      <Metadata.Separator />
      {location?.source ? (
        <Metadata.Label title="Location Source" text={sourceText(location.source, location.as_of)} />
      ) : null}
      {network?.source ? (
        <Metadata.Label title="Network Source" text={sourceText(network.source, network.as_of)} />
      ) : null}
      {attribution.length ? <Metadata.Label title="Data" text={attribution.join(" · ")} /> : null}
      <Metadata.Link title="Full Report" text="whatismyiper.com" target={links.ip(record.ip)} />
    </Metadata>
  );
}

const SOURCE_NAMES: Record<string, string> = {
  dbip_lite: "DB-IP Lite",
  ipinfo_lite: "IPinfo Lite",
  cloudflare: "Cloudflare (approximate)",
};

function sourceText(source: string, asOf: string | null): string {
  const name = SOURCE_NAMES[source] ?? source;
  return asOf ? `${name}, ${asOf}` : name;
}

/** Actions shared by every view that shows one IP address. */
export function IpActions({ record, onRefresh }: { record: IpRecord; onRefresh?: () => void }) {
  const asn = record.network?.asn;
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy IP Address" content={record.ip} />
        <Action.OpenInBrowser
          title="Open in WhatIsMyIPer"
          url={links.ip(record.ip)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action.CopyToClipboard
          title="Copy as JSON"
          content={JSON.stringify(record, null, 2)}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {asn != null ? (
          <Action.Push
            title="Look up ASN"
            icon={Icon.Network}
            target={<AsnView asn={String(asn)} navigationTitle={`AS${asn}`} />}
            shortcut={modShift("a")}
          />
        ) : null}
        <Action.Push
          title="Look up WHOIS"
          icon={Icon.Person}
          target={<WhoisView query={record.ip} navigationTitle={`WHOIS ${record.ip}`} />}
          shortcut={modShift("w")}
        />
        {onRefresh ? (
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={onRefresh}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
        ) : null}
      </ActionPanel.Section>
      <ApiSection />
    </ActionPanel>
  );
}
