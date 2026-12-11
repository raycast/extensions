import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";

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

const KEY = "thoughts";

const STARTER_KEY = "starterAdded";

// Starter thoughts, added once on first use. Sorting them away is the tutorial.
const STARTERS: { id: string; text: string }[] = [
  {
    id: "starter-dump",
    text: "Quickest way to dump a thought: type “dump” in Raycast, press Tab, type it, press Enter",
  },
  { id: "starter-sort", text: "Press Enter to sort this thought: let go, make a task or keep a note" },
  { id: "starter-widget", text: "Add the Thoughts widget: type “Manage Widgets” in Raycast" },
  { id: "starter-hotkey", text: "Tip: give “Dump Thought” a hotkey in Raycast Settings to capture in one keystroke" },
];

async function readThoughts(): Promise<Thought[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Thought[]) : [];
  } catch {
    // Unreadable storage: start empty instead of failing to open.
    return [];
  }
}

export async function loadThoughts(): Promise<Thought[]> {
  if (await LocalStorage.getItem<string>(STARTER_KEY)) return readThoughts();
  // Mark first, so two parts of the extension starting at once can't both add them.
  await LocalStorage.setItem(STARTER_KEY, "1");
  const thoughts = await readThoughts();
  const now = Date.now();
  const starters: Thought[] = STARTERS.map(({ id, text }, i) => ({
    id,
    text,
    timestamp: now - i * 1000,
    status: "unprocessed",
    type: "text",
    updatedAt: now - i * 1000,
  }));
  const merged = [...thoughts, ...starters.filter((st) => !thoughts.some((t) => t.id === st.id))];
  await saveThoughts(merged);
  return merged;
}

async function saveThoughts(thoughts: Thought[]) {
  await LocalStorage.setItem(KEY, JSON.stringify(thoughts));
}

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export async function addThought(text: string): Promise<Thought> {
  const now = Date.now();
  const thoughts = await loadThoughts();
  const thought: Thought = {
    id: newId(),
    text: text.trim(),
    timestamp: now,
    status: "unprocessed",
    type: "text",
    updatedAt: now,
  };
  thoughts.unshift(thought);
  await saveThoughts(thoughts);
  return thought;
}

// Applies a change to one thought and returns how it was before, for Undo.
async function update(id: string, change: (t: Thought) => Partial<Thought>): Promise<Thought | undefined> {
  const thoughts = await loadThoughts();
  const before = thoughts.find((t) => t.id === id);
  if (!before) return undefined;
  const now = Date.now();
  await saveThoughts(thoughts.map((t) => (t.id === id ? { ...t, ...change(t), updatedAt: now } : t)));
  return before;
}

export async function restore(before: Thought) {
  const thoughts = await loadThoughts();
  await saveThoughts(thoughts.map((t) => (t.id === before.id ? { ...before, updatedAt: Date.now() } : t)));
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

export async function clearDone() {
  const now = Date.now();
  const thoughts = await loadThoughts();
  await saveThoughts(
    thoughts.map((t) =>
      t.status === "task" && t.completed && !t.deletedAt ? { ...t, deletedAt: now, updatedAt: now } : t,
    ),
  );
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
// Either a change to an existing thought (before = how it was) or a new thought (addedId).
export type LastChange = { title: string; text: string; at: number; before?: Thought; addedId?: string };
const LAST_KEY = "lastChange";
const UNDO_WINDOW = 2 * 60 * 1000;

async function remember(change: Omit<LastChange, "at">) {
  await LocalStorage.setItem(LAST_KEY, JSON.stringify({ ...change, at: Date.now() }));
}

// Adds a thought and remembers it, so a mistaken or duplicate thought can be undone.
export async function addThoughtWithUndo(text: string): Promise<Thought> {
  const thought = await addThought(text);
  await remember({ title: "Added", text: thought.text, addedId: thought.id });
  return thought;
}

async function undoChange(change: LastChange) {
  if (change.before) await restore(change.before);
  else if (change.addedId) await remove(change.addedId);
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
  return Date.now() - last.at < UNDO_WINDOW ? last : null;
}

export function useThoughts() {
  const [thoughts, setThoughts] = useState<Thought[] | null>(null);
  const [last, setLast] = useState<LastChange | null>(null);
  const reload = useCallback(async () => {
    setThoughts(await loadThoughts());
    setLast(await loadLast());
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const undo = useCallback(async () => {
    const change = await loadLast();
    if (!change) return;
    await undoChange(change);
    await LocalStorage.removeItem(LAST_KEY);
    await reload();
    try {
      await showToast({ style: Toast.Style.Success, title: "Undone" });
    } catch {
      // No toast here (for example in a widget).
    }
  }, [reload]);

  // Runs a change, remembers it for Undo, refreshes, and says how to undo it.
  const act = useCallback(
    async (title: string, change: () => Promise<Thought | undefined | void>, options?: { silent?: boolean }) => {
      const before = await change();
      if (before) await remember({ title, text: before.text, before });
      await reload();
      if (!before || options?.silent) return;
      try {
        await showToast({
          style: Toast.Style.Success,
          title: `${title} · ⌘Z to undo`,
          primaryAction: { title: "Undo", shortcut: { modifiers: ["cmd"], key: "z" }, onAction: () => undo() },
        });
      } catch {
        // No toast here (for example in a widget); the widget shows its own Undo card.
      }
    },
    [reload, undo],
  );

  const add = useCallback(
    async (text: string) => {
      await addThoughtWithUndo(text);
      await reload();
      try {
        await showToast({
          style: Toast.Style.Success,
          title: "Added · ⌘Z to undo",
          primaryAction: { title: "Undo", shortcut: { modifiers: ["cmd"], key: "z" }, onAction: () => undo() },
        });
      } catch {
        // No toast here.
      }
    },
    [reload, undo],
  );

  return { thoughts: thoughts ?? [], isLoading: thoughts === null, reload, act, add, last, undo };
}
