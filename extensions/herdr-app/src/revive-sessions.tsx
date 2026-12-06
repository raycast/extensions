import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  closeMainWindow,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ReviveClient, needsRecovery, reviveControls, reviveState, reviveTitle, type ReviveEntry } from "./lib/revive";
import { client, perform } from "./lib/runtime";

async function loadSessions() {
  return new ReviveClient(getPreferenceValues<Preferences>()).list();
}

function stateColor(entry: ReviveEntry) {
  return needsRecovery(entry) ? Color.Orange : entry.unrecorded ? Color.SecondaryText : Color.Green;
}

export default function ReviveSessions({
  initialAddress,
  navigationTitle,
}: { initialAddress?: string; navigationTitle?: string } = {}) {
  const { data, isLoading, error, revalidate } = usePromise(loadSessions);
  const [selected, setSelected] = useState<string | null>(initialAddress || null);
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);
  const refresh = () => void revalidate();

  async function mutate(entry: ReviveEntry, operation: "resume" | "remember" | "auto") {
    if (acting.current || isLoading) return;
    acting.current = true;
    setBusy(true);
    try {
      const engine = new ReviveClient(getPreferenceValues<Preferences>());
      await perform(
        operation === "resume"
          ? "Resuming session"
          : operation === "remember"
            ? "Remembering session"
            : "Updating automatic recovery",
        async () => {
          if (operation === "resume") await engine.resume(entry);
          else if (operation === "remember") await engine.remember(entry);
          else await engine.setAuto(entry, !entry.rec?.auto);
        },
      );
      // Also refresh after errors: a timed-out delivery may already have changed the terminal.
      await revalidate().catch(() => {
        /* The list renders the hook's refresh error. */
      });
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }

  async function focus(entry: ReviveEntry) {
    if (acting.current) return;
    if (
      await perform("Focusing terminal", async () => {
        await client().action("pane.focus", { terminal: entry.address });
        await client().open();
      })
    )
      await closeMainWindow();
  }

  const common = (
    <>
      <Action
        title="Refresh Sessions"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action
        title="Open Herdr App"
        icon={Icon.AppWindow}
        onAction={() => void perform("Opening Herdr App", () => client().open())}
      />
    </>
  );

  function item(entry: ReviveEntry) {
    const controls = reviveControls(entry);
    const rec = entry.rec;
    return (
      <List.Item
        key={entry.address}
        id={entry.address}
        title={reviveTitle(entry)}
        subtitle={entry.where || entry.address}
        keywords={[entry.address, entry.where || "", rec?.session || "", rec?.cwd || "", reviveState(entry)]}
        icon={{ source: needsRecovery(entry) ? Icon.ExclamationMark : Icon.Terminal, tintColor: stateColor(entry) }}
        detail={
          <List.Item.Detail
            markdown={
              entry.unrecorded
                ? "This running session is not remembered for recovery yet. Remember is available when Revive can identify it."
                : needsRecovery(entry)
                  ? "This session needs recovery. Resume asks Revive to reopen it in the same terminal, after checking the terminal and its session."
                  : "Revive is tracking this session. Automatic recovery applies after a restart or reboot through the installed mod's hooks and shell integration."
            }
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label
                  title="Status"
                  text={reviveState(entry)}
                  icon={{ source: Icon.CircleFilled, tintColor: stateColor(entry) }}
                />
                <List.Item.Detail.Metadata.Label title="Terminal" text={entry.address} />
                {rec && (
                  <>
                    <List.Item.Detail.Metadata.Label title="Session" text={rec.session} />
                    <List.Item.Detail.Metadata.Label title="Folder" text={rec.cwd || rec.cwdRefused || "Unknown"} />
                    <List.Item.Detail.Metadata.Label
                      title="Automatic Recovery"
                      text={entry.unrecorded ? "Not remembered" : rec.auto ? "On" : "Off"}
                    />
                    {!!rec.flags?.length && (
                      <List.Item.Detail.Metadata.Label title="Agent Options" text={rec.flags.join(" ")} />
                    )}
                  </>
                )}
                {controls.reason && <List.Item.Detail.Metadata.Label title="Note" text={controls.reason} />}
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Label
                  title="Revive Version"
                  text={data?.installation.version || "Unknown"}
                />
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            {!busy && !isLoading && (
              <>
                {controls.resume && (
                  <Action title="Resume Session" icon={Icon.Play} onAction={() => void mutate(entry, "resume")} />
                )}
                {controls.remember && (
                  <Action
                    title="Remember Session"
                    icon={Icon.Bookmark}
                    onAction={() => void mutate(entry, "remember")}
                  />
                )}
              </>
            )}
            <Action title="Focus in Herdr App" icon={Icon.AppWindow} onAction={() => void focus(entry)} />
            {!busy && !isLoading && controls.auto && (
              <Action
                title={rec?.auto ? "Turn off Automatic Recovery" : "Turn on Automatic Recovery"}
                icon={Icon.ArrowClockwise}
                onAction={() => void mutate(entry, "auto")}
              />
            )}
            {rec && <Action.CopyToClipboard title="Copy Session ID" content={rec.session} />}
            <Action.CopyToClipboard title="Copy Terminal Address" content={entry.address} />
            {common}
          </ActionPanel>
        }
      />
    );
  }

  const entries = error ? [] : data?.entries || [];
  const recovery = entries.filter(needsRecovery);
  const running = entries.filter((entry) => !needsRecovery(entry));
  return (
    <List
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Search local sessions, folders and terminals…"
      isLoading={isLoading || busy}
      isShowingDetail={entries.length > 0}
      selectedItemId={selected ?? undefined}
      onSelectionChange={setSelected}
      actions={<ActionPanel>{common}</ActionPanel>}
    >
      {!entries.length && (
        <List.EmptyView
          icon={Icon.ArrowClockwise}
          title={error ? "Cannot Load Revive Sessions" : "No Local Sessions Remembered"}
          description={
            error?.message ||
            "Start an agent in a Herdr terminal with Revive installed. Refresh after its session has been recorded."
          }
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {recovery.length > 0 && <List.Section title="Needs Recovery">{recovery.map(item)}</List.Section>}
      {running.length > 0 && <List.Section title="Sessions">{running.map(item)}</List.Section>}
    </List>
  );
}
