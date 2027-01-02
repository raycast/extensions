import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  environment,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { confirmedNetShield, netShieldIssue, patienceMs, pendingChange, setNetShield } from "./changes";
import { openStatus, recoveryAction, setupAction } from "./control";
import { needsSetup } from "./onboarding";
import { protection, readStatus } from "./status";
import { Setup } from "./setup";
import { NoMatches } from "./no-matches";
import { warning } from "./route";
import { appearance, attention, drawRoute, quiet, tint } from "./ui";

// The full names don’t fit a list row. The table beside it says what each one blocks.
const names = ["Off", "Malware", "Malware, Ads, and Trackers", "All, Including Adult Content"];
const categories = ["Malware", "Ads", "Trackers", "Adult Content"];
const levelOrder = [1, 2, 3, 0] as const;
const blocks = (level: number) => [level >= 1, level >= 2, level >= 2, level >= 3];

function reductionMessage(from: number, to: number) {
  const before = blocks(from);
  const after = blocks(to);
  const allowed = categories.filter((_, i) => before[i] && !after[i]).map((name) => name.toLowerCase());
  return `Changing from “${names[from]}” to “${names[to]}” removes ${new Intl.ListFormat("en").format(allowed)} from the block list for future connections.`;
}

const read = () => readStatus(undefined, "netshield");

async function load() {
  const [report, pending] = await Promise.all([read(), pendingChange(environment.supportPath)]);
  return { ...report, pending };
}

// Only a pushed view sets a title. Raycast already shows the command’s own.
export function NetShieldSettings({ navigationTitle }: { navigationTitle?: string }) {
  const [searchText, setSearchText] = useState("");
  const { data, isLoading, revalidate } = usePromise(load);
  const [saving, setSaving] = useState<number>();
  const [restoreSelection, setRestoreSelection] = useState(true);
  const searchTextRef = useRef("");
  const selectedItemIdRef = useRef<string>(undefined);
  const busy = isLoading || saving !== undefined;
  const issue = data && netShieldIssue(data);
  const current = data?.status?.level;
  const query = searchText.trim();
  const defaultSelectedId = data ? (issue ? "issue" : (current?.toString() ?? "1")) : undefined;
  const selectedItemId = restoreSelection ? defaultSelectedId : undefined;
  selectedItemIdRef.current = selectedItemId;
  useEffect(() => {
    if (!restoreSelection || !selectedItemId) return;
    // Release the one-shot restore once Raycast applies it so arrows and refresh stay native.
    const timer = setTimeout(() => setRestoreSelection(false), 80);
    return () => clearTimeout(timer);
  }, [restoreSelection, selectedItemId]);
  const handleSelectionChange = useCallback((id: string | null) => {
    if (selectedItemIdRef.current !== undefined && id === selectedItemIdRef.current) {
      setRestoreSelection(false);
    }
  }, []);
  // Keep the setup screen up while rechecking.
  if (
    data?.step &&
    !data.pending &&
    (!data.status?.state || (data.step === "setup" && data.status.state === "Disconnected"))
  )
    return <Setup report={data} retry={revalidate} isLoading={isLoading} />;

  const active = data?.status?.state === "Connected";
  async function choose(level: number) {
    if (!data || busy || issue || current === level) return;
    const reduction = current !== undefined && level < current;
    if (
      (level === 0 || reduction) &&
      !(await confirmAlert({
        title: level === 0 ? "Turn off NetShield?" : "Reduce NetShield Protection?",
        message:
          (reduction && level !== 0
            ? reductionMessage(current, level)
            : "NetShield will be off for future connections.") +
          (active ? "\n\nThe CLI will also request this change for your current connection." : ""),
        icon: { source: Icon.Shield, tintColor: warning },
        primaryAction: {
          title: level === 0 ? "Turn off NetShield" : "Reduce Protection",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;

    setSaving(level);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Saving NetShield level…",
        message: "Keep Raycast open.",
      });
      // Release the view if the CLI stalls. A late result still updates this toast.
      const stalled = setTimeout(() => {
        toast.style = Toast.Style.Failure;
        toast.title = "The CLI hasn’t responded";
        toast.message = "Don’t retry. Keep Raycast open.";
        void revalidate().finally(() => setSaving(undefined));
      }, patienceMs);
      const outcome = await setNetShield(environment.supportPath, data, level, read).finally(() =>
        clearTimeout(stalled),
      );
      const fresh = await revalidate();
      const result =
        (outcome === "confirmed" || outcome === "unchanged") && !confirmedNetShield(data, fresh, level)
          ? "changed"
          : outcome;
      if (result === "confirmed" || result === "unchanged") {
        toast.style = Toast.Style.Success;
        toast.title = "NetShield saved";
        toast.message = names[level];
      } else {
        toast.style = Toast.Style.Failure;
        toast.title =
          typeof result === "object" &&
          result.saved &&
          fresh.status?.level === level &&
          fresh.executable === data.executable
            ? result.contextChanged
              ? "Level saved · VPN state changed"
              : "Level saved with a warning"
            : "Couldn’t verify the saved level";
        toast.message =
          typeof result === "object"
            ? result.contextChanged
              ? "Check Connection Status."
              : result.failure
            : result === "busy"
              ? "VPN change pending."
              : result === "changed" || result === "blocked"
                ? "Review the refreshed settings."
                : "Check the saved level.";
        toast.primaryAction = recoveryAction(
          typeof result === "object" && result.hint ? setupAction("manage-netshield", result.hint) : undefined,
        );
      }
    } finally {
      setSaving(undefined);
    }
  }

  const refresh = !busy && (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const canSetUp = data && !data.pending && (data.error || needsSetup(data) || data.officialApp !== false);
  const status =
    !busy &&
    (canSetUp ? (
      <Action {...setupAction("manage-netshield")} icon={Icon.Book} />
    ) : (
      <Action title="Open Connection Status" icon={Icon.Heartbeat} onAction={openStatus} />
    ));
  const Label = List.Item.Detail.Metadata.Label;
  const row = (level: number) => {
    const saved = current === level;
    const drawing = drawRoute({
      state: data?.status?.state ?? "Unknown",
      city: data?.status?.city,
      country: data?.status?.country,
      secureCore: data?.status?.secureCore,
      entry: data?.status?.entry,
      focus: level === 0 && saved ? "main" : "netShield",
      shield: saving === level ? "Saving…" : saved ? "Saved setting" : "Preview",
    });
    return (
      <List.Item
        key={level}
        id={String(level)}
        title={{ value: names[level], tooltip: protection[level] }}
        keywords={[...protection[level].split(/\W+/).filter(Boolean), ...(saved ? ["saved", "current"] : [])]}
        icon={
          saving === level
            ? appearance.Connecting
            : saved
              ? tint(Icon.CheckCircle)
              : level === 0
                ? quiet(Icon.Power)
                : tint(Icon.Shield)
        }
        detail={
          <List.Item.Detail
            markdown={drawing}
            metadata={
              <List.Item.Detail.Metadata>
                {blocks(level).map((blocked, i) => (
                  <Label
                    key={categories[i]}
                    title={categories[i]}
                    text={blocked ? "Blocked" : "Allowed"}
                    icon={blocked ? tint(Icon.CheckCircle) : quiet(Icon.Circle)}
                  />
                ))}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            {!saved && !issue && !busy && (
              <Action
                title={
                  level === 0 ? "Turn off NetShield" : active ? "Save and Request Change" : "Save Protection Level"
                }
                icon={level === 0 ? Icon.Power : Icon.Shield}
                style={level === 0 ? Action.Style.Destructive : Action.Style.Regular}
                onAction={() => choose(level)}
              />
            )}
            {refresh}
            {status}
          </ActionPanel>
        }
      />
    );
  };
  // Keep the four items mounted under native filtering so typing never flashes blank,
  // and restore selection to the saved level on open and when clearing the filter.
  const checking = isLoading && !data;
  const handleSearchTextChange = (value: string) => {
    const hadQuery = !!searchTextRef.current.trim();
    searchTextRef.current = value;
    setSearchText(value);
    if (!value.trim()) {
      if (hadQuery) setRestoreSelection(true);
    } else if (restoreSelection) {
      setRestoreSelection(false);
    }
  };
  return (
    <List
      searchText={searchText}
      onSearchTextChange={handleSearchTextChange}
      onSelectionChange={handleSelectionChange}
      filtering={{ keepSectionOrder: true }}
      navigationTitle={navigationTitle}
      isLoading={busy}
      isShowingDetail={checking || !!data}
      selectedItemId={selectedItemId}
      searchBarPlaceholder="Filter protection levels…"
    >
      {data && !!query && (
        <NoMatches
          title="No Matching Levels"
          description="Search for malware, ads, trackers, adult content, or Off."
          onClear={() => handleSearchTextChange("")}
        >
          {refresh}
          {status}
        </NoMatches>
      )}
      {!checking && !data && (
        <List.EmptyView
          icon={attention}
          title="Couldn’t Read NetShield Settings"
          description="Press ⌘R to check the CLI’s saved level again."
          actions={
            <ActionPanel>
              {refresh}
              {status}
            </ActionPanel>
          }
        />
      )}
      {checking && (
        <List.Item
          id="checking"
          title="Checking NetShield…"
          icon={appearance.Connecting}
          detail={<List.Item.Detail markdown={drawRoute({ state: "Loading" })} />}
        />
      )}
      {issue && (
        <List.Section title="Needs Attention">
          <List.Item
            id="issue"
            title={issue.title}
            icon={attention}
            detail={<List.Item.Detail markdown={`### ${issue.title}\n\n${issue.text}`} />}
            actions={
              <ActionPanel>
                {status}
                {refresh}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {data && (
        <List.Section
          title={
            data.netShield
              ? "Saved Setting"
              : data.status?.netshieldUnset
                ? "No Saved Level"
                : "Saved Setting Unavailable"
          }
          subtitle={current === undefined ? undefined : names[current]}
        >
          {levelOrder.map(row)}
        </List.Section>
      )}
    </List>
  );
}

export default function Command() {
  return <NetShieldSettings />;
}
