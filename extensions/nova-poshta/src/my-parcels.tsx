import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { Direction, fetchArchivedParcels, fetchParcels, Parcel } from "./api/parcels";
import { accountId, saveSnapshot } from "./api/snapshot";
import { ParcelView } from "./components/parcel-view";
import { statusBadge } from "./card/statuses";
import { listTextWidth, padToWidth } from "./utils/columns";
import { formatShortDate, parseApiDate, party } from "./utils/format";
import { pointKind } from "./utils/point";
import { STAGES } from "./utils/stages";

type Filter = "all" | Direction | "archive";

// The account argument only gives every API key its own cache
function loadParcels(account: string) {
  void account;
  return fetchParcels();
}

function loadArchive(account: string) {
  void account;
  return fetchArchivedParcels();
}

function newestFirst(a: Parcel, b: Parcel) {
  const time = (parcel: Parcel) => {
    const value = parcel.received ?? parcel.updated ?? parcel.expected;
    return (value && parseApiDate(value)?.getTime()) || 0;
  };
  return time(b) - time(a);
}

// Extra 12 pt on top of the native gap between accessories, in units of the 13 pt list font
const COLUMN_GAP = 12 / 13;

// Texts of the two right-hand columns
function columnValues(parcel: Parcel) {
  const kind = pointKind(parcel);
  const number = parcel.warehouseNumber ? `№${parcel.warehouseNumber}` : "-";
  const date = parcel.received ?? parcel.expected;
  return { kind, point: kind === "address" ? "Courier" : number, date: date ? formatShortDate(date) : "-" };
}

interface ParcelItemProps {
  parcel: Parcel;
  color: Color;
  widths: { point: number; date: number };
  commonActions: React.ReactNode;
}

function ParcelItem({ parcel, color, widths, commonActions }: ParcelItemProps) {
  const incoming = parcel.direction === "incoming";
  const person = incoming
    ? party(parcel.sender, parcel.senderContact)
    : party(parcel.recipient, parcel.recipientContact);
  const { kind, point, date } = columnValues(parcel);
  const badge = statusBadge(parcel.statusCode, kind === "postomat", parcel.status);
  // An arrow marks parcels sent by the user, since the icon now shows the status
  const subtitle = person.name && (incoming ? person.name : `→ ${person.name}`);

  return (
    <List.Item
      icon={{ value: { source: `status-${badge.icon ?? "clock"}.svg`, tintColor: color }, tooltip: badge.label }}
      title={parcel.description ?? parcel.number}
      subtitle={subtitle}
      keywords={[parcel.number, parcel.sender, parcel.senderContact, parcel.recipient, parcel.recipientContact]
        .filter((value) => value !== undefined)
        .flatMap((value) => value.split(" "))}
      accessories={[
        {
          icon: `list-${kind}.png`,
          text: { value: padToWidth(point, widths.point + COLUMN_GAP), color: Color.SecondaryText },
        },
        { text: { value: padToWidth(date, widths.date), color: Color.SecondaryText } },
      ]}
      actions={
        <ActionPanel>
          <Action.Push title="Show Parcel" icon={Icon.Sidebar} target={<ParcelView parcel={parcel} />} />
          <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Tracking Number" content={parcel.number} />
          {commonActions}
        </ActionPanel>
      }
    />
  );
}

export default function Command({ launchContext }: LaunchProps<{ launchContext?: { parcel?: Parcel } }>) {
  // The widget passes a parcel to open; Esc then returns to the list
  const { push } = useNavigation();
  const isOpened = useRef(false);
  useEffect(() => {
    if (isOpened.current || !launchContext?.parcel) return;
    isOpened.current = true;
    push(<ParcelView parcel={launchContext.parcel} />);
  }, [launchContext, push]);

  const [filter, setFilter] = useState<Filter>("all");
  const showArchive = filter === "archive";
  const account = accountId();
  const { data, error, isLoading, revalidate } = useCachedPromise(loadParcels, [account], {
    keepPreviousData: true,
    onData: ({ parcels, warnings }) => {
      saveSnapshot(parcels, warnings);
      if (warnings.length === 0) return;
      showToast({ style: Toast.Style.Failure, title: "Some parcels are missing", message: warnings.join("\n") });
    },
  });
  const archive = useCachedPromise(loadArchive, [account], {
    execute: showArchive,
    keepPreviousData: true,
  });

  const matches = (parcel: Parcel) => filter === "all" || filter === "archive" || parcel.direction === filter;
  const parcels = (data?.parcels ?? []).filter(matches);
  const activeNumbers = new Set((data?.parcels ?? []).map((parcel) => parcel.number));
  const archived = showArchive
    ? (archive.data ?? []).filter((parcel) => matches(parcel) && !activeNumbers.has(parcel.number))
    : [];

  const columns = [...parcels, ...archived].map(columnValues);
  const widths = {
    point: Math.max(0, ...columns.map((column) => listTextWidth(column.point))),
    date: Math.max(0, ...columns.map((column) => listTextWidth(column.date))),
  };

  const loadError = error ?? (showArchive ? archive.error : undefined);

  const commonActions = (
    <>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => {
          revalidate();
          if (showArchive) archive.revalidate();
        }}
      />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );

  return (
    <List
      isLoading={isLoading || (showArchive && archive.isLoading)}
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder="Search by number, name, or description"
      actions={<ActionPanel>{commonActions}</ActionPanel>}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" onChange={(value) => setFilter(value as Filter)} storeValue>
          <List.Dropdown.Item title="All Parcels" value="all" />
          <List.Dropdown.Item title="Incoming" value="incoming" />
          <List.Dropdown.Item title="Outgoing" value="outgoing" />
          <List.Dropdown.Item title="Archive" value="archive" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={loadError ? Icon.Warning : Icon.Box}
        title={loadError ? (error ? "Could not load parcels" : "Could not load the archive") : "No parcels found"}
        description={
          loadError
            ? loadError.message
            : showArchive
              ? "The archive is empty too"
              : "Choose Archive in the menu to see older ones"
        }
      />
      {STAGES.map(({ stage, title, color }) => (
        <List.Section key={stage} title={title}>
          {parcels
            .filter((parcel) => parcel.stage === stage)
            .sort(newestFirst)
            .map((parcel) => (
              <ParcelItem
                key={parcel.number}
                parcel={parcel}
                color={color}
                widths={widths}
                commonActions={commonActions}
              />
            ))}
        </List.Section>
      ))}
      <List.Section title="Archive">
        {[...archived].sort(newestFirst).map((parcel) => (
          <ParcelItem
            key={parcel.number}
            parcel={parcel}
            color={Color.SecondaryText}
            widths={widths}
            commonActions={commonActions}
          />
        ))}
      </List.Section>
    </List>
  );
}
