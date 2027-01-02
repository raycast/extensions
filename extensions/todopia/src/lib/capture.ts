// A capture is one line typed into Quick Add: kept in LocalStorage until todopia has taken it.

/** The longest title todopia takes (the planner's limit): a longer one is cut here rather than refused there. */
export const MAX_TITLE = 500;

export interface Capture {
  /** A random id, the capture's own: never sent, it names the capture's storage key. */
  id: string;
  title: string;
  notes?: string;
  /** When it was typed (ms since the epoch). */
  createdAt: number;
  /**
   * Set (ms) just before the first send that may reach todopia, and kept until todopia answers or the send is proven
   * not to have left this Mac: a capture with it is checked with find_tasks before it is sent again.
   */
  sentAt?: number;
}

/** newCapture trims the line (a title cut to MAX_TITLE characters) and the notes; undefined when the title is blank. */
export function newCapture(title: string, notes: string | undefined, now: number, id: string): Capture | undefined {
  const t = cut(title.trim().replace(/\s+/g, " "), MAX_TITLE);
  if (t === "") return undefined;
  const n = notes?.trim();
  return n ? { id, title: t, notes: n, createdAt: now } : { id, title: t, createdAt: now };
}

/** cut shortens s to at most max characters (code points: an emoji is never split). */
function cut(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max).join("").trimEnd();
}

/** createArgs is the create_tasks call for a capture: one task in the Inbox (no list given). */
export function createArgs(c: Capture): { tasks: { title: string; description?: string }[] } {
  return { tasks: [c.notes ? { title: c.title, description: c.notes } : { title: c.title }] };
}
