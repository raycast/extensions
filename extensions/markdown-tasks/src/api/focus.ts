import { getPreferenceValues, LocalStorage, open } from "@raycast/api";
import { MarkdownTask, withoutStatusTags } from "./tasks.service";

const DEFAULT_LENGTHS = [25, 50, 90];
const MAX_MINUTES = 24 * 60;

/**
 * Session lengths offered when starting Raycast Focus from a task, from the Focus Lengths preference
 * ("25, 50, 90") in the order written. No minutes means No Limit, always last. Entries that aren't
 * whole minutes up to 24 hours are skipped; with none left, the defaults are used.
 */
export function focusDurations(
  lengths = getPreferenceValues<Preferences>().focusLengths
): { title: string; minutes?: number }[] {
  const parsed = (lengths ?? "")
    .split(",")
    .map((l) => l.trim())
    .filter((l) => /^\d+$/.test(l))
    .map(Number)
    .filter((n) => n > 0 && n <= MAX_MINUTES);
  const minutes = parsed.length ? [...new Set(parsed)] : DEFAULT_LENGTHS;
  return [...minutes.map((n) => ({ title: n === 1 ? "1 Minute" : `${n} Minutes`, minutes: n })), { title: "No Limit" }];
}

/** Shown when a task was closed but its Focus session couldn't be ended. */
export const FOCUS_STILL_RUNNING = "Task closed, but couldn't end Focus";

const STARTED_KEY = "focus-started";
// Focus caps sessions at 24 hours, so an open-ended one can't outlive that.
const MAX_SESSION_MS = MAX_MINUTES * 60 * 1000;

interface StartedFocus {
  relativePath: string;
  title: string;
  /** Epoch ms after which the session has ended on its own */
  until: number;
}

/** Raycast Focus deeplink for a block-mode session with the task as its goal. Duration is in seconds. */
export function focusStartUrl(goal: string, minutes?: number, categories = ""): string {
  const params = [`goal=${encodeURIComponent(goal)}`];
  const cats = categories
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cats.length) params.push(`categories=${cats.map(encodeURIComponent).join(",")}`);
  if (minutes) params.push(`duration=${minutes * 60}`);
  params.push("mode=block");
  return `raycast://focus/start?${params.join("&")}`;
}

function sameTask(started: StartedFocus, task: Pick<MarkdownTask, "relativePath" | "title">): boolean {
  return started.relativePath === task.relativePath && started.title === withoutStatusTags(task.title);
}

/** Starts a Focus session for the task and remembers it, so completing the task can end that session. */
export async function startFocus(task: Pick<MarkdownTask, "relativePath" | "title">, minutes?: number) {
  const { focusCategories } = getPreferenceValues<Preferences>();
  const title = withoutStatusTags(task.title);
  await open(focusStartUrl(title, minutes, focusCategories ?? ""));
  const started: StartedFocus = {
    relativePath: task.relativePath,
    title,
    until: Date.now() + (minutes ? minutes * 60 * 1000 : MAX_SESSION_MS),
  };
  await LocalStorage.setItem(STARTED_KEY, JSON.stringify(started));
}

/**
 * Completes the Focus session when it was started from this task and may still be running.
 * Focus state can't be read, so a session started anywhere else is never touched.
 */
export async function completeFocusFor(task: Pick<MarkdownTask, "relativePath" | "title" | "doing">) {
  if (!task.doing) return;
  const raw = await LocalStorage.getItem<string>(STARTED_KEY);
  if (!raw) return;
  let started: StartedFocus;
  try {
    started = JSON.parse(raw);
  } catch {
    await LocalStorage.removeItem(STARTED_KEY);
    return;
  }
  if (!sameTask(started, task)) return;
  await LocalStorage.removeItem(STARTED_KEY);
  if (Date.now() < started.until) await open("raycast://focus/complete");
}
