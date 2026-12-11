import { LocalStorage, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect } from "react";

// Same shape as the phone app's Thought, plus updatedAt and deletedAt so the two can sync one day.
export type Thought = {
  id: string;
  text: string;
  timestamp: number;
  status: "unprocessed" | "task" | "note" | "released";
  type: "text";
  completed?: boolean;
  taskScope?: "today";
  processed_at?: number;
  releasedAt?: number;
  updatedAt: number;
  deletedAt?: number;
};

// Each thought is stored under its own key, so two saves at the same time (say, the widget and the inbox)
// can never overwrite each other's changes.
const PREFIX = "thought:";
const keyFor = (id: string) => `${PREFIX}${id}`;
const STARTER_KEY = "starterAdded";
const LAST_KEY = "lastChange";
const UNDO_WINDOW = 2 * 60 * 1000;

function parseThought(raw: unknown): Thought | undefined {
  if (typeof raw !== "string") return undefined;
  try {
    const t = JSON.parse(raw);
    return t && typeof t.id === "string" && typeof t.text === "string" ? (t as Thought) : undefined;
  } catch {
    // One unreadable entry shouldn't hide the others.
    return undefined;
  }
}

export async function loadThoughts(): Promise<Thought[]> {
  const items = await LocalStorage.allItems();
  return Object.entries(items)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([, value]) => parseThought(value))
    .filter((t): t is Thought => t !== undefined)
    .sort((a, b) => b.timestamp - a.timestamp);
}

async function getThought(id: string): Promise<Thought | undefined> {
  return parseThought(await LocalStorage.getItem<string>(keyFor(id)));
}

async function saveThought(thought: Thought) {
  await LocalStorage.setItem(keyFor(thought.id), JSON.stringify(thought));
}

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

// Starter thoughts, added once when someone first opens the inbox or dumps a thought (never from the widget
// or menu bar, which only display). Processing them is the tutorial.
const STARTERS: { id: string; text: string }[] = [
  {
    id: "starter-dump",
    text: "Quickest way to dump a thought: type “dump” in Raycast, press Tab, type it, press Enter",
  },
  { id: "starter-sort", text: "Press Enter to process this thought: let go, make a task or keep a note" },
  { id: "starter-widget", text: "Add the Thoughts widget: type “Manage Widgets” in Raycast" },
  { id: "starter-hotkey", text: "Tip: give “Dump Thought” a hotkey in Raycast Settings to capture in one keystroke" },
];

export async function addStartersOnce() {
  if (await LocalStorage.getItem<string>(STARTER_KEY)) return;
  await LocalStorage.setItem(STARTER_KEY, "1");
  const now = Date.now();
  for (const [i, { id, text }] of STARTERS.entries()) {
    if (await getThought(id)) continue;
    const at = now - (i + 1) * 1000;
    await saveThought({ id, text, timestamp: at, status: "unprocessed", type: "text", updatedAt: at });
  }
}

export async function addThought(text: string): Promise<Thought> {
  const now = Date.now();
  const thought: Thought = {
    id: newId(),
    text: text.trim(),
    timestamp: now,
    status: "unprocessed",
    type: "text",
    updatedAt: now,
  };
  await saveThought(thought);
  return thought;
}

// Applies a change to one thought and returns how it was before, for Undo.
async function update(id: string, change: (t: Thought) => Partial<Thought>): Promise<Thought | undefined> {
  const before = await getThought(id);
  if (!before) return undefined;
  await saveThought({ ...before, ...change(before), updatedAt: Date.now() });
  return before;
}

async function restore(before: Thought) {
  await saveThought({ ...before, updatedAt: Date.now() });
}

export const letGo = (id: string) =>
  update(id, () => ({ status: "released", releasedAt: Date.now(), processed_at: Date.now() }));
export const makeTask = (id: string) =>
  update(id, () => ({ status: "task", taskScope: "today", completed: false, processed_at: Date.now() }));
export const makeNote = (id: string) => update(id, () => ({ status: "note", processed_at: Date.now() }));
export const toggleDone = (id: string) => update(id, (t) => ({ completed: !t.completed }));
export const editText = (id: string, text: string) => update(id, () => ({ text: text.trim() }));
export const backToInbox = (id: string) =>
  update(id, () => ({ status: "unprocessed", completed: false, releasedAt: undefined }));
export const remove = (id: string) => update(id, () => ({ deletedAt: Date.now() }));

// Removes every finished task and returns them as they were, so the whole clear can be undone.
export async function clearDone(): Promise<Thought[]> {
  const done = (await loadThoughts()).filter((t) => t.status === "task" && t.completed && !t.deletedAt);
  const befores: Thought[] = [];
  for (const t of done) {
    const before = await remove(t.id);
    if (before) befores.push(before);
  }
  return befores;
}

export const live = (ts: Thought[]) => ts.filter((t) => !t.deletedAt);
export const inbox = (ts: Thought[]) => live(ts).filter((t) => t.status === "unprocessed");
export const tasks = (ts: Thought[]) => live(ts).filter((t) => t.status === "task");
export const openTasks = (ts: Thought[]) => tasks(ts).filter((t) => !t.completed);
export const notes = (ts: Thought[]) => live(ts).filter((t) => t.status === "note");
export const letGoThisWeek = (ts: Thought[]) =>
  live(ts).filter((t) => t.status === "released" && (t.releasedAt ?? 0) > Date.now() - 7 * 24 * 3600 * 1000);

export function timeAgo(ts: number) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

// The last change, kept for 2 minutes so it can be undone from the inbox, the widget or the menu bar.
// Either changes to existing thoughts (befores = how they were) or a new thought (addedId).
export type LastChange = { title: string; text: string; at: number; befores?: Thought[]; addedId?: string };

async function remember(change: Omit<LastChange, "at">) {
  await LocalStorage.setItem(LAST_KEY, JSON.stringify({ ...change, at: Date.now() }));
}

async function loadLast(): Promise<LastChange | null> {
  const raw = await LocalStorage.getItem<string>(LAST_KEY);
  if (!raw) return null;
  let last: LastChange;
  try {
    last = JSON.parse(raw) as LastChange;
  } catch {
    return null;
  }
  // Reads never delete: an expired record is just ignored, and the next change overwrites it. Deleting here
  // could remove a newer record another command saved in the meantime.
  return Date.now() - last.at < UNDO_WINDOW ? last : null;
}

// Clears the Undo record only if it is still the one that was undone, never a newer one.
async function forgetLast(at: number) {
  const raw = await LocalStorage.getItem<string>(LAST_KEY);
  if (!raw) return;
  try {
    if ((JSON.parse(raw) as LastChange).at !== at) return;
  } catch {
    // Unreadable record: safe to clear.
  }
  await LocalStorage.removeItem(LAST_KEY);
}

// Adds a thought and remembers it, so a mistaken or duplicate thought can be undone.
export async function addThoughtWithUndo(text: string): Promise<Thought> {
  const thought = await addThought(text);
  await remember({ title: "Added", text: thought.text, addedId: thought.id });
  return thought;
}

// Undoes the last change. Returns false when there is nothing (left) to undo.
async function undoLast(): Promise<boolean> {
  const change = await loadLast();
  if (!change) return false;
  for (const before of change.befores ?? []) await restore(before);
  if (change.addedId) await remove(change.addedId);
  await forgetLast(change.at);
  return true;
}

// Where feedback goes: a toast (inbox and widget actions) or a HUD (menu bar).
type Feedback = { hud?: boolean };

export function useThoughts(options: { addStarters?: boolean } = {}) {
  const { data, isLoading, error, revalidate } = usePromise(
    async (withStarters: boolean) => {
      if (withStarters) await addStartersOnce();
      const [thoughts, last] = await Promise.all([loadThoughts(), loadLast()]);
      return { thoughts, last };
    },
    [options.addStarters ?? false],
  );
  const thoughts = data?.thoughts ?? [];
  const last = data?.last ?? null;

  // Undo is offered for 2 minutes: refresh when that ends, so the offer disappears on time.
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => revalidate(), Math.max(0, last.at + UNDO_WINDOW - Date.now()) + 100);
    return () => clearTimeout(timer);
  }, [last, revalidate]);

  const undo = useCallback(
    async (feedback?: Feedback): Promise<boolean> => {
      let done = false;
      try {
        done = await undoLast();
      } catch (err) {
        await showFailureToast(err, { title: "Couldn't undo" });
        return false;
      }
      await revalidate();
      const message = done ? "Undone" : "Nothing to undo";
      if (feedback?.hud) await showHUD(message);
      else if (done) await showToast({ style: Toast.Style.Success, title: message });
      else await showToast({ style: Toast.Style.Failure, title: message, message: "Undo lasts 2 minutes" });
      return done;
    },
    [revalidate],
  );

  // Runs a change, remembers it for Undo, refreshes, then says it's done. Returns false if it didn't happen.
  const act = useCallback(
    async (
      title: string,
      change: () => Promise<Thought | Thought[] | undefined>,
      feedback?: Feedback,
    ): Promise<boolean> => {
      let befores: Thought[] = [];
      try {
        const result = await change();
        befores = Array.isArray(result) ? result : result ? [result] : [];
        if (befores.length > 0) {
          const text = befores.length === 1 ? befores[0].text : `${befores.length} thoughts`;
          await remember({ title, text, befores });
        }
      } catch (err) {
        await showFailureToast(err, { title: "Couldn't save the change" });
        await revalidate();
        return false;
      }
      await revalidate();
      if (befores.length === 0) {
        await showFailureToast(new Error("It may have been deleted elsewhere."), { title: "Nothing to change" });
        return false;
      }
      if (feedback?.hud) {
        await showHUD(title);
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: `${title} · ⌘Z to undo`,
          primaryAction: { title: "Undo", shortcut: { modifiers: ["cmd"], key: "z" }, onAction: () => undo() },
        });
      }
      return true;
    },
    [revalidate, undo],
  );

  // Adds a thought from inside a view. Returns false if it couldn't be saved (forms then stay open).
  const add = useCallback(
    async (text: string): Promise<boolean> => {
      try {
        await addThoughtWithUndo(text);
      } catch (err) {
        await showFailureToast(err, { title: "Couldn't save your thought" });
        return false;
      }
      await revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: "Added · ⌘Z to undo",
        primaryAction: { title: "Undo", shortcut: { modifiers: ["cmd"], key: "z" }, onAction: () => undo() },
      });
      return true;
    },
    [revalidate, undo],
  );

  return { thoughts, last, isLoading, error, revalidate, act, add, undo };
}
