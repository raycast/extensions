import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { aiAvailable } from "../lib/ai";
import {
  andOthers,
  copyAiContext,
  copyTranscript,
  durationLabel,
  exportWithFeedback,
  participantNames,
  toValidDate,
} from "../lib/calls";
import { useTupleJson } from "../lib/hooks";
import { StoredCall } from "../lib/types";
import { errorCard, launch, useAvatars, useRefreshWhileVisible } from "../lib/widget";

export default function RecentCalls() {
  const calls = useTupleJson<StoredCall[] | null>(["capture", "list", "--limit", "12"]);
  const avatars = useAvatars();
  useRefreshWhileVisible(calls.revalidate, 60_000);
  const openSearch = (
    <Action title="Search Calls" icon={Icon.MagnifyingGlass} onAction={() => launch("search-calls")} />
  );
  const failure = calls.error ? errorCard(calls.error, calls.revalidate) : undefined;

  return (
    <Widget.List
      isLoading={calls.isLoading || avatars.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={failure?.actions ?? <ActionPanel>{openSearch}</ActionPanel>}
    >
      {failure?.emptyState ?? <Widget.EmptyState title="No Recorded Calls" subtitle="Calls with Capture appear here" />}
      {!failure &&
        (calls.data ?? []).map((call) => (
          <Widget.List.Item
            key={call.call_id}
            id={call.call_id}
            title={rowTitle(call)}
            icon={{ value: avatars.avatar(call.participants[0]?.email), tooltip: participantNames(call) }}
            accessories={[
              { text: ago(call), tooltip: `${durationLabel(call)} · ${call.summary.trim() || "No summary"}` },
            ]}
            actions={<CallActions call={call} />}
          />
        ))}
    </Widget.List>
  );
}

function CallActions({ call }: { call: StoredCall }) {
  // The headless command saves without review, so only offer it when there's nothing to overwrite.
  const blank = !call.title.trim() && !call.summary.trim();
  return (
    <ActionPanel>
      <Action title="Open Capture" icon={Icon.Text} onAction={() => launch("search-calls", { callId: call.call_id })} />
      <Action title="Copy Transcript" icon={Icon.QuoteBlock} onAction={() => copyTranscript(call.call_id)} />
      <Action title="Copy AI Context" icon={Icon.Clipboard} onAction={() => copyAiContext(call.call_id)} />
      {blank && aiAvailable() && (
        <Action
          title="Generate Title & Summary"
          icon={Icon.Stars}
          onAction={() => launch("auto-title-summary", { callId: call.call_id })}
        />
      )}
      <Action title="Export Capture" icon={Icon.Download} onAction={() => exportWithFeedback(call.call_id)} />
    </ActionPanel>
  );
}

/** The call's title, or its first person and a count, since a row cuts off a list of names. */
function rowTitle(call: StoredCall): string {
  if (call.title.trim()) return call.title.trim();
  const [first] = call.participants;
  return first ? andOthers(first.full_name, call.participants.length - 1) : "Untitled Call";
}

/** How long ago the call ended, short enough to leave the title room: "now", "45m", "3h", "2d", "Dec 3". */
function ago(call: StoredCall): string {
  const ended = toValidDate(call.ended_at);
  if (!ended) return "";
  const minutes = Math.floor((Date.now() - ended.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return ended.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
