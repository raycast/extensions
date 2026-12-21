import { Action, ActionPanel, Color, Icon, Image, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { CALL_TYPES, CallType, formatDuration, getCallLog, getContactBook, relativeTime } from "./lib/sefirah";
import { openSefirah } from "./lib/ui";

const ICONS: Partial<Record<CallType, Image.ImageLike>> = {
  Incoming: { source: Icon.ArrowDown, tintColor: Color.Green },
  Outgoing: { source: Icon.ArrowUp, tintColor: Color.Blue },
  Missed: { source: Icon.PhoneRinging, tintColor: Color.Red },
  Voicemail: { source: Icon.SpeechBubble, tintColor: Color.Purple },
  Rejected: { source: Icon.XMarkCircle, tintColor: Color.Orange },
  Blocked: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
};

export default function CallLog() {
  const [type, setType] = useState<string>("all");
  const { data, isLoading, revalidate } = useCachedPromise(async () => getCallLog(await getContactBook(), 300));
  const calls = (data ?? []).filter((c) => type === "all" || c.type === type);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search calls"
      searchBarAccessory={
        <List.Dropdown tooltip="Call type" onChange={setType}>
          <List.Dropdown.Item title="All Calls" value="all" />
          {CALL_TYPES.slice(0, 6).map((t) => (
            <List.Dropdown.Item key={t} title={t} value={t} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.Phone} title="No calls" description="Calls synced by Sefirah show here." />
      {calls.map((c) => (
        <List.Item
          key={c.key}
          icon={{ value: ICONS[c.type] ?? Icon.Phone, tooltip: c.type }}
          title={c.name}
          subtitle={c.name !== c.number ? c.number : undefined}
          keywords={[c.number, c.type]}
          accessories={[
            ...(c.durationSeconds > 0 ? [{ text: formatDuration(c.durationSeconds), icon: Icon.Clock }] : []),
            { tag: { value: c.type, color: c.type === "Missed" ? Color.Red : undefined } },
            { text: relativeTime(c.at), tooltip: c.at.toLocaleString() },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Phone Number" content={c.number} />
              <Action.Open title="Call Number" icon={Icon.Phone} target={`tel:${c.number}`} />
              <Action title="Open Sefirah" icon={Icon.Mobile} onAction={openSefirah} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
