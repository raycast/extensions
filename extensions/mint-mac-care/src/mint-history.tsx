import { Action, ActionPanel, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { AskingMintRow } from "./asking-mint";
import { COLD_READ_MS, openMint, plural, ranOutOfTime, runMintSurface } from "./mint-cli";
import { MissingMint } from "./missing-mint";
import { RetryActions } from "./confirm-in-mint";
import { putBackSubtitle, runParity } from "./mint-parity";
import type { HistoryAnswer, HistoryKind } from "./mint-parity";
import { UndoBatch, UndoKind, refusedHere, undoKind, undoTitle } from "./mint-panes";
import { HISTORY_COULD_NOT, historyFailure, historyPageRows, putBackGuard, putBackTop } from "./put-back-guard";
import { sayReadFailed } from "./read-failed";
import { useMintCLI } from "./use-mint-cli";

type UndoListResponse = { items: UndoBatch[] };
type UndoResponse = {
  batchID: string;
  restoredCount: number;
  restoredPaths: string[];
  /** Mint 1.2.2: each item that did not come back, and why (`UndoFailureReason`). */
  failures?: Array<{ why?: string }>;
  /** Mint 1.2.2: Mint's own sentence for what did not come back (English, `UndoShortfall`). */
  nextStep?: string;
};

const OPEN_MINTS_LOG = { title: "Open Mint", onAction: () => openMint() };

export default function Command() {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <History cli={resolution.path} />;
}

const ICONS: Record<HistoryKind, Icon> = {
  disk: Icon.HardDrive,
  memory: Icon.MemoryChip,
  organize: Icon.Folder,
  uninstall: Icon.AppWindow,
};
const TITLES: Record<HistoryKind, string> = {
  disk: "Disk",
  memory: "Memory",
  organize: "Organize",
  uninstall: "Uninstall",
};
const UNDO_ICONS: Record<UndoKind, Icon> = {
  organize: Icon.Folder,
  trash: Icon.Trash,
  uninstall: Icon.AppWindow,
  optimize: Icon.Stars,
  other: Icon.Document,
};

/**
 * What Mint did, newest first, as its Log page lists it; above it, what Mint can still put back, each with Put It
 * Back (2026-11-12: Undo Mint Action merged into Mint History). The last answers are drawn at once and read again
 * behind them: each read starts a Mint of its own (1.4 to 5 s), and the list was blank until it answered (Yukun's
 * recording, 2026-11-12).
 */
function History({ cli }: { cli: string }) {
  const end = useRef<AbortController>(undefined);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (path: string) =>
      runParity<HistoryAnswer>(path, { action: "history.list", limit: 200 }, 60_000, end.current?.signal),
    [cli],
    { abortable: end, keepPreviousData: true, onError: (failure) => void sayHistoryFailed(failure) },
  );
  // What can be put back is read fresh each time: a kept list could offer a run already put back. It waits as long as
  // Mac Status's reads: mint-cli checks Mint.app's signature before every request, up to 48 s on a busy Mac (35 s
  // measured cold, VM walk 2 R1), and the 30 s it had could end it before Mint was asked. It ends with this view.
  const putBackEnd = useRef<AbortController>(undefined);
  const undo = usePromise(
    async (path: string) =>
      runMintSurface<UndoListResponse>(path, { action: "undo.list" }, COLD_READ_MS, putBackEnd.current?.signal),
    [cli],
    // Its section's row says why, with Retry: no toast over it (VM walk 5, 12-03, F3).
    { abortable: putBackEnd, onError: () => undefined },
  );
  const rows = historyPageRows(data);
  const failed = error ? historyFailure(error, ranOutOfTime(error)) : undefined;
  // Reading, failed (its words and Retry), its runs, or nothing to put back (VM walk 4, 12-03, O-1).
  const canPutBack = putBackTop(undo, ranOutOfTime(undo.error));
  const batches = canPutBack.show === "runs" ? (undo.data?.items ?? []) : [];
  // "Can be put back" is read fresh and lands above rows already drawn: its first run is selected when it arrives, so
  // ↵ is Put It Back, unless the person has moved since the list opened (Raycast's own first selection counts once).
  const selections = useRef(0);
  const [putBackFirst, setPutBackFirst] = useState<string | undefined>();
  const firstBatch = batches[0]?.id;
  // Once per opening: when a run leaves the list, Raycast's selection must not land on the next run, which one more
  // ↵ would put back with no question (review 12-03 C-F18).
  const preselected = useRef(false);
  useEffect(() => {
    if (firstBatch && selections.current <= 1 && !preselected.current) {
      preselected.current = true;
      setPutBackFirst(`undo:${firstBatch}`);
    }
  }, [firstBatch]);
  // One Put It Back at a time: a double ↵ sends one request, and the action is not drawn while it runs.
  const [busy, setBusy] = useState(false);
  const guard = useRef(putBackGuard(setBusy)).current;
  const refresh = () => {
    revalidate();
    undo.revalidate();
  };

  // History's own words when its read fails, not Raycast's "Failed to fetch latest data" (VM walk 5, 12-03, F3). Its
  // page says them only when nothing else is listed (Raycast draws no List.EmptyView over rows); the toast says them
  // over kept rows and "Can be put back". Retry is the person's.
  function sayHistoryFailed(failure: Error) {
    return sayReadFailed(failure, HISTORY_COULD_NOT, revalidate);
  }

  async function putBack(batch: UndoBatch) {
    // Off the batches before the run leaves the list, so the selection never falls on the next one.
    setPutBackFirst(rows.length ? "row:0" : undefined);
    await guard.run(() => putBackOnce(batch));
  }

  async function putBackOnce(batch: UndoBatch) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Putting it back…" });
    try {
      const result = await runMintSurface<UndoResponse>(cli, {
        action: "undo.execute",
        batchID: batch.id,
        confirmed: true,
      });
      // The window stays open: the run leaves the list, and the toast says what came back.
      if (result.restoredCount >= batch.operationCount) {
        toast.style = Toast.Style.Success;
        toast.title = `Put back ${plural(result.restoredCount, "item")}`;
      } else {
        toast.style = result.restoredCount ? Toast.Style.Success : Toast.Style.Failure;
        toast.title = `Put back ${result.restoredCount} of ${batch.operationCount}`;
        toast.message =
          result.nextStep ??
          "The remaining items could not be restored. They may be unavailable or conflict with existing files.";
        if (refusedHere(result)) toast.primaryAction = OPEN_MINTS_LOG;
      }
      refresh();
    } catch (undoError) {
      toast.style = Toast.Style.Failure;
      toast.title = "Mint could not put it back";
      toast.message = undoError instanceof Error ? undoError.message : String(undoError);
      if (refusedHere(undoError)) toast.primaryAction = OPEN_MINTS_LOG;
    }
  }

  // Third on the rows that can be put back, so it keeps ⌘R; second on the others, where Raycast shows ⌘↵ instead.
  const refreshKeyed = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );

  return (
    <List
      isLoading={isLoading || undo.isLoading}
      searchBarPlaceholder="Search what Mint did"
      selectedItemId={putBackFirst}
      onSelectionChange={(id) => {
        selections.current += 1;
        if (putBackFirst && id !== putBackFirst) setPutBackFirst(undefined);
      }}
    >
      {failed ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={failed.title}
          description={failed.text}
          actions={<RetryActions onRetry={refresh} />}
        />
      ) : null}
      {!error && !isLoading && rows.length === 0 && batches.length === 0 ? (
        <List.EmptyView icon={Icon.Clock} title="Nothing yet" />
      ) : null}
      {canPutBack.show === "reading" || (!error && isLoading && rows.length === 0) ? (
        <AskingMintRow title="Reading what Mint did…" />
      ) : null}
      {/* Whatever the history read did: VM walk 5 (12-03, F3) lost the section when both failed, since Raycast draws no
          List.EmptyView over the kept rows. When both failed, ↵ Retry reads both. */}
      {canPutBack.show === "failed" ? (
        <List.Section title="Can be put back">
          <List.Item
            id="put-back-failed"
            icon={Icon.Warning}
            title={canPutBack.text}
            actions={<RetryActions onRetry={error ? refresh : undo.revalidate} />}
          />
        </List.Section>
      ) : null}
      {batches.length ? (
        <List.Section title="Can be put back" subtitle={plural(batches.length, "run")}>
          {batches.map((batch) => {
            const kind = undoKind(batch.trigger);
            return (
              <List.Item
                key={batch.id}
                id={`undo:${batch.id}`}
                icon={UNDO_ICONS[kind]}
                title={undoTitle(batch)}
                subtitle={putBackSubtitle(batch)}
                keywords={batch.fileNames}
                accessories={[{ tag: "Can put back" }, { date: new Date(batch.timestamp) }]}
                actions={
                  <ActionPanel>
                    {busy ? null : (
                      <Action title="Put It Back" icon={Icon.ArrowCounterClockwise} onAction={() => putBack(batch)} />
                    )}
                    <Action.ShowInFinder path={batch.folderPath} />
                    <ActionPanel.Section>
                      {refreshKeyed}
                      <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}
      <List.Section
        title={canPutBack.show === "runs" || canPutBack.show === "failed" ? "Everything Mint did" : undefined}
      >
        {rows.map((row, index) => (
          <List.Item
            key={`${row.kind}-${row.date}-${index}`}
            id={`row:${index}`}
            icon={ICONS[row.kind]}
            title={row.title}
            subtitle={row.detail}
            keywords={[TITLES[row.kind], row.automatic ? "Auto Care" : "By hand"]}
            accessories={[
              ...(row.automatic ? [{ tag: "Auto Care" }] : []),
              { date: new Date(row.date), tooltip: TITLES[row.kind] },
            ]}
            actions={
              <ActionPanel>
                <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
