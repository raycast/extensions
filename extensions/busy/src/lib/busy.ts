import { Cache, Toast, environment, open, showHUD, showToast } from "@raycast/api";
import { join } from "path";
import {
  BusyNoAccessError,
  currentAccountId,
  fetchActiveOffice,
  fetchMe,
  fetchMyEntries,
  fetchPlannerDay,
  fetchProjects,
  fetchWorkspaceEntries,
  fetchWorkspaceUsers,
  switchToOffice,
} from "./api";
import {
  type BookingEntry,
  type BookingsFile,
  type DayCapacity,
  type OfficeBookings,
  allOfficesFresh,
  detectOthersHidden,
  forAccount,
  localDate,
  officeBookingsStale,
  putOffice,
  readBookings,
  writeBookings,
} from "./bookings-store";
import { Office, timelineUrl } from "./config";
import { adoptLegacyOffice } from "./legacy-offices";
import { chooseMembership } from "./membership";
import { type UseMarks, pollUntil, runDecision, runRefreshLoop } from "./refresh-loop";
import { ensureOffices, getOffices, officeById, officeByName, syncOffices } from "./offices";
import {
  Database,
  Membership,
  Person,
  getDefaultOffice,
  isAutoHidden,
  loadDatabase,
  mergeOfficeUsers,
  nowIso,
  recordChanges,
  setDefaultOffice,
  stableHash,
  updateDatabase,
} from "./store";

/** Asks Busy which office is active and remembers it for offline use. */
export async function getActiveOffice(): Promise<Office | undefined> {
  const office = await fetchActiveOffice();
  if (office) {
    await updateDatabase((db) => {
      db.lastActiveOffice = office.name;
    });
  }
  return office;
}

/**
 * Switches Busy because you asked to (Switch Busy Workspace, opening a person, Open My Busy
 * Profile). A background refresh running now stops and leaves Busy where you put it.
 */
export async function switchOffice(office: Office): Promise<boolean> {
  markUserSwitched(office.id);
  return switchOfficeQuietly(office);
}

/** Switches Busy for a refresh, which goes back to the default office by itself. */
async function switchOfficeQuietly(office: Office): Promise<boolean> {
  const switched = await switchToOffice(office);
  await updateDatabase((db) => {
    db.lastActiveOffice = office.name;
  });
  return switched;
}

/**
 * The default office, picked on first need when none is saved and you have several:
 * the active office, once, with a toast saying where to change it.
 */
export async function ensureDefaultOffice(activeId?: string): Promise<Office | undefined> {
  const offices = await ensureOffices();
  const db = await loadDatabase();
  const office = getDefaultOffice(db, offices, activeId);
  if (!office || offices.length < 2 || offices.some((o) => o.id === db.defaultOfficeId)) return office;
  // Without the active office the pick is just the first one: use it, but do not save it.
  if (activeId === undefined) return office;

  await updateDatabase((d) => {
    setDefaultOffice(d, office.id);
    d.defaultOfficeNotified = true;
  });
  if (!db.defaultOfficeNotified) {
    await showToast({
      style: Toast.Style.Success,
      title: `Default office set to ${office.name}. Change it in Switch Busy Workspace.`,
    });
  }
  return office;
}

async function applyOfficeUsers(office: Office, offices: Office[]): Promise<number> {
  const users = await fetchWorkspaceUsers(office.id);
  let count = 0;
  await updateDatabase(async (db) => {
    adoptLegacyOffice(
      db,
      office,
      users.map((u) => String(u.id)),
      offices.filter((o) => o.id !== office.id).map((o) => o.name),
      stableHash,
    );
    db.offices[office.name] = mergeOfficeUsers(db.offices[office.name], users);
    db.refreshedAt[office.name] = nowIso();
    db.lastActiveOffice = office.name;
    count = Object.keys(db.offices[office.name]).length;
    await recordChanges(db);
  });
  return count;
}

/**
 * Fetches users of the office that is active right now. Needs no workspace switch,
 * so the search runs it every time it opens to keep that office live. When that office's
 * bookings are missing or older than 2 hours (background refresh is off or failing),
 * it fetches them too, still without switching.
 */
export async function refreshActiveOffice(): Promise<Office | undefined> {
  const office = await fetchActiveOffice();
  if (!office) return undefined;
  syncOffices().catch((error) => console.error("Could not update offices", error));
  await ensureDefaultOffice(office.id);
  await applyOfficeUsers(office, getOffices());
  await refreshActiveBookings(office).catch((error) =>
    console.error(`Could not fetch bookings for ${office.name}`, error),
  );
  return office;
}

/** The membership to open: default office, then the active office, then the first. */
export function preferredMembership(person: Person, db?: Database, activeOfficeId?: string): Membership {
  const offices = getOffices();
  const defaultId = db ? getDefaultOffice(db, offices, activeOfficeId)?.id : undefined;
  const candidates = person.memberships.map((membership) => ({
    membership,
    officeId: membership.officeId,
    active: membership.user.lifecycle === "active",
    hidden: membership.user.hidden || isAutoHidden(membership.name),
    mine: offices.some((o) => o.id === membership.officeId && o.myUserId === membership.userId),
  }));
  return chooseMembership(candidates, defaultId, activeOfficeId).membership;
}

/** Opens a timeline, switching Busy to the membership's office first when needed. */
export async function openMembership(membership: Membership): Promise<void> {
  const office = officeByName(membership.office);
  if (!office) {
    await showToast({ style: Toast.Style.Failure, title: `Office "${membership.office}" was not found in Busy` });
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${membership.name}…` });
  try {
    const switched = await switchOffice(office);
    await open(timelineUrl(office.id, membership.userId));
    toast.hide();
    await showHUD(switched ? `Switched to ${office.name} and opened ${membership.name}` : `Opened ${membership.name}`);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not switch workspace";
    toast.message = String(error instanceof Error ? error.message : error);
    toast.primaryAction = {
      title: "Open Without Switching",
      onAction: () => open(timelineUrl(office.id, membership.userId)),
    };
  }
}

/** "ID / 25602 - Oslo / 2263", the same text the Alfred workflow copied. */
export function idText(membership: Membership): string {
  return `ID / ${membership.userId} - ${membership.office} / ${membership.officeId}`;
}

export function hasData(db: Database): boolean {
  return Object.keys(db.offices).length > 0;
}

/** Shared by all commands and the widget (no namespace), so they see the same keys. */
const state = new Cache();
const LAST_USED_KEY = "lastUsedAt";
const USER_SWITCHED_KEY = "userSwitchedAt";
const USER_TARGET_KEY = "userSwitchedTo";
const LOCK_KEY = "refreshLock";
const EVER_REFRESHED_KEY = "everRefreshed";
const FIRST_REFRESH_ATTEMPT_KEY = "firstRefreshAttemptAt";
const LOCK_STALE_MS = 2 * 60_000;

/** Where today's bookings are saved, next to busy-db.json. */
export function bookingsFile(): string {
  return join(environment.supportPath, "busy-bookings.json");
}

/** Today's saved bookings, when they were fetched with the Busy account you are logged in as. */
export async function readSavedBookings(today: string): Promise<BookingsFile | undefined> {
  return forAccount(readBookings(bookingsFile(), today), await currentAccountId());
}

/** Notes that you are using the extension, so a background refresh waits. */
export function markUsed(): void {
  state.set(LAST_USED_KEY, String(Date.now()));
}

function timestamp(key: string): number | undefined {
  const value = Number(state.get(key));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function lastUsedAt(): number | undefined {
  return timestamp(LAST_USED_KEY);
}

/** Notes that you switched workspace yourself, so a running refresh leaves Busy there. */
function markUserSwitched(officeId: string): void {
  state.set(USER_TARGET_KEY, officeId);
  state.set(USER_SWITCHED_KEY, String(Date.now()));
}

/** Both marks a background refresh watches: any use, and switches you made yourself. */
function useMarks(): UseMarks {
  return { usedAt: lastUsedAt(), switchedAt: timestamp(USER_SWITCHED_KEY) };
}

/** A full refresh has finished at least once with at least one office fetched. */
export function hasEverRefreshed(): boolean {
  return state.get(EVER_REFRESHED_KEY) === "1";
}

/** When the search last started the first full refresh, if ever. */
export function firstRefreshAttemptAt(): number | undefined {
  return timestamp(FIRST_REFRESH_ATTEMPT_KEY);
}

export function markFirstRefreshAttempt(): void {
  state.set(FIRST_REFRESH_ATTEMPT_KEY, String(Date.now()));
}

/** Takes the refresh lock unless another refresh holds it. Returns the token to release it with. */
function takeLock(): string | undefined {
  const held = Number(state.get(LOCK_KEY));
  if (Number.isFinite(held) && Date.now() - held < LOCK_STALE_MS) return undefined;
  const token = String(Date.now());
  state.set(LOCK_KEY, token);
  return token;
}

/** How long a refresh you started waits for one that is running, and how often it looks. */
const LOCK_WAIT_MS = 60_000;
const LOCK_POLL_MS = 1_000;
/** A refresh that finished this recently is not repeated when you ask for another. */
const JUST_REFRESHED_MS = 60_000;

/**
 * Takes the refresh lock, waiting up to a minute for a running refresh (the background
 * one, or the short one the search does for the active office) to let go of it.
 */
function waitForLock(): Promise<string | undefined> {
  return pollUntil(takeLock, {
    intervalMs: LOCK_POLL_MS,
    timeoutMs: LOCK_WAIT_MS,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
  });
}

function releaseLock(token: string): void {
  // Only remove our own lock: a stale one may have been taken over by another refresh.
  if (state.get(LOCK_KEY) === token) state.remove(LOCK_KEY);
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs `fetch`, but answers `fallback` when Busy says you may not see it. */
async function unlessNoAccess<T>(fetch: Promise<T>, fallback: T): Promise<{ value: T; noAccess: boolean }> {
  try {
    return { value: await fetch, noAccess: false };
  } catch (error) {
    if (error instanceof BusyNoAccessError) return { value: fallback, noAccess: true };
    throw error;
  }
}

/** Today's bookings in `office`, which must be the active workspace. */
async function fetchOfficeBookings(
  office: Office,
  today: string,
  canViewOthers: boolean | undefined,
): Promise<OfficeBookings> {
  const [projects, entries, mine, planner] = await Promise.all([
    unlessNoAccess(fetchProjects(office.id), {} as Record<string, string>),
    unlessNoAccess(fetchWorkspaceEntries(office.id, today), [] as BookingEntry[]),
    fetchMyEntries(office.myUserId, today),
    unlessNoAccess(fetchPlannerDay(office.id, today), {} as Record<string, DayCapacity>),
  ]);
  return {
    fetchedAt: nowIso(),
    othersHidden:
      entries.noAccess || planner.noAccess || detectOthersHidden(entries.value, office.myUserId, canViewOthers),
    entries: entries.value,
    mine,
    capacity: planner.value,
    projects: projects.value,
  };
}

/** Today's bookings for the active office, when the saved ones are stale. Never switches workspace. */
async function refreshActiveBookings(office: Office): Promise<void> {
  const today = localDate(new Date());
  if (!officeBookingsStale(await readSavedBookings(today), office.id, Date.now())) return;
  // A full refresh holds the lock while it switches workspaces: leave it to that one.
  const lock = takeLock();
  if (!lock) return;
  try {
    const me = await fetchMe();
    if (me.activeWorkspaceId !== office.id) return;
    const bookings = await fetchOfficeBookings(office, today, me.canViewOthersTimeline);
    // If the workspace changed meanwhile, the answers may not be this office's.
    if ((await fetchMe()).activeWorkspaceId !== office.id) return;
    saveOffice(today, office.id, () => bookings, await currentAccountId());
  } finally {
    releaseLock(lock);
  }
}

function saveOffice(
  today: string,
  officeId: string,
  update: (previous?: OfficeBookings) => OfficeBookings,
  accountId: string | undefined,
) {
  const file = bookingsFile();
  writeBookings(file, putOffice(readBookings(file, today), today, officeId, update, nowIso(), accountId));
}

/**
 * Fetches people and today's bookings from every office. Busy only serves the active
 * workspace, so this switches through them all and ends in your default office, also
 * when something fails. A failing office keeps its earlier bookings, marked with the error.
 */
async function refreshEverything(
  background: boolean,
  onProgress?: (message: string) => void,
): Promise<{ total: number; failed: string[]; upToDate?: boolean }> {
  let lock = takeLock();
  const waited = !lock && !background;
  if (waited) {
    // You asked: wait for the running refresh (stopped by your use, it goes home first).
    onProgress?.("Waiting for the refresh that is running…");
    lock = await waitForLock();
  }
  if (!lock) throw new Error("Busy data is already being refreshed.");
  try {
    if (waited) {
      const ids = getOffices().map((o) => o.id);
      const today = localDate(new Date());
      // The one we waited for fetched everything just now: no need to switch through again.
      if (allOfficesFresh(await readSavedBookings(today), ids, Date.now(), JUST_REFRESHED_MS)) {
        return { total: 0, failed: [], upToDate: true };
      }
    }
    const offices = await syncOffices();
    const account = await currentAccountId();
    const active = await fetchActiveOffice();
    const home = background
      ? getDefaultOffice(await loadDatabase(), offices, active?.id)
      : await ensureDefaultOffice(active?.id);
    const today = localDate(new Date());
    // In the background, you using the extension stops the run before the next office and
    // it goes back to the default office. A workspace switch you made yourself stops any run,
    // also one you started, and Busy is left where you put it.
    const marksAtStart = useMarks();
    const decide = () => runDecision(background, marksAtStart, useMarks());
    let userTookOver = false;

    let total = 0;
    const failed = await runRefreshLoop(offices, home?.id ?? "", {
      shouldStop: decide,
      onStart: (office, index, count) => {
        lock = String(Date.now()); // still alive: a long run must not look stale
        state.set(LOCK_KEY, lock);
        onProgress?.(`${office.name} (${index + 1}/${count})`);
      },
      switchTo: async (office) => {
        await switchOfficeQuietly(office);
        // You switched while this switch was on its way: it may have landed after yours.
        if (decide() === "stopHere") {
          userTookOver = true;
          const yours = officeById(state.get(USER_TARGET_KEY) ?? "");
          if (yours && yours.id !== office.id) await switchOfficeQuietly(yours);
        }
      },
      fetchOffice: async (office) => {
        if (userTookOver) return;
        const me = await fetchMe();
        if (me.activeWorkspaceId !== office.id) throw new Error(`Busy did not switch to ${office.name}.`);
        total += await applyOfficeUsers(office, offices);
        const bookings = await fetchOfficeBookings(office, today, me.canViewOthersTimeline);
        saveOffice(today, office.id, () => bookings, account);
      },
      onError: (office, error) => {
        console.error(`Refresh failed for ${office.name}`, error);
        saveOffice(
          today,
          office.id,
          (previous) => ({
            // Never fetched: no time, so it is not taken for fresh data.
            ...(previous ?? {
              fetchedAt: "",
              othersHidden: false,
              entries: [],
              mine: [],
              capacity: {},
              projects: {},
            }),
            error: errorText(error),
          }),
          account,
        );
      },
    });

    const names = new Set(offices.map((o) => o.name));
    const orphaned = Object.keys((await loadDatabase()).offices).filter((name) => !names.has(name));
    if (orphaned.length) console.warn(`Legacy office keys match no Busy workspace: ${orphaned.join(", ")}`);
    if (offices.length > 0 && failed.length < offices.length) state.set(EVER_REFRESHED_KEY, "1");
    return { total, failed };
  } finally {
    releaseLock(lock);
  }
}

/**
 * Refreshes every office. In the background it stays silent and throws on errors.
 * Started by you, it shows a toast with progress per office and a summary, and does not throw.
 */
export async function refreshAll(opts: {
  onProgress?: (message: string) => void;
  background: boolean;
}): Promise<{ failed: string[]; error?: string }> {
  if (opts.background) return refreshEverything(true, opts.onProgress);

  const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching all offices…" });
  try {
    const { total, failed, upToDate } = await refreshEverything(false, (message) => {
      toast.message = message;
      opts.onProgress?.(message);
    });
    if (upToDate) {
      toast.style = Toast.Style.Success;
      toast.title = "Busy data is up to date";
      toast.message = undefined;
      return { failed };
    }
    toast.style = failed.length ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = failed.length
      ? `Fetched ${total} users, failed for ${failed.join(", ")}`
      : `Fetched ${total} users and today's bookings`;
    toast.message = undefined;
    return { failed };
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Refresh failed";
    toast.message = errorText(error);
    return { failed: [], error: errorText(error) };
  }
}
