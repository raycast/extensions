import { Action, ActionPanel, Color, Icon, List, type Image } from "@raycast/api";
import type { ReactNode } from "react";
import { parseQuery } from "../lib/query";
import { rowsText, type Row } from "../lib/rows";
import { COPY_ALL, COPY_JSON, FLAG, OPEN, RELOAD } from "../lib/ui";
import { LookupResult } from "./lookup-result";

const ICONS: Record<string, Icon> = {
  "IP address": Icon.Globe,
  Address: Icon.Globe,
  Domain: Icon.Globe,
  "Privacy detection": Icon.Shield,
  Location: Icon.Pin,
  Network: Icon.Network,
  ASN: Icon.Network,
  Owner: Icon.Building,
  "Reverse DNS": Icon.Tag,
  Name: Icon.Tag,
  "Time zone": Icon.Clock,
  "Mail server": Icon.Envelope,
  "Abuse contact": Icon.Envelope,
  Nameserver: Icon.HardDrive,
  Registrar: Icon.Building,
  Registered: Icon.Calendar,
  Expires: Icon.Calendar,
  Country: Icon.Pin,
  "VPN on this Mac": Icon.Lock,
  Connection: Icon.Wifi,
  "Local IP": Icon.Monitor,
  "IPv6 address": Icon.Monitor,
  Router: Icon.HardDrive,
  "DNS server": Icon.HardDrive,
  Download: Icon.ArrowDown,
  Upload: Icon.ArrowUp,
  Latency: Icon.Clock,
  "Latency under load": Icon.Gauge,
};

const iconFor = (row: Row): Image.ImageLike =>
  row.flag
    ? { source: Icon.ExclamationMark, tintColor: FLAG }
    : { source: ICONS[row.label] ?? Icon.Dot, tintColor: Color.SecondaryText };

interface RowsProps {
  rows: Row[];
  /** The page on dotquad.app with the full result. */
  url: string;
  /** What "Copy as JSON" copies. Left out for results worked out on this computer. */
  json?: unknown;
  reload?: () => void;
  reloadTitle?: string;
  extra?: ReactNode;
}

/** A result as rows. Return copies the value under the cursor. */
export function Rows({ rows, url, json, reload, reloadTitle, extra }: RowsProps) {
  return rows.map((row) => (
    <List.Item
      key={row.id}
      icon={iconFor(row)}
      title={row.value}
      subtitle={row.label}
      keywords={row.label.split(" ")}
      accessories={row.note ? [{ text: row.note }] : sourceNote(row.source)}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title={`Copy ${titleCase(row.label)}`} content={row.value} />
          {row.lookUp && parseQuery(row.lookUp) && (
            <Action.Push
              title={`Look up ${row.lookUp}`}
              icon={Icon.MagnifyingGlass}
              target={<LookupResult query={parseQuery(row.lookUp)!} />}
            />
          )}
          {extra}
          <Action.OpenInBrowser title="Open on Dotquad" url={url} shortcut={OPEN} />
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy All as Text"
              content={rowsText(rows)}
              shortcut={COPY_ALL}
            />
            {json !== undefined && (
              <Action.CopyToClipboard
                title="Copy as JSON"
                content={JSON.stringify(json, null, 2)}
                shortcut={COPY_JSON}
              />
            )}
          </ActionPanel.Section>
          {reload && (
            <Action
              title={reloadTitle ?? "Look up Again"}
              icon={Icon.ArrowClockwise}
              shortcut={RELOAD}
              onAction={reload}
            />
          )}
        </ActionPanel>
      }
    />
  ));
}

const titleCase = (label: string) =>
  label.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bOf\b/g, "of");

/** Where a value came from. Privacy detection lists five sources, too long for a row. */
function sourceNote(source: string | null | undefined): List.Item.Accessory[] {
  if (!source) return [];
  const [first, ...rest] = source.split(", ");
  const text = rest.length ? `${first} + ${rest.length} more` : first;
  return [{ text, tooltip: `Source: ${source}` }];
}
