import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { EditCallMetadata, SummarizeCall } from "./call-ai";
import VoiceNotes from "./voice-notes";
import { CallDraft } from "./lib/ai";
import {
  callTitle,
  copyAiContext,
  copyTranscript,
  durationLabel,
  exportWithFeedback,
  launchCallId,
  participantNames,
  toValidDate,
} from "./lib/calls";
import { TupleErrorDetail, TupleErrorEmptyView } from "./lib/empty-state";
import { useTupleJson } from "./lib/hooks";
import { escapeMarkdownText } from "./lib/capture";
import { voiceNotesAvailable } from "./lib/voice-notes";
import {
  classifyError,
  deleteCapture,
  getLocalClockCaptureMarkdown,
  stripAnsi,
  stripMatchMarkers,
  captureSearchArgs,
  getCall,
} from "./lib/tuple";
import { StoredCall, CaptureMatch, TupleErrorKind } from "./lib/types";

/** `{ "callId": "..." }` opens that call's Capture directly, as the Recent Calls widget does. */
interface LaunchContext {
  callId?: string;
}

export default function SearchCalls(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const callId = launchCallId(props.launchContext);
  return callId ? <CaptureDetail callId={callId} root /> : <CallBrowser />;
}

function CallBrowser() {
  const [searchText, setSearchText] = useState("");
  const query = searchText;
  const searching = query.trim().length > 0;
  const voiceNotes = usePromise(voiceNotesAvailable, []);
  // Always loaded: drives the browse list and, while searching, resolves call titles for the
  // result sections (kept warm by keepPreviousData, so it doesn't re-run on each keystroke).
  const calls = useTupleJson<StoredCall[]>(["capture", "list", "--limit", "100"], {
    failureTitle: "Could Not Load Calls",
  });

  const matches = useTupleJson<CaptureMatch[]>(captureSearchArgs(query), {
    execute: searching,
    failureTitle: "Search Failed",
  });

  const isLoading = searching ? matches.isLoading : calls.isLoading;
  const error = searching ? matches.error : calls.error;
  // After a mutation, always revalidate the calls list (it's the title source for both the browse list
  // and the search-result section headers), plus the active search when there is one.
  const refresh = () => {
    calls.revalidate();
    voiceNotes.revalidate();
    if (searching) {
      matches.revalidate();
    }
  };

  return (
    <List
      isLoading={isLoading}
      throttle
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Browse recent calls, or search what was said"
    >
      {!searching && voiceNotes.data && !voiceNotes.isLoading && (
        <List.Item
          title="Voice Notes"
          subtitle="Received and sent in the last seven days"
          icon={Icon.Waveform}
          actions={
            <ActionPanel>
              <Action.Push title="Browse Voice Notes" target={<VoiceNotes onUnavailable={voiceNotes.revalidate} />} />
            </ActionPanel>
          }
        />
      )}
      {!searching && voiceNotes.data && calls.error && (
        <List.Item
          title="Could Not Load Calls"
          subtitle={classifyError(calls.error).message}
          icon={Icon.Warning}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={calls.revalidate} />
            </ActionPanel>
          }
        />
      )}
      {searching
        ? groupMatchesByCall(matches.data ?? [], calls.data ?? []).map((group) => (
            <List.Section key={group.callId} title={group.title} subtitle={group.subtitle}>
              {group.matches.map((match, index) => (
                <MatchItem key={`${group.callId}-${index}`} match={match} call={group.call} onChange={refresh} />
              ))}
            </List.Section>
          ))
        : (calls.data ?? []).map((call) => <CallItem key={call.call_id} call={call} onChange={refresh} />)}
      {error ? (
        <TupleErrorEmptyView error={error} onRetry={searching ? matches.revalidate : calls.revalidate} />
      ) : searching ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Matches"
          description="No captured conversations or shared content match your search."
        />
      ) : (
        <List.EmptyView
          icon={Icon.Phone}
          title="No Recent Calls"
          description="Calls with stored Capture will appear here."
        />
      )}
    </List>
  );
}

function CallItem({ call, onChange }: { call: StoredCall; onChange: () => void }) {
  const summary = call.summary.trim();
  const accessories: List.Item.Accessory[] = [
    { icon: Icon.Clock, text: durationLabel(call), tooltip: "Duration" },
    { icon: Icon.TwoPeople, text: `${call.participants.length}`, tooltip: participantNames(call) },
  ];
  if (call.recordings > 0) {
    accessories.push({ icon: Icon.Video, text: `${call.recordings}`, tooltip: "Recordings" });
  }
  const started = toValidDate(call.started_at);
  if (started) {
    accessories.push({ date: started, tooltip: "Started" });
  }

  return (
    <List.Item
      icon={Icon.Phone}
      title={callTitle(call)}
      subtitle={summary ? { value: summary, tooltip: summary } : undefined}
      accessories={accessories}
      actions={<CallActions callId={call.call_id} call={call} onChange={onChange} />}
    />
  );
}

function MatchItem({ match, call, onChange }: { match: CaptureMatch; call?: StoredCall; onChange: () => void }) {
  const time = toValidDate(match.time);
  return (
    <List.Item
      icon={Icon.SpeechBubble}
      title={cleanSnippet(match.snippet)}
      subtitle={match.kind === "content" ? match.app_name || "Shared Content" : match.speaker}
      accessories={time ? [{ date: time }] : []}
      actions={<CallActions callId={match.call_id} call={call} onChange={onChange} />}
    />
  );
}

interface MatchGroup {
  callId: string;
  call?: StoredCall;
  title: string;
  subtitle: string;
  matches: CaptureMatch[];
  latest: number;
}

/** Group search hits by call — newest call first, each call's hits newest-first. */
function groupMatchesByCall(matches: CaptureMatch[], calls: StoredCall[]): MatchGroup[] {
  const callsById = new Map(calls.map((call) => [call.call_id, call]));
  const byCall = new Map<string, CaptureMatch[]>();
  for (const match of matches) {
    const existing = byCall.get(match.call_id);
    if (existing) {
      existing.push(match);
    } else {
      byCall.set(match.call_id, [match]);
    }
  }

  return [...byCall.entries()]
    .map(([callId, hits]) => {
      const sorted = [...hits].sort(byTimeDesc);
      const call = callsById.get(callId);
      return {
        callId,
        call,
        title: call ? callTitle(call) : "Call",
        subtitle: `${hits.length} ${hits.length === 1 ? "match" : "matches"}`,
        matches: sorted,
        latest: matchTime(sorted[0]),
      };
    })
    .sort((a, b) => b.latest - a.latest);
}

/** "Summarize with AI" action. `title` is the display title shown in the pushed view. */
function summarizeAction({
  callId,
  title,
  onApplied,
}: {
  callId: string;
  title: string;
  onApplied: (applied: CallDraft) => void;
}) {
  return (
    <Action.Push
      key="summarize"
      title="Summarize with AI"
      icon={Icon.Stars}
      shortcut={{ modifiers: ["cmd"], key: "j" }}
      target={<SummarizeCall callId={callId} title={title} onApplied={onApplied} />}
    />
  );
}

/** "Edit Title & Summary" action. Seeds the form with the raw stored title (empty when none), not the
 *  participant-derived display `title`, so editing never writes a fallback name back as a real title. */
function editMetadataAction({ callId, title, onApplied }: MetadataActionParams) {
  return (
    <Action.Push
      key="edit-metadata"
      title="Edit Title & Summary"
      icon={Icon.Pencil}
      shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
      target={<StoredCallEditor callId={callId} title={title} onApplied={onApplied} />}
    />
  );
}

function StoredCallEditor({
  callId,
  title,
  onApplied,
}: {
  callId: string;
  title: string;
  onApplied: (draft: CallDraft) => void;
}) {
  const metadata = usePromise(getCall, [callId], { onError: () => {} });
  if (metadata.error) return <TupleErrorDetail error={metadata.error} onRetry={metadata.revalidate} />;
  if (!metadata.data) return <Detail isLoading />;
  return (
    <EditCallMetadata
      callId={callId}
      title={title}
      draft={{ title: metadata.data.title ?? "", summary: metadata.data.summary ?? "" }}
      onApplied={onApplied}
    />
  );
}

interface MetadataActionParams {
  callId: string;
  title: string;
  summary: string;
  onApplied: (applied: CallDraft) => void;
}

/** The Summarize + Edit actions, ordered by intent: once a summary exists, editing it is the likelier
 *  next step, so lead with Edit and demote regeneration; before then, Summarize is the only move. */
function metadataActions(params: MetadataActionParams) {
  const summarize = summarizeAction(params);
  const edit = editMetadataAction(params);
  return params.summary ? (
    <>
      {edit}
      {summarize}
    </>
  ) : (
    <>
      {summarize}
      {edit}
    </>
  );
}

function CallActions({ callId, call, onChange }: { callId: string; call?: StoredCall; onChange: () => void }) {
  const title = call ? callTitle(call) : "Call";
  const summary = call?.summary?.trim() ?? "";
  return (
    <ActionPanel>
      <Action.Push
        title="View Capture"
        icon={Icon.Text}
        target={<CaptureDetail callId={callId} call={call} onChange={onChange} />}
      />
      {metadataActions({ callId, title, summary, onApplied: onChange })}
      <Action
        title="Copy AI Context"
        icon={Icon.Clipboard}
        shortcut={{ modifiers: ["opt"], key: "j" }}
        onAction={() => copyAiContext(callId)}
      />
      <Action
        title="Copy Transcript"
        icon={Icon.QuoteBlock}
        shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
        onAction={() => copyTranscript(callId)}
      />
      <Action
        title="Export Capture"
        icon={Icon.Download}
        shortcut={Keyboard.Shortcut.Common.Save}
        onAction={() => exportWithFeedback(callId)}
      />
      <Action.CopyToClipboard title="Copy Call ID" content={callId} />
      <Action
        title="Delete Capture"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={{ modifiers: ["ctrl"], key: "x" }}
        onAction={() => deleteWithConfirm(callId, title, onChange)}
      />
    </ActionPanel>
  );
}

async function deleteWithConfirm(callId: string, title: string, onChange: () => void) {
  const confirmed = await confirmAlert({
    title: "Delete Capture?",
    message: `This permanently deletes the full stored Capture — conversation, events, shared content, and retained media — for “${title}”. This cannot be undone.`,
    icon: Icon.Trash,
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return;
  }
  try {
    await deleteCapture(callId);
    await showToast({ style: Toast.Style.Success, title: "Capture Deleted" });
    onChange();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Delete Capture" });
  }
}

function CaptureDetail({
  callId,
  call,
  onChange,
  root = false,
}: {
  callId: string;
  call?: StoredCall;
  onChange?: () => void;
  /** Opened directly at launch, where Raycast already shows the command's title. */
  root?: boolean;
}) {
  const metadata = usePromise(getCall, [callId], { onError: () => {} });
  const [applied, setApplied] = useState<CallDraft>();
  const storedTitle = applied?.title ?? metadata.data?.title?.trim() ?? call?.title?.trim() ?? "";
  const summary = applied?.summary ?? metadata.data?.summary?.trim() ?? call?.summary?.trim() ?? "";
  const titleSource = call ?? metadata.data;
  const title = storedTitle || (titleSource ? callTitle(titleSource) : "Capture");
  const handleApplied = (draft: CallDraft) => {
    setApplied({ title: draft.title || storedTitle, summary: draft.summary });
    metadata.revalidate();
    onChange?.();
  };

  const { data, isLoading, error, revalidate } = usePromise(getLocalClockCaptureMarkdown, [callId], {
    onError: async (error) => {
      if (classifyError(error).kind === TupleErrorKind.Unknown) {
        await showFailureToast(error, { title: "Could Not Load Capture" });
      }
    },
  });

  if (error || metadata.error) {
    return (
      <TupleErrorDetail
        error={error || metadata.error!}
        onRetry={() => {
          revalidate();
          metadata.revalidate();
        }}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading || metadata.isLoading}
      navigationTitle={root ? undefined : title}
      markdown={buildCaptureMarkdown(title, summary, data)}
      actions={
        <ActionPanel>
          {metadataActions({ callId, title, summary, onApplied: handleApplied })}
          <Action title="Copy AI Context" icon={Icon.Clipboard} onAction={() => copyAiContext(callId)} />
          <Action
            title="Copy Transcript"
            icon={Icon.QuoteBlock}
            shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
            onAction={() => copyTranscript(callId)}
          />
          <Action
            title="Export Capture"
            icon={Icon.Download}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={() => exportWithFeedback(callId)}
          />
          <Action.CopyToClipboard title="Copy Call ID" content={callId} />
        </ActionPanel>
      }
    />
  );
}

function buildCaptureMarkdown(title: string, summary: string, capture: string | undefined): string {
  const heading = `# ${escapeMarkdownText(title)}`;
  const summaryBlock = summary.trim() ? `\n\n${escapeMarkdownText(summary.trim())}` : "";
  const cleaned = capture ? formatCaptureText(capture) : "";
  const body = cleaned ? `\n\n---\n\n${cleaned}` : "\n\n_No Capture records available._";
  return `${heading}${summaryBlock}${body}`;
}

/** Strip the CLI's ANSI color codes and put each utterance on its own line so markdown doesn't run them together. */
function formatCaptureText(raw: string): string {
  return stripAnsi(raw)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map(escapeMarkdownText)
    .join("\n\n");
}

function byTimeDesc(a: CaptureMatch, b: CaptureMatch): number {
  return matchTime(b) - matchTime(a);
}

function matchTime(match: CaptureMatch): number {
  const time = new Date(match.time).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Collapse a search snippet (markers stripped) to a one-line title. */
function cleanSnippet(snippet: string): string {
  return stripMatchMarkers(snippet).replace(/\s+/g, " ").trim();
}
