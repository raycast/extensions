import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  environment,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import { AskingMintRow } from "./asking-mint";
import { canActOn, scannedAgo } from "./recent-answer";
import { keepRecent, readRecent } from "./recent-store";
import { UndoBatch, refusedHere } from "./mint-panes";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStrike } from "./use-strike";
import { formatCompact, openMint, plural, runMintSurface } from "./mint-cli";
import { adminCount, onlyMintCanUninstall, passwordItems, quitScript, withChosenRows } from "./uninstall-rules";
import { HANDOFF_CHECK_MS, handOffLink, handOffToResume, listedApps, onDisk, settleHandOffs } from "./uninstall-list";

import { MissingMint } from "./missing-mint";
import { useMintCLI } from "./use-mint-cli";
import { RetryActions } from "./confirm-in-mint";
import { usePlanWall } from "./plan-wall";
import { ownKey } from "./mint-actions";
import {
  Remnant,
  UninstallScan as UninstallScanResponse,
  appPicture,
  finishedRows,
  orderedRemnants,
  uninstallPlan,
} from "./mint-panes";

type InstalledApp = {
  id: string;
  name: string;
  path: string;
  bundleIdentifier: string;
};

type AppsResponse = { items: InstalledApp[] };

type UninstallResponse = {
  deletedCount: number;
  failedCount: number;
  freedBytes: number;
  quotaBlockedCount: number;
  safetyBlockedCount: number;
  removedAppBundle: boolean;
  adminAuthorizationRequired?: boolean;
  adminAuthorizationWasCancelled?: boolean;
  failures?: Array<{ path: string; reason: string }>;
  // Mint 1.2.3: the leftovers that need the Mac password are never attempted here; Mint lists them at once,
  // with one sentence and a link that opens Mint's Uninstall page for this app.
  needsMintApp?: string[];
  needsMintMessage?: string;
  openInMint?: string;
};

export default function Command() {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <InstalledApps cli={resolution.path} version={resolution.version.appVersion} />;
}

type Looked = { scan?: UninstallScanResponse; error?: string };
/** The last uninstall, recorded when it starts and completed when Mint answers (`done`). */
type LastRun = { name: string; path: string; done?: boolean; bytes?: number; removedApp?: boolean; count?: number };
const LAST_UNINSTALL = "uninstall:last";
/** How long the last uninstall stays on top of the list. */
const LAST_SHOWN_MS = 30 * 60_000;
type Running = { pid: number; path: string };

const execFileAsync = promisify(execFile);

/**
 * Installed apps on the left; the selected one's bundle and everything it
 * left behind on the right, looked up when it is selected. ↵ uninstalls,
 * whether or not the look has finished (it waits for it), after one
 * question; the files are struck one by one as they go to the Trash. Paths
 * on the Ignore list stay out unless chosen with ⌘↵.
 */
function InstalledApps({ cli, version }: { cli: string; version?: string }) {
  // The app list is drawn at once from the last opening and read again behind it; ↵ always acts on the app's own
  // look (`uninstall.scan`), never on the list.
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (path: string) => runMintSurface<AppsResponse>(path, { action: "apps.list" }, 30_000),
    [cli],
    { keepPreviousData: true },
  );
  // Every app's look ends with this view: closing Uninstall App stops what nobody waits for.
  // (Made in the effect: a development build runs it twice, and an aborted controller would end every later look.)
  const lookEnd = useRef<AbortController>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    lookEnd.current = controller;
    return () => controller.abort();
  }, []);
  const [selected, setSelected] = useState<string | undefined>();
  const [looked, setLooked] = useState<Record<string, Looked>>({});
  // The app went to the Trash but some leftovers stayed. Mint looks at an
  // app through its bundle, so it cannot look at this one again: what stayed
  // is kept on screen with Mint's reason, to open in Finder.
  const [stayed, setStayed] = useState<Record<string, { scan: UninstallScanResponse; reason?: string }>>({});
  const [run, setRun] = useState<{ appID: string; ids: string[]; verb: string } | undefined>();
  const [last, setLast] = useState(() => readRecent<LastRun>(LAST_UNINSTALL));
  // Apps handed to Mint's window (Open in Mint), by bundle path, with when: watched while this opening lasts, so the
  // row goes as soon as Mint removes the app (2026-11-23, Clipbara stayed listed after Mint had removed it).
  const [handed, setHanded] = useState(() => handOffToResume(readRecent<LastRun>(LAST_UNINSTALL), Date.now()));
  // Bumped when a bundle is found gone: the rows are read against the disk again.
  const [checked, setChecked] = useState(0);
  // Bumped after a handed-off app goes: the last uninstall reads Mint's records again.
  const [lastRead, setLastRead] = useState(0);
  const settling = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => settling.current.forEach(clearTimeout), []);
  const pending = useRef<Partial<Record<string, Promise<UninstallScanResponse>>>>({});
  const strike = useStrike();
  const { push, pop } = useNavigation();
  // The plan wall (2026-11-10): where Mint holds an uninstall back for the week's free allowance.
  const wall = usePlanWall(cli);
  const appearance = environment.appearance === "light" ? "light" : "dark";

  const look = (app: InstalledApp): Promise<UninstallScanResponse> => {
    // Looked at in the last 14 minutes, in this opening or an earlier one: Mint still holds that review, so ↵
    // acts on it at once (Yukun, 2026-11-13: the list was there, ↵ waited on "Looking at what … left…").
    const kept = readRecent<UninstallScanResponse>(`uninstall:${app.path}`);
    if (!pending.current[app.id] && canActOn(kept) && kept) {
      setLooked((current) => ({ ...current, [app.id]: { scan: kept.data } }));
      pending.current[app.id] = Promise.resolve(kept.data);
      return pending.current[app.id] as Promise<UninstallScanResponse>;
    }
    const started = (pending.current[app.id] ??= runMintSurface<UninstallScanResponse>(
      cli,
      { action: "uninstall.scan", path: app.path },
      5 * 60_000,
      lookEnd.current?.signal,
    ).then(
      (scan) => {
        keepRecent(`uninstall:${app.path}`, { at: Date.now(), data: scan });
        setLooked((current) => ({ ...current, [app.id]: { scan } }));
        return scan;
      },
      (scanError: unknown) => {
        delete pending.current[app.id];
        const message = scanError instanceof Error ? scanError.message : String(scanError);
        setLooked((current) => ({ ...current, [app.id]: { error: message } }));
        throw scanError;
      },
    ));
    return started;
  };

  // Mint's list, new or kept from the last opening, less every app no longer at its path: an app removed by Mint's
  // window, by Finder or by this command never stays listed.
  const apps = useMemo(() => listedApps(data?.items ?? [], stayed), [data, stayed, checked]);

  useEffect(() => {
    const app = apps.find((item) => item.id === selected);
    // An app whose bundle went is never looked at: Mint looks through the bundle. Its leftovers that stayed keep
    // their row; an app that went since the list was drawn leaves it.
    if (!app || stayed[app.id] || looked[app.id] || app.id in pending.current) return;
    if (!onDisk(app.path)) {
      void gone(app);
      return;
    }
    const timer = setTimeout(() => look(app).catch(() => undefined), 250);
    return () => clearTimeout(timer);
  }, [selected, apps, looked]);

  const forget = (app: { id: string; path: string }) => {
    // Its kept review was used or changed by the run: the next ↵ looks again.
    keepRecent(`uninstall:${app.path}`, { at: 0, data: {} });
    delete pending.current[app.id];
    setLooked((current) => {
      const next = { ...current };
      delete next[app.id];
      return next;
    });
  };

  /** The app is no longer at its path: its row goes, its look is forgotten, and Mint lists the apps again. */
  async function gone(app: InstalledApp) {
    forget(app);
    setChecked((count) => count + 1);
    revalidate();
    // Draft for Yukun (2026-11-23).
    await showToast({
      style: Toast.Style.Success,
      title: `${app.name} is no longer in Applications`,
      message: "The list is up to date.",
    });
  }

  // While an app is with Mint's window: once its bundle goes, the row goes and the last uninstall shows on top, read
  // from Mint's records (twice, since Mint records the run as it ends). One that stays past the watch is looked at anew.
  useEffect(() => {
    if (Object.keys(handed).length === 0) return;
    const timer = setInterval(() => {
      const { gone: removed, stale } = settleHandOffs(handed, Date.now());
      const settled = [...removed, ...stale];
      if (settled.length === 0) return;
      setHanded((current) => {
        const next = { ...current };
        for (const path of settled) delete next[path];
        return next;
      });
      for (const path of settled) forget({ id: data?.items.find((item) => item.path === path)?.id ?? path, path });
      if (removed.length === 0) return;
      setChecked((count) => count + 1);
      revalidate();
      setLast(readRecent<LastRun>(LAST_UNINSTALL));
      for (const delay of [2_000, 6_000]) {
        settling.current.push(setTimeout(() => setLastRead((count) => count + 1), delay));
      }
    }, HANDOFF_CHECK_MS);
    return () => clearInterval(timer);
  }, [handed]);

  async function uninstall(app: InstalledApp, chosen?: Remnant[]) {
    if (run || strike.active) return;
    // Removed since the list was drawn: Mint is never handed an app that is gone.
    if (!onDisk(app.path)) return gone(app);
    let scan = looked[app.id]?.scan;
    if (!scan) {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Looking at what ${app.name} left…` });
      try {
        scan = await look(app);
        await toast.hide();
      } catch (scanError) {
        toast.style = Toast.Style.Failure;
        toast.title = `Mint could not look at ${app.name}`;
        toast.message = scanError instanceof Error ? scanError.message : String(scanError);
        return;
      }
    }
    const items = chosen ?? uninstallPlan(scan).items;
    if (items.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Nothing of ${app.name} can go`,
        message: "Everything Mint found is on your Ignore list. Choose with ⌘↵.",
      });
      return;
    }
    const bytes = items.reduce((sum, item) => sum + Math.max(0, item.sizeBytes), 0);
    const includesApp = items.some((item) => item.category === "app-bundle");
    if (onlyMintCanUninstall(items, version)) {
      const needPassword = Math.max(1, passwordItems(items).length);
      const accepted = await confirmAlert({
        icon: { fileIcon: app.path },
        title: `Uninstall ${app.name} in Mint?`,
        // Mint's own sentence for these items (approved 2026-11-13), before anything is tried rather than after; one
        // item is "it" (VM walk 2 12-03 W2-D2).
        message:
          needPassword === 1
            ? "1 item needs your Mac password. Open Mint to remove it."
            : `${needPassword} items need your Mac password. Open Mint to remove them.`,
        primaryAction: { title: "Open in Mint" },
      });
      if (!accepted) return;
      // Asked again after the question: the app may have gone while it was open.
      const link = handOffLink(app.path);
      if (!link) return gone(app);
      // Recorded as a run not seen to finish: once Mint removes the app, its row goes and the last uninstall shows
      // on top, read from Mint's records, in this opening or the next.
      const handedAt = Date.now();
      keepRecent(LAST_UNINSTALL, { at: handedAt, data: { name: app.name, path: app.path } as LastRun });
      setLast(readRecent<LastRun>(LAST_UNINSTALL));
      setHanded((current) => ({ ...current, [app.path]: handedAt }));
      // Every row the person chose, so Mint's page ticks them, not only its usual Caches and Logs (VM walk 12-03 V-U1).
      await open(
        withChosenRows(
          link,
          scan.bundleIdentifier,
          app.path,
          items.map((item) => item.path),
        ),
      );
      return;
    }
    const running = await runningInside(app.path);
    const accepted = await confirmAlert({
      icon: { fileIcon: app.path },
      title: includesApp ? `Uninstall ${app.name}?` : `Remove ${app.name}'s leftovers?`,
      message: [
        `${formatCompact(bytes)} moves to the Trash, where you can put it back.`,
        running.length ? `${app.name} is running. Mint asks it to quit first.` : undefined,
        adminCount(items, version),
      ]
        .filter(Boolean)
        .join("\n\n"),
      primaryAction: {
        title: running.length ? "Quit and Uninstall" : "Uninstall",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!accepted) return;
    if (!onDisk(app.path)) return gone(app);

    const ids = items.map((item) => item.id);
    if (running.length) {
      setRun({ appID: app.id, ids, verb: `Quitting ${app.name}` });
      const still = await quit(app, running);
      if (still.length) {
        setRun(undefined);
        await showToast({
          style: Toast.Style.Failure,
          title: `${app.name} is still running`,
          // Short enough to show whole beside the action in a 750 pt window (VM walk 8 12-19 cut at "…th…", walk 8b at
          // "Nothi…"). Draft for Yukun.
          message: "Quit it, then try again.",
        });
        return;
      }
    }
    setRun({ appID: app.id, ids, verb: "Moving to the Trash" });
    strike.begin(ids.length);
    // Raycast's window can close during the run (another app took the front); Mint finishes it anyway. The record
    // says what ran, so the next opening shows the result with Put It Back (Yukun, 2026-11-13).
    keepRecent(LAST_UNINSTALL, { at: Date.now(), data: { name: app.name, path: app.path } as LastRun });
    try {
      const result = await runMintSurface<UninstallResponse>(cli, {
        action: "uninstall.execute",
        sessionID: scan.sessionID,
        itemIDs: ids,
        allowAdmin: true,
        confirmed: true,
      });
      // Rows Mint held back for the free allowance are not named, so nothing
      // is struck then; a cancelled password keeps the rows that needed it.
      const finished = new Set(
        result.quotaBlockedCount ? [] : finishedRows(items, result.failedCount ?? 0, result.failures),
      );
      const done = items
        .filter((item) => finished.has(item.id) && !(result.adminAuthorizationWasCancelled && item.requiresAdmin))
        .map((item) => item.id);
      const problems = [
        result.quotaBlockedCount
          ? `${result.quotaBlockedCount} held back by Mint's available free allowance`
          : undefined,
        result.adminAuthorizationWasCancelled ? "the password was cancelled" : undefined,
        result.needsMintMessage,
        (result.failedCount ?? 0) - (result.needsMintApp?.length ?? 0) > 0
          ? `${(result.failedCount ?? 0) - (result.needsMintApp?.length ?? 0)} kept: ${
              result.failures?.find((failure) => !result.needsMintApp?.includes(failure.path))?.reason ??
              "macOS refused"
            }`
          : undefined,
      ].filter(Boolean);
      const kept = scan.items.filter((item) => item.category !== "app-bundle" && !done.includes(item.id));
      strike.end(done, async () => {
        setRun(undefined);
        // An app whose bundle went leaves the list (it is read against the disk again), unless leftovers stayed.
        if (result.removedAppBundle && kept.length === 0) {
          setChecked((count) => count + 1);
        } else if (result.removedAppBundle) {
          setStayed((current) => ({
            ...current,
            [app.id]: { scan: { ...scan, items: kept }, reason: result.failures?.[0]?.reason },
          }));
        }
        // An app still installed is looked at again at once (the lookup
        // runs when its scan is forgotten).
        forget(app);
        keepRecent(LAST_UNINSTALL, {
          at: Date.now(),
          data: {
            name: app.name,
            path: app.path,
            done: true,
            bytes: result.freedBytes,
            removedApp: result.removedAppBundle,
            count: result.deletedCount,
          } as LastRun,
        });
        setLast(readRecent<LastRun>(LAST_UNINSTALL));
        await showToast({
          style: problems.length && !result.deletedCount ? Toast.Style.Failure : Toast.Style.Success,
          title: result.removedAppBundle
            ? `${app.name} moved to the Trash · ${formatCompact(result.freedBytes)}`
            : result.deletedCount
              ? `${plural(result.deletedCount, "item")} moved to the Trash`
              : `${app.name} was not removed`,
          message: problems.length ? problems.join(" · ") : undefined,
          primaryAction: result.openInMint
            ? { title: "Open in Mint", onAction: () => open(result.openInMint as string) }
            : undefined,
        });
        if (result.quotaBlockedCount) wall.held(bytes);
      });
    } catch (executeError) {
      strike.end([], () => setRun(undefined));
      if (await wall.refused(bytes)) return;
      await showToast({
        style: Toast.Style.Failure,
        title: `Mint could not uninstall ${app.name}`,
        message: executeError instanceof Error ? executeError.message : String(executeError),
      });
    }
  }

  const busy = Boolean(run) || strike.active;

  return (
    <List
      isLoading={isLoading || busy}
      isShowingDetail={apps.length > 0}
      navigationTitle="Uninstall App"
      searchBarPlaceholder="Search installed apps"
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      {error ? (
        <List.EmptyView
          title="Mint could not list your apps"
          description={error.message}
          icon={Icon.Warning}
          actions={<RetryActions onRetry={revalidate} />}
        />
      ) : null}
      {!error && isLoading && !data ? <AskingMintRow title="Mint is listing your apps…" /> : null}
      {last && Date.now() - last.at < LAST_SHOWN_MS ? (
        <LastUninstall
          // Read again from Mint's records after a handed-off app goes.
          key={`${last.at}:${lastRead}`}
          cli={cli}
          last={last}
          onDone={() => {
            keepRecent(LAST_UNINSTALL, { at: 0, data: last.data });
            setLast(undefined);
            revalidate();
          }}
        />
      ) : null}
      {apps.map((app) => {
        const left = stayed[app.id];
        if (left) {
          const bytes = left.scan.items.reduce((sum, item) => sum + Math.max(0, item.sizeBytes), 0);
          return (
            <List.Item
              key={app.id}
              id={app.id}
              icon={Icon.Trash}
              title={app.name}
              accessories={[{ text: `${plural(left.scan.items.length, "leftover")} stayed` }]}
              detail={
                <List.Item.Detail
                  markdown={appPicture(left.scan, appearance, {
                    receipt: { bytes, text: left.reason ? `stayed · ${left.reason}` : "stayed after the app went" },
                  })}
                />
              }
              actions={
                <ActionPanel>
                  {left.scan.items[0] ? <Action.ShowInFinder path={left.scan.items[0].path} /> : null}
                  <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                </ActionPanel>
              }
            />
          );
        }
        const result = looked[app.id];
        const scan = result?.scan;
        const plan = scan ? uninstallPlan(scan) : undefined;
        const here = run?.appID === app.id ? run : undefined;
        // How many actions come before Show in Finder (`ownKey`).
        const offered = (!busy ? 1 : 0) + (scan && !busy ? 1 : 0);
        return (
          <List.Item
            key={app.id}
            id={app.id}
            icon={{ fileIcon: app.path }}
            title={app.name}
            accessories={here ? [{ text: here.verb }] : plan ? [{ text: formatCompact(plan.bytes) }] : []}
            detail={
              <List.Item.Detail
                isLoading={!result}
                markdown={
                  result?.error
                    ? `Mint could not look at ${app.name}.\n\n${result.error}`
                    : scan
                      ? appPicture(scan, appearance, {
                          struck: strike.struck,
                          gone: strike.gone,
                          running: here
                            ? `${here.verb} · ${here.ids.filter((id) => strike.struck.has(id)).length} of ${here.ids.length}`
                            : undefined,
                        })
                      : `Finding everything ${app.name} left behind…`
                }
              />
            }
            actions={
              <ActionPanel>
                {!busy ? (
                  <Action
                    title={
                      scan && onlyMintCanUninstall(uninstallPlan(scan).items, version)
                        ? `Uninstall ${app.name} in Mint`
                        : `Uninstall ${app.name}`
                    }
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => uninstall(app)}
                  />
                ) : null}
                {scan && !busy ? (
                  <Action
                    title="Choose What to Remove"
                    icon={Icon.List}
                    onAction={() =>
                      push(
                        <UninstallReview
                          app={app}
                          scan={scan}
                          onRemove={(items) => {
                            pop();
                            return uninstall(app, items);
                          }}
                        />,
                      )
                    }
                  />
                ) : null}
                <Action.ShowInFinder
                  path={app.path}
                  shortcut={ownKey(offered, { modifiers: ["cmd", "shift"], key: "f" })}
                />
                <ActionPanel.Section>
                  <Action
                    title="Look Again"
                    icon={Icon.ArrowClockwise}
                    shortcut={ownKey(offered + 1, Keyboard.Shortcut.Common.Refresh)}
                    onAction={() => {
                      forget(app);
                      revalidate();
                    }}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

/** Whether `pid` still runs a program from inside the bundle. */
async function stillInside(pid: number, bundlePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("/bin/ps", ["-p", String(pid), "-o", "comm="]);
    return stdout.trim().startsWith(`${bundlePath}/`);
  } catch {
    return false;
  }
}

/**
 * Every process running from inside the app's bundle, the app and its
 * helpers, from `ps`: asking never starts anything.
 */
async function runningInside(bundlePath: string): Promise<Running[]> {
  try {
    const { stdout } = await execFileAsync("/bin/ps", ["-axo", "pid=,comm="], { maxBuffer: 8 * 1024 * 1024 });
    const prefix = `${bundlePath}/`;
    return stdout
      .split("\n")
      .map((line) => line.trim().match(/^(\d+)\s+(.+)$/))
      .filter((match): match is RegExpMatchArray => Boolean(match))
      .map((match) => ({ pid: Number(match[1]), path: match[2] }))
      .filter((process) => process.path.startsWith(prefix));
  } catch {
    return [];
  }
}

/**
 * Asks the app to quit the way the Dock does (it may ask to save), waits,
 * then ends any helper left running inside its bundle. Answers what is still
 * running; the uninstall waits for nothing to be.
 */
async function quit(app: InstalledApp, running: Running[]): Promise<Running[]> {
  const wait = async (milliseconds: number) => {
    for (let waited = 0; waited < milliseconds; waited += 250) {
      if ((await runningInside(app.path)).length === 0) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  };
  const main = `${app.path}/Contents/MacOS/`;
  const script = quitScript(app.bundleIdentifier);
  if (running.some((process) => process.path.startsWith(main)) && script) {
    // It is running, so this addresses it and never launches it.
    await execFileAsync("/usr/bin/osascript", ["-e", script], { timeout: 10_000 }).catch(() => undefined);
    await wait(10_000);
  }
  // The app said no (a document to save, a cancel): its helpers are its
  // windows' own processes, so they are left alone too.
  const left = await runningInside(app.path);
  if (left.some((process) => process.path.startsWith(main))) return left;
  for (const helper of left) {
    // Asked again right before the signal: a helper that exited in between
    // may have left its PID to some other program.
    if (!(await stillInside(helper.pid, app.path))) continue;
    try {
      process.kill(helper.pid, "SIGTERM");
    } catch {
      // Already gone, or not ours.
    }
  }
  await wait(3_000);
  return runningInside(app.path);
}

function UninstallReview({
  app,
  scan,
  onRemove,
}: {
  app: InstalledApp;
  scan: UninstallScanResponse;
  onRemove: (items: Remnant[]) => Promise<void>;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set(uninstallPlan(scan).items.map((item) => item.id)));
  const picked = scan.items.filter((item) => chosen.has(item.id) && item.selectable);
  const pickedBytes = picked.reduce((sum, item) => sum + item.sizeBytes, 0);
  const toggle = (item: Remnant) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  const ordered = orderedRemnants(scan);
  return (
    <List
      navigationTitle={picked.length ? `${formatCompact(pickedBytes)} chosen` : app.name}
      searchBarPlaceholder={`Search ${app.name}'s files`}
    >
      {ordered.map((item) => {
        const isChosen = chosen.has(item.id);
        return (
          <List.Item
            key={item.id}
            icon={item.category === "app-bundle" ? { fileIcon: app.path } : { fileIcon: item.path }}
            title={item.category === "app-bundle" ? app.name : item.label}
            subtitle={item.categoryTitle}
            accessories={[
              { text: formatCompact(item.sizeBytes) },
              item.selectable
                ? {
                    icon: {
                      source: isChosen ? Icon.CheckCircle : Icon.Circle,
                      tintColor: isChosen ? Color.PrimaryText : Color.SecondaryText,
                    },
                  }
                : { icon: Icon.Lock, tooltip: "On your Ignore list" },
            ]}
            actions={
              <ActionPanel>
                {item.selectable ? (
                  <Action
                    title={isChosen ? "Deselect" : "Choose"}
                    icon={isChosen ? Icon.Circle : Icon.CheckCircle}
                    onAction={() => toggle(item)}
                  />
                ) : null}
                <Action.ShowInFinder path={item.path} />
                {item.selectable && picked.length ? (
                  <Action
                    title="Move Chosen to Trash"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => onRemove(picked)}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

/**
 * The last uninstall, on top of the list the next time the command opens: what went to the Trash, with Put It
 * Back. A run Raycast did not see finish (its window closed) is read from Mint's own undo records: the newest
 * uninstall batch for that app since the run started. Nothing is shown for a run that moved nothing.
 */
function LastUninstall({
  cli,
  last,
  onDone,
}: {
  cli: string;
  last: { at: number; data: LastRun };
  onDone: () => void;
}) {
  const batch = usePromise(
    async (path: string) => {
      const listed = await runMintSurface<{ items: UndoBatch[] }>(path, { action: "undo.list" }, 30_000);
      const appFile = `${last.data.name}.app`;
      return listed.items
        .filter((item) => item.trigger === "uninstall" && Date.parse(item.timestamp) >= last.at - 5_000)
        .find(
          (item) => item.fileNames.includes(appFile) || item.fileNames.some((name) => name.includes(last.data.name)),
        );
    },
    [cli],
  );
  const found = batch.data;
  // A run Raycast did not see finish counts only once Mint's records show its batch; one that finished and moved
  // nothing is not shown either.
  if (!found && !last.data.done) return null;
  if (!found && !last.data.removedApp && !last.data.count) return null;
  // The run's own figure when Raycast saw it finish (`freedBytes`: what moved, the size the question named). Never the
  // undo batch's `totalBytes`: Mint journals an uninstalled app by its folder's own entry, 96 B for Rectangle.app, not
  // by what it held (VM walk 2 12-03 W2-D1). A run not seen to finish shows no size.
  const bytes = last.data.done ? (last.data.bytes ?? 0) : 0;
  // Yukun approved 2026-11-13 ("Apply all 18"): "‹App› uninstalled · ‹size› back".
  const title =
    bytes > 0 ? `${last.data.name} uninstalled · ${formatCompact(bytes)} back` : `${last.data.name} uninstalled`;
  async function putBack() {
    if (!found) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Putting it back…" });
    try {
      const result = await runMintSurface<{
        restoredCount: number;
        failedCount?: number;
        failures?: Array<{ why?: string }>;
        nextStep?: string;
      }>(cli, {
        action: "undo.execute",
        batchID: found.id,
        confirmed: true,
      });
      toast.style = result.restoredCount ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = result.restoredCount ? `${last.data.name} is back` : "Mint could not put it back";
      // Part of it stayed in the Trash: Mint's own sentence, and Open Mint when its Log can finish it.
      if (result.failedCount) toast.message = result.nextStep;
      if (refusedHere(result)) toast.primaryAction = { title: "Open Mint", onAction: () => openMint() };
      if (result.restoredCount) onDone();
    } catch (undoError) {
      toast.style = Toast.Style.Failure;
      toast.title = "Mint could not put it back";
      toast.message = undoError instanceof Error ? undoError.message : String(undoError);
      if (refusedHere(undoError)) toast.primaryAction = { title: "Open Mint", onAction: () => openMint() };
    }
  }
  return (
    <List.Section title="Last uninstall">
      <List.Item
        id="last-uninstall"
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title={title}
        accessories={[{ text: scannedAgo(last.at) }]}
        detail={
          <List.Item.Detail
            isLoading={batch.isLoading}
            markdown={`## ${title}\n\n${found ? "Changed your mind? ↵ puts it back." : "Mint History lists what can be put back."}`}
          />
        }
        actions={
          <ActionPanel>
            {found ? <Action title="Put It Back" icon={Icon.ArrowCounterClockwise} onAction={putBack} /> : null}
            <Action title="Dismiss" icon={Icon.XMarkCircle} onAction={onDone} />
          </ActionPanel>
        }
      />
    </List.Section>
  );
}
