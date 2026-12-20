import fs from "node:fs";
import { useEffect, useRef, useState } from "react";
import {
  Cache,
  Color,
  Icon,
  Image,
  LaunchProps,
  LaunchType,
  MenuBarExtra,
  environment,
  getPreferenceValues,
  launchCommand,
  open,
  showHUD,
  showInFinder,
} from "@raycast/api";
import { errorText } from "./lib/format.js";
import { loadHistory } from "./lib/history.js";
import {
  Job,
  Liveness,
  STOP_GRACE_MS,
  jobLiveness,
  listJobs,
  pauseJob,
  pumpQueue,
  requestStop,
} from "./lib/jobs/client.js";
import { jobEnv, settleOnStart } from "./lib/jobs/env.js";
import { jobsRoot } from "./lib/jobs/files.js";
import { Said, pauseOutcome, resumeOne, resumeOutcome, startNowOutcome } from "./lib/jobs/queue-ops.js";
import {
  JobLists,
  QUEUED_SHOW_AFTER_MS,
  endedSince,
  listJobsForView,
  listedIds,
  listsChanged,
  pauseAllTargets,
  pauseAllText,
  pauseEverything,
  resumeAllText,
  resumeGated,
  resumeInTurn,
} from "./lib/jobs/queue-view.js";
import { stopJobSaying } from "./lib/jobs/use-running-jobs.js";
import { KIND_ICON } from "./lib/kinds.js";
import {
  FIXED_TITLES,
  JobAction,
  LIVENESS_BUDGET_MS,
  MenuJob,
  MenuModel,
  actionGuardKey,
  firstReadPlan,
  hudText,
  menuModel,
  pickRecent,
  recentCandidates,
} from "./lib/menu-bar-model.js";
import { nothingOnDisk } from "./lib/menu-bar-disk.js";
import { markMenuBarActive, refreshMenuBar } from "./lib/menu-bar-refresh.js";

// Menu Bar Downloads (macOS only: Raycast has no menu bar commands on Windows). Raycast runs it about every ten seconds
// in the background, and while the person has its menu open. A background run settles what ended (so a finished
// download reaches Download History with no command open, and a queue whose worker was killed moves again), reads the
// jobs once, renders and is unloaded. With the menu open the rows follow the jobs every second.
//
// It imports no view: it is loaded every ten seconds, and the views pull in the Download form and everything behind it.

/** How long a run reads Recent's files before it shows the menu without them. */
const RECENT_BUDGET_MS = 1500;
/** How many of the newest finished downloads Recent looks at for five whose files are there. */
const RECENT_LOOK_AT = 25;
const POLL_MS = 1000;
/** An action that has not ended after this long says that it is under way; most end before, and say only how. */
const SLOW_ACTION_MS = 1200;
/**
 * How long an action keeps the command loaded (`isLoading`) at most. Raycast unloads a menu bar command once an item
 * was clicked unless it is loading; a pause of a worker that does not answer takes up to STOP_GRACE_MS, a resume a
 * settle first. Past this the action goes on only as long as Raycast keeps the command: what it asked on disk stands.
 */
const ACTION_HOLD_MS = STOP_GRACE_MS + 5000;

type ItemCache = { title?: string; tooltip: string };

const EMPTY_LISTS: JobLists = { running: [], queued: [], paused: [] };
const cache = new Cache({ namespace: "menu-bar" });
const ITEM_KEY = "item";

function preferences(): { hideWhenIdle: boolean; showProgress: boolean } {
  try {
    const prefs = getPreferenceValues<Partial<Preferences.MenuBar>>();
    // A preference Raycast has not stored yet reads as unset: its default then.
    return { hideWhenIdle: prefs.hideWhenIdle === true, showProgress: prefs.showProgress !== false };
  } catch {
    return { hideWhenIdle: false, showProgress: true };
  }
}

/** What the item showed at the end of the last run: shown while this one reads, so the title does not flicker. */
function cachedItem(): ItemCache | undefined {
  try {
    const raw = cache.get(ITEM_KEY);
    return raw ? (JSON.parse(raw) as ItemCache) : undefined;
  } catch {
    return undefined;
  }
}

function rememberItem(item: ItemCache | undefined): void {
  try {
    if (item) cache.set(ITEM_KEY, JSON.stringify(item));
    else cache.remove(ITEM_KEY);
  } catch {
    /* the next run starts from an empty title */
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `work`, or `fallback` when it has not ended within `ms` (it goes on; nothing waits for it). */
function within<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work.catch(() => fallback),
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** The running, waiting and paused jobs as Download History lists them, each liveness given `livenessMs`. */
async function readLists(
  root: string,
  shown: ReadonlySet<string>,
  livenessMs: number = LIVENESS_BUDGET_MS,
): Promise<{ lists: JobLists; hidden: boolean }> {
  const checked = await Promise.all(
    listJobs(root).map(async (job: Job) => ({
      job,
      liveness: await within<Liveness>(jobLiveness(job), livenessMs, "running"),
    })),
  );
  const lists = listJobsForView(checked, { shown });
  // A job queued under a second ago is left out for now (see `listJobsForView`).
  const waiting = checked.filter((c) => c.liveness === "queued").length;
  return { lists, hidden: waiting > lists.queued.length };
}

/** Recent's entries: the newest finished downloads whose files are still there. Only while the menu is open. */
async function readRecent() {
  const candidates = recentCandidates(await loadHistory()).slice(0, RECENT_LOOK_AT);
  const exists = new Map(
    await Promise.all(
      candidates.map(
        async (e) =>
          [
            e.filePath,
            await fs.promises.access(e.filePath).then(
              () => true,
              () => false,
            ),
          ] as const,
      ),
    ),
  );
  return pickRecent(candidates, (p) => exists.get(p));
}

async function hud(text: string): Promise<void> {
  try {
    await showHUD(text);
  } catch {
    /* nowhere else to say it */
  }
}

/**
 * A HUD for an action that may take a while: `pending` only when it has not ended after SLOW_ACTION_MS (a pause of a
 * worker that does not answer takes up to fifteen seconds), then how it ended. Raycast may unload the command once
 * the menu has closed, before a slow action ends: the action is then left to what it already asked on disk, and the
 * HUD has said only what was asked, never a result nobody waited for.
 */
function slowHud(pending: string): (ended: string) => Promise<void> {
  let done = false;
  // The result that comes first is said alone: no "Pausing…" after the pause has answered.
  const timer = setTimeout(() => {
    if (!done) void hud(pending);
  }, SLOW_ACTION_MS);
  return (ended) => {
    done = true;
    clearTimeout(timer);
    return hud(ended);
  };
}

/**
 * Actions under way in this process, by action and job folder (see `actionGuardKey`; "all:…" for the menu's own), so
 * a second click on the same action does not start another. A stop has no key: it always goes through.
 */
const busy = new Set<string>();

async function once(key: string | undefined, work: () => Promise<void>): Promise<void> {
  if (key === undefined) {
    await work().catch(() => undefined);
    return;
  }
  if (busy.has(key)) return;
  busy.add(key);
  try {
    await work();
  } catch {
    /* every action says its own failure; nothing reaches Raycast */
  } finally {
    busy.delete(key);
  }
}

async function say(pending: string, work: Promise<Said>, o: { always?: boolean } = {}): Promise<void> {
  const end = slowHud(pending);
  const said = await work;
  await end(hudText(said, { always: o.always && said.ok }));
}

function runJobAction(job: MenuJob, action: JobAction): Promise<void> {
  const { dir } = job;
  const key = actionGuardKey(action.kind, dir);
  switch (action.kind) {
    case "pause":
      return once(key, async () => {
        // Asked on disk before anything is awaited, so the pause happens even if the command is unloaded at once: a
        // running worker reads it and pauses, a waiting job's worker pauses as it starts, a dead one is paused by the
        // next settle (see `reconcileDeadJob`). `pauseJob` then waits for it, and ends a worker that does not answer.
        try {
          requestStop(dir, "pause");
        } catch {
          /* `pauseJob` asks again */
        }
        await say("Pausing…", pauseOutcome(dir));
      });
    case "resume":
      // A YouTube video's resume is judged first (the settle, the cooldown); any other is resumed at once and settled
      // after (see `resumeOutcome`).
      return once(key, () => say("Resuming…", resumeOutcome(dir), { always: true }));
    case "startNow":
      // Claimed and started at once: its only check before the claim reads markers on disk.
      return once(key, () => say("Starting…", startNowOutcome(dir)));
    case "stop":
    case "cancelWaiting":
    case "stopAndSave":
      // No guard of its own: a Stop goes through while a pause of the same job waits (`stopJobSaying` keeps a second
      // press of the same stop from starting another).
      return once(key, async () => {
        const mode = action.kind === "stopAndSave" ? "finish" : "cancel";
        // Asked on disk at once, as for a pause: a worker ends (or a recording is saved) by itself.
        try {
          requestStop(dir, mode);
        } catch {
          /* `stopJob` asks again */
        }
        await stopJobSaying(dir, mode, async (stopping) => {
          const end = slowHud(stopping);
          return (ended) => void end(hudText(ended));
        });
      });
  }
}

/** Pause All Downloads, as Download History does it: from the jobs folder as it is now (see `pauseEverything`). */
function pauseAll(lists: JobLists): Promise<void> {
  return once("all:pause", async () => {
    // Every download this menu offered to pause is asked first, before anything is awaited (see the single pause).
    for (const { job } of pauseAllTargets(lists)) {
      try {
        requestStop(job.dir, "pause");
      } catch {
        /* `pauseEverything` asks again */
      }
    }
    const end = slowHud("Pausing Downloads…");
    const { paused, failed, tried } = await pauseEverything(jobEnv().jobsRoot, {
      skip: (dir) => busy.has(actionGuardKey("pause", dir) ?? ""),
      pause: (dir) => pauseJob(dir),
    });
    if (tried === 0) await end("Nothing to Pause");
    else await end(hudText(pauseAllText(paused, failed)));
  });
}

/** Resume All Downloads, oldest first: settled once first, each through the resume's own gate. */
function resumeAll(lists: JobLists): Promise<void> {
  return once("all:resume", async () => {
    const targets = lists.paused.filter((j) => !busy.has(actionGuardKey("resume", j.job.dir) ?? ""));
    if (targets.length === 0) return;
    const end = slowHud("Resuming Downloads…");
    const { resumed, refused } = await resumeInTurn(targets, {
      settle: () => settleOnStart(),
      // A job no cooldown judges is resumed before the settle (see the single resume).
      gated: (j) => resumeGated(j.job.spec),
      resumeOne: async (j) => {
        try {
          return await resumeOne(j.job);
        } catch (error) {
          return { title: "Couldn't Resume Download", message: errorText(error) };
        }
      },
    });
    await end(hudText(resumeAllText(resumed, refused), { always: true }));
  });
}

async function openCommandNamed(name: string, title: string, args?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, arguments: args });
  } catch {
    await hud(`Couldn't Open ${title}`);
  }
}

function jobIcon(job: MenuJob): Image.ImageLike {
  switch (job.liveness) {
    case "queued":
      return { source: Icon.Clock, tintColor: Color.SecondaryText };
    case "paused":
      return { source: Icon.Pause, tintColor: job.blocked ? Color.Orange : Color.SecondaryText };
    default:
      return { source: Icon.CircleProgress, tintColor: Color.Blue };
  }
}

const ACTION_ICON: Record<JobAction["kind"], Image.ImageLike> = {
  resume: Icon.Play,
  startNow: Icon.ArrowRightCircle,
  pause: Icon.Pause,
  stop: Icon.Stop,
  cancelWaiting: Icon.XMarkCircle,
  stopAndSave: Icon.SaveDocument,
};

type Shown = { lists: JobLists; model: MenuModel } | { failed: true };

export default function Command(props: LaunchProps) {
  // Settled once per run, from what Raycast said about it.
  const [run] = useState(() => {
    const prefs = preferences();
    const background = environment.launchType === LaunchType.Background;
    const fromRefresh = (props.launchContext as { menuBarRefresh?: boolean } | undefined)?.menuBarRefresh === true;
    // A run of its own (Raycast's interval, or the person) says the command is active; a run another command
    // launched does not, so a deactivated item is never brought back by the other commands (see `refreshMenuBar`).
    if (!fromRefresh) markMenuBarActive();
    let root: string | undefined;
    try {
      root = jobsRoot(environment.supportPath);
    } catch {
      root = undefined;
    }
    // Nothing to settle and nothing to show: a background run renders its answer at once and is unloaded.
    const idle = background && root !== undefined && nothingOnDisk(root);
    return { prefs, background, idle, cached: cachedItem() };
  });

  const idleModel = (): MenuModel => menuModel({ lists: EMPTY_LISTS, recent: [], ...run.prefs });

  const [shown, setShown] = useState<Shown | undefined>(() =>
    run.idle ? { lists: EMPTY_LISTS, model: idleModel() } : undefined,
  );
  const [isLoading, setIsLoading] = useState(!run.idle);
  // Actions under way: the command stays loaded (Raycast unloads a menu bar command after a click unless it is
  // loading) until each has done its work, said how it ended and refreshed the item, or ACTION_HOLD_MS has passed.
  const [working, setWorking] = useState(0);
  const recentRef = useRef<Awaited<ReturnType<typeof readRecent>>>([]);
  const listsRef = useRef<JobLists>(EMPTY_LISTS);
  const lookRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    if (run.idle) {
      rememberItem(idleModel().item);
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Hide When Idle takes the item away only as a run starts: a menu the person has open stays while its last
    // download ends (it would vanish under the pointer), and the next background run hides the item.
    let polling = false;
    const show = (lists: JobLists) => {
      listsRef.current = lists;
      const model = menuModel({
        lists,
        recent: recentRef.current,
        ...run.prefs,
        hideWhenIdle: run.prefs.hideWhenIdle && !polling,
      });
      rememberItem(model.item);
      if (active) setShown({ lists, model });
    };

    // One look at the jobs: moves the queue while one waits (an open menu is one of the things that keeps it moving,
    // as Download History is), and settles what ended since the last look. Not as a viewer: the menu shows no batch's
    // outcome, so a batch whose last download it saw end still gets its notification.
    const look = async () => {
      const env = jobEnv();
      let { lists } = await readLists(env.jobsRoot, listedIds(listsRef.current));
      if (lists.queued.length > 0 && (await pumpQueue(env)).length > 0) {
        ({ lists } = await readLists(env.jobsRoot, listedIds(listsRef.current)));
      }
      if (!active) return;
      const ended = endedSince(listsRef.current, lists);
      if (listsChanged(listsRef.current, lists, "full")) show(lists);
      else listsRef.current = lists;
      if (ended) {
        await settleOnStart();
        recentRef.current = await within(readRecent(), RECENT_BUDGET_MS, recentRef.current);
        if (active) show(listsRef.current);
      }
    };
    lookRef.current = look;

    const poll = async () => {
      try {
        await look();
      } catch {
        /* the last lists stay until a look works */
      } finally {
        if (active) timer = setTimeout(poll, POLL_MS);
      }
    };

    const first = async () => {
      try {
        // A background run has one budget for the whole read and waits for nothing (see `firstReadPlan`).
        const plan = firstReadPlan(run.background);
        const startedAt = Date.now();
        await within(settleOnStart(), plan.settleMs, undefined);
        const root = jobEnv().jobsRoot;
        const read = await readLists(root, new Set(), plan.livenessMs(Date.now() - startedAt));
        let { lists } = read;
        // A job queued a moment ago, which would be listed in a second: waited for once, so the count is not short
        // by it while the menu is open.
        if (read.hidden && plan.waitForJustQueued) {
          await sleep(QUEUED_SHOW_AFTER_MS);
          ({ lists } = await readLists(root, new Set()));
        }
        if (!run.background) recentRef.current = await within(readRecent(), RECENT_BUDGET_MS, []);
        if (active) show(lists);
      } catch {
        if (active) setShown({ failed: true });
      } finally {
        if (active) setIsLoading(false);
      }
      // The menu is open (or the command was run from the root search, which unloads it now): follow the jobs.
      if (active && !run.background) {
        polling = true;
        timer = setTimeout(poll, POLL_MS);
      }
    };
    void first();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  /**
   * One of the menu's own actions, holding the command loaded while it works. After it, this run looks again, and the
   * item is refreshed by a run of its own.
   */
  const act = (work: () => Promise<void>) => () => {
    setWorking((n) => n + 1);
    const done = work()
      .catch(() => undefined)
      .then(() => lookRef.current().catch(() => undefined))
      .then(() => refreshMenuBar({ self: true }));
    void within(done, ACTION_HOLD_MS, undefined).finally(() => setWorking((n) => Math.max(0, n - 1)));
  };

  if (shown && !("failed" in shown) && !shown.model.item) return null;

  const model = shown && !("failed" in shown) ? shown.model : undefined;
  const lists = shown && !("failed" in shown) ? shown.lists : EMPTY_LISTS;
  const item = model?.item ?? run.cached;

  return (
    <MenuBarExtra
      icon={Icon.Download}
      title={item?.title}
      tooltip={item?.tooltip ?? "The Downloader"}
      isLoading={isLoading || working > 0}
    >
      {shown && "failed" in shown && <MenuBarExtra.Item title="Couldn't Read the Downloads" />}
      {model?.sections.map((section) => (
        <MenuBarExtra.Section key={section.title} title={section.title}>
          {section.jobs.map((job) =>
            job.actions.length === 0 ? (
              <MenuBarExtra.Item key={job.key} icon={jobIcon(job)} title={job.title} />
            ) : (
              <MenuBarExtra.Submenu key={job.key} icon={jobIcon(job)} title={job.title}>
                {job.actions.map((action) => (
                  <MenuBarExtra.Item
                    key={action.kind}
                    icon={ACTION_ICON[action.kind]}
                    title={action.title}
                    onAction={act(() => runJobAction(job, action))}
                  />
                ))}
              </MenuBarExtra.Submenu>
            ),
          )}
        </MenuBarExtra.Section>
      ))}
      {model && (model.pauseAll || model.resumeAll) && (
        <MenuBarExtra.Section>
          {model.pauseAll && (
            <MenuBarExtra.Item icon={Icon.Pause} title={FIXED_TITLES.pauseAll} onAction={act(() => pauseAll(lists))} />
          )}
          {model.resumeAll && (
            <MenuBarExtra.Item icon={Icon.Play} title={FIXED_TITLES.resumeAll} onAction={act(() => resumeAll(lists))} />
          )}
        </MenuBarExtra.Section>
      )}
      {model && model.recent.length > 0 && (
        <MenuBarExtra.Section title="Recent">
          {model.recent.map((entry) => (
            <MenuBarExtra.Item
              key={entry.key}
              icon={KIND_ICON[entry.kind]}
              title={entry.title}
              tooltip={entry.filePath}
              onAction={() => void open(entry.filePath).catch(() => hud("Couldn't Open the File"))}
              alternate={
                <MenuBarExtra.Item
                  icon={Icon.Finder}
                  title={entry.title}
                  subtitle="Show in Finder"
                  onAction={() => void showInFinder(entry.filePath).catch(() => hud("Couldn't Show the File"))}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={Icon.Clipboard}
          title={FIXED_TITLES.fastDownload}
          // No link given: Fast Download takes the one in the clipboard (or the browser tab), as when run without one.
          onAction={() => void openCommandNamed("fast-download", "Fast Download", { url: "" })}
        />
        <MenuBarExtra.Item
          icon={Icon.Download}
          title={FIXED_TITLES.download}
          onAction={() => void openCommandNamed("index", "Download")}
        />
        <MenuBarExtra.Item
          icon={Icon.List}
          title={FIXED_TITLES.downloadLinks}
          onAction={() => void openCommandNamed("download-links", "Download Links")}
        />
        <MenuBarExtra.Item
          icon={Icon.Clock}
          title={FIXED_TITLES.history}
          onAction={() => void openCommandNamed("history", "Download History")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
