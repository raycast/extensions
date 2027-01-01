import { Action, ActionPanel, Alert, Color, Icon, Keyboard, List, Toast, confirmAlert, showToast } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { appearanceNow } from "./appearance";
import { AskingMintRow } from "./asking-mint";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { formatCompact, openMint, plural, runMintSurface } from "./mint-cli";

import { AutoCareAction, ownKey } from "./mint-actions";
import { MissingMint } from "./missing-mint";
import { useMintCLI } from "./use-mint-cli";
import { RetryActions } from "./confirm-in-mint";
import { MemoryApp as App, MemoryScan, everyPile, pilePicture, pilesOf } from "./mint-panes";
import { PILE_COLORS } from "./mint-model";
import { PANE_WIDTH, listSVG, markdownImage } from "./mint-visuals";
import { useStrike } from "./use-strike";
import {
  memoryReceipt,
  receiptRow,
  receiptSinceQuit,
  releaseRequest,
  stillOpenLine,
  stillOpenNextStep,
  stillOpenRows,
} from "./memory-receipt";
import type { MemoryReceipt, MemoryRelease } from "./memory-receipt";
import { forgetMemoryQuit, keepMemoryQuit, readMemoryQuit } from "./recent-store";

/** Mint Insights opens it on one app (`app`, its id): that one starts chosen and nothing else. */
type Launch = LaunchProps<{ launchContext?: { app?: string } }>;

export default function Command({ launchContext }: Launch) {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <FreeMemory cli={resolution.path} only={launchContext?.app} />;
}

/**
 * The Memory page in Raycast: every app, in the page's piles (Idle, In use, Ask first), each with its own check, as
 * Mint's window lists them (Yukun, 2026-11-20: "list out the app like we did in app so that user can choose which to
 * quit"). Idle starts chosen, as the page ticks it. ↵ on an app chooses it or not; the first row quits what is chosen
 * (↵ there, ⌘⇧X anywhere). Each app is struck as it quits. The last answer shows at once while Mint looks again;
 * nothing quits until the fresh one is in.
 */
function FreeMemory({ cli, only }: { cli: string; only?: string }) {
  const [run, setRun] = useState<{ ids: string[] } | undefined>();
  const [receipt, setReceipt] = useState<MemoryReceipt | undefined>();
  const [spent, setSpent] = useState<string | undefined>();
  const strike = useStrike();
  const scan = useCachedPromise(
    async (path: string) => runMintSurface<MemoryScan>(path, { action: "memory.scan" }, 60_000),
    [cli],
    { keepPreviousData: true },
  );
  const busy = Boolean(run) || strike.active;
  // A release uses Mint's answer: until it looks again, nothing else acts on it.
  const fresh = !scan.isLoading && !busy && Boolean(scan.data) && spent !== scan.data?.sessionID;
  const piles = everyPile(pilesOf(scan.data));
  const used = scan.data?.usedBytes ?? 0;
  const appearance = appearanceNow();
  const everyApp = piles.flatMap((pile) => pile.apps);

  // What is chosen: Idle, as the page ticks it, on each new answer; the person's own choices stay for apps still there.
  // Opened for one app, only that one, and none when it has quit since.
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const touched = useRef(false);
  const session = scan.data?.sessionID;
  useEffect(() => {
    if (!session) return;
    const ids = new Set(everyApp.filter((app) => app.selectable).map((app) => app.id));
    setChosen((current) =>
      touched.current
        ? new Set([...current].filter((id) => ids.has(id)))
        : new Set(
            only !== undefined
              ? [only].filter((id) => ids.has(id))
              : piles
                  .find((pile) => pile.key === "idle")
                  ?.apps.filter((app) => app.selectable)
                  .map((app) => app.id),
          ),
    );
  }, [session]);
  // A quit sent before the last opening closed: once Mint's fresh look is in, what it gave back (VM walk 8 12-19 L2).
  const [pendingQuit] = useState(() => readMemoryQuit());
  const pendingTold = useRef(false);
  useEffect(() => {
    if (!pendingQuit || pendingTold.current || scan.isLoading || !scan.data || run) return;
    pendingTold.current = true;
    forgetMemoryQuit();
    const since = receiptSinceQuit(pendingQuit, everyApp, Date.now());
    if (since) setReceipt(since);
  }, [pendingQuit, scan.isLoading, scan.data, run]);
  const toggle = (id: string) => {
    touched.current = true;
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const picked = everyApp.filter((app) => chosen.has(app.id) && !strike.struck.has(app.id));
  const pickedBytes = picked.reduce((sum, app) => sum + app.size, 0);

  const lookAgain = () => {
    strike.reset();
    setReceipt(undefined);
    scan.revalidate();
  };

  async function release(apps: App[]) {
    if (!scan.data || apps.length === 0 || busy) return;
    const advanced = apps.some((app) => app.advanced);
    if (advanced) {
      const accepted = await confirmAlert({
        icon: Icon.MemoryChip,
        title: `Quit ${plural(apps.length, "app")}?`,
        message:
          "Each is asked to quit first. What keeps running is forced to quit, and unsaved work there may be lost.",
        primaryAction: { title: "Quit", style: Alert.ActionStyle.Destructive },
      });
      if (!accepted) return;
    }
    const ids = apps.map((app) => app.id);
    setSpent(scan.data.sessionID);
    setRun({ ids });
    strike.begin(ids.length);
    // Kept until the answer is in: Esc unloads this view, and the next opening then says what came back.
    pendingTold.current = true;
    keepMemoryQuit({ at: Date.now(), apps: apps.map((app) => ({ name: app.name, size: app.size })) });
    try {
      // Only the chosen apps are asked to quit (`releaseRequest`).
      const result = await runMintSurface<MemoryRelease>(cli, releaseRequest(scan.data.sessionID, apps, advanced));
      forgetMemoryQuit();
      // Mint answers with names: who quit, who is still open, and what it freed for the apps that quit. A chosen app
      // still open stays chosen, named in the receipt (VM walk 12-03 V-F2), so Look Again and ↵ quit it once it is free.
      const answer = memoryReceipt(apps, result);
      strike.end(answer.quitIDs, () => {
        setRun(undefined);
        setReceipt(answer);
      });
      const problems = [
        stillOpenLine(answer),
        answer.ignored ? `${plural(answer.ignored, "app")} on your Ignore list` : undefined,
      ].filter(Boolean);
      if (problems.length)
        await showToast({
          style: Toast.Style.Failure,
          title: problems.join(" · "),
          message: stillOpenNextStep(answer),
        });
      // The ending also when the window closed while it ran: Raycast shows a toast as a HUD then.
      else if (answer.quit > 0)
        await showToast({
          style: Toast.Style.Success,
          title: `${formatCompact(answer.bytes)} freed · ${plural(answer.quit, "app")} quit`,
        });
    } catch (error) {
      forgetMemoryQuit();
      strike.end([], () => setRun(undefined));
      await showToast({
        style: Toast.Style.Failure,
        title: "Mint could not free memory",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const memoryLine =
    scan.data?.usedBytes && scan.data.totalBytes
      ? `${formatCompact(scan.data.usedBytes)} of ${formatCompact(scan.data.totalBytes)} in use`
      : undefined;
  const idle = piles.find((pile) => pile.key === "idle");
  const canQuit = fresh && picked.length > 0;
  const quitChosen = () => release(picked);
  const quitAction = canQuit ? (
    <Action
      title={`Quit ${plural(picked.length, "App")}`}
      icon={Icon.MemoryChip}
      shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
      onAction={quitChosen}
    />
  ) : null;
  const tail = (before: number) => (
    <ActionPanel.Section>
      {!busy ? (
        <Action
          title="Look Again"
          icon={Icon.ArrowClockwise}
          shortcut={ownKey(before, Keyboard.Shortcut.Common.Refresh)}
          onAction={lookAgain}
        />
      ) : null}
      <AutoCareAction context={{ section: "memory" }} before={before + (busy ? 0 : 1)} />
    </ActionPanel.Section>
  );

  // The first row: what ↵ quits, or what came back.
  const summaryMarkdown = (() => {
    if (run) {
      const quitSoFar = run.ids.filter((id) => strike.struck.has(id)).length;
      const drawn = listSVG({
        appearance,
        value: `${quitSoFar} of ${run.ids.length}`,
        label: "Quitting",
        color: PILE_COLORS.idle,
        rows: everyApp
          .filter((app) => run.ids.includes(app.id))
          .map((app) => ({ title: app.name, value: formatCompact(app.size), struck: strike.struck.has(app.id) })),
      });
      return markdownImage(drawn.svg, PANE_WIDTH, drawn.height);
    }
    if (receipt && !busy) {
      // Every chosen app still running is named, with what to do next when it may be asking something.
      const drawn = listSVG({
        appearance,
        value: formatCompact(receipt.bytes),
        label: `freed · ${plural(receipt.quit, "app")} quit`,
        color: PILE_COLORS.idle,
        rows: stillOpenRows(receipt),
        more: stillOpenNextStep(receipt),
      });
      return markdownImage(drawn.svg, PANE_WIDTH, drawn.height);
    }
    if (picked.length) {
      const drawn = listSVG({
        appearance,
        value: formatCompact(pickedBytes),
        label: `${plural(picked.length, "app")} chosen · each is asked to quit`,
        color: PILE_COLORS.idle,
        rows: picked.map((app) => ({ title: app.name, value: formatCompact(app.size) })),
      });
      return markdownImage(drawn.svg, PANE_WIDTH, drawn.height);
    }
    // Nothing chosen yet: the apps that hold the most memory and can quit, so the pane says where it went instead of
    // an empty "None chosen" (Yukun, 2026-11-22: "精美，engaging").
    const drawn = listSVG({
      appearance,
      value: used ? formatCompact(used) : "None chosen",
      label: used ? "in use · ↵ on an app below chooses it" : "Choose apps below: ↵ on an app chooses it.",
      color: PILE_COLORS.idle,
      rows: everyApp
        .filter((app) => app.selectable && !strike.struck.has(app.id))
        .sort((a, b) => b.size - a.size)
        .slice(0, 6)
        .map((app) => ({ title: app.name, value: formatCompact(app.size) })),
    });
    return markdownImage(drawn.svg, PANE_WIDTH, drawn.height);
  })();

  return (
    <List
      isLoading={scan.isLoading || busy}
      isShowingDetail
      navigationTitle="Free Memory"
      searchBarPlaceholder={
        scan.data
          ? idle?.apps.length
            ? `${formatCompact(idle.bytes)} idle · ${memoryLine ?? ""}`
            : (memoryLine ?? "")
          : "Looking at what is running…"
      }
    >
      {!scan.error && scan.isLoading && !scan.data ? (
        <AskingMintRow title="Mint is looking at what is running…" detail="Measuring each app's memory…" />
      ) : null}
      {scan.error && !scan.data ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Mint could not read memory"
          description={scan.error.message}
          actions={<RetryActions onRetry={scan.revalidate} />}
        />
      ) : null}
      {scan.data?.detailsUnavailable ? (
        <List.EmptyView
          icon={Icon.Lock}
          title="This Mint edition cannot quit other apps"
          description="Open Mint to see your memory."
        />
      ) : null}
      {scan.data && !scan.data.detailsUnavailable && piles.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="Nothing to quit"
          description={memoryLine ? `${memoryLine}. Every app left is part of macOS.` : undefined}
        />
      ) : null}
      {piles.length && !scan.data?.detailsUnavailable ? (
        <List.Section title="Free Memory" subtitle={memoryLine}>
          <List.Item
            id="quit"
            icon={{ source: Icon.MemoryChip, tintColor: PILE_COLORS.idle }}
            title={
              run
                ? "Quitting…"
                : receipt && !busy
                  ? receiptRow(receipt).title
                  : picked.length
                    ? `Quit ${plural(picked.length, "App")}`
                    : "Choose Apps to Quit"
            }
            // Whole in the list column: the names when they fit beside the figure, else their number, each app's
            // own row then saying "Still open" (VM walk 3 12-03 W3-O4: "Still open: Draft N…").
            accessories={
              receipt && !busy && receiptRow(receipt).stillOpen
                ? [{ text: { value: receiptRow(receipt).stillOpen, color: Color.Orange } }]
                : picked.length && !run
                  ? [{ text: `${formatCompact(pickedBytes)} back` }]
                  : undefined
            }
            detail={<List.Item.Detail markdown={summaryMarkdown} />}
            actions={
              <ActionPanel>
                {canQuit ? (
                  <Action title={`Quit ${plural(picked.length, "App")}`} icon={Icon.MemoryChip} onAction={quitChosen} />
                ) : null}
                <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                {tail(canQuit ? 2 : 1)}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {!scan.data?.detailsUnavailable
        ? piles.map((pile) => {
            const left = pile.apps.filter((app) => !strike.struck.has(app.id));
            return (
              <List.Section
                key={pile.key}
                title={pile.title}
                subtitle={pile.apps.length ? formatCompact(left.reduce((sum, app) => sum + app.size, 0)) : "None"}
              >
                {pile.apps.map((app) => {
                  const isChosen = chosen.has(app.id);
                  // Free Disk's words for the same choice (Yukun, 2026-12-03, FM7).
                  const toggleTitle = isChosen ? "Leave Out" : "Choose";
                  const gone = strike.struck.has(app.id);
                  return (
                    <List.Item
                      key={app.id}
                      id={app.id}
                      // The check leads the row, as on Free Disk's review (Yukun, 2026-11-22); an app Mint leaves
                      // running leads with its lock.
                      icon={
                        app.selectable
                          ? {
                              source: gone || isChosen ? Icon.CheckCircle : Icon.Circle,
                              tintColor: gone || isChosen ? pile.color : Color.SecondaryText,
                            }
                          : {
                              value: { source: Icon.Lock, tintColor: Color.SecondaryText },
                              tooltip: "Mint leaves it running",
                            }
                      }
                      title={app.name}
                      subtitle={app.agentKind ? `running ${app.agentKind}` : undefined}
                      accessories={[
                        {
                          text: gone
                            ? "Quit"
                            : receipt && !busy && receipt.stillOpenIDs.includes(app.id)
                              ? { value: "Still open", color: Color.Orange }
                              : formatCompact(app.size),
                        },
                      ]}
                      detail={
                        <List.Item.Detail
                          markdown={pilePicture(pile, piles, used, appearance, {
                            struck: strike.struck,
                            gone: strike.gone,
                          })}
                        />
                      }
                      actions={
                        <ActionPanel>
                          {app.selectable && !gone && !busy ? (
                            <Action
                              title={toggleTitle}
                              icon={isChosen ? Icon.Circle : Icon.CheckCircle}
                              onAction={() => toggle(app.id)}
                            />
                          ) : null}
                          {app.bundlePath ? (
                            <Action.ShowInFinder path={app.bundlePath} />
                          ) : (
                            <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                          )}
                          {quitAction}
                          {tail((app.selectable && !gone && !busy ? 2 : 1) + (canQuit ? 1 : 0))}
                        </ActionPanel>
                      }
                    />
                  );
                })}
              </List.Section>
            );
          })
        : null}
    </List>
  );
}
