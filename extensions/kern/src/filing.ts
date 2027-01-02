// Add Task: the sentence goes to Kern's own filing (the `file` Edge Function the phone and the Mac use),
// and what it returns becomes tasks through the connector. Any space the filing names is where the task goes (31 Oct, one
// space or nothing; docs/ux.md, "Auto-filing", whatever the function's own auto_file says); a task it can't place waits
// unfiled in the app's Recent with a File button.
import { FUNCTIONS, ANON_KEY, KernError, accessToken, call } from "./kern";
import { type Context, captureTitle, dayName, dayOf } from "./model";

interface FiledReminder {
  anchor?: "when" | "deadline" | null;
  offset_minutes?: number | null;
  at?: string | null;
}
interface FiledTask {
  title: string;
  description?: string;
  when?: string | null;
  deadline?: string | null;
  priority?: string | null;
  labels?: string[];
  suggested_space?: string | null;
  suggested_section?: string | null;
  /** The function says to file it straight into suggested_space (30 Oct); absent from an older function's reply. */
  auto_file?: boolean;
  subtasks?: string[];
  reminders?: FiledReminder[];
  rrule?: string | null;
}
interface FilingResult {
  tasks: FiledTask[];
  note?: string | null;
}

export interface Added {
  number?: number;
  title: string;
  when?: string;
  url?: string;
  /** The space it was filed into by itself (auto_file), for the HUD; undefined when it waits unfiled. */
  space?: string;
}
export interface AddResult {
  added: Added[];
  /** Why the words were saved as they were, unfiled. */
  notFiled?: string;
  /** Parts that didn't land (a subtask, a reminder), said in the message instead of lost silently. */
  missed: string[];
}

/** Adding stopped part-way: `added` were made before it failed, so a retry must not make them again; `missed` are parts
 *  of those that didn't land. */
export class PartialAdd extends Error {
  constructor(
    message: string,
    readonly added: Added[],
    readonly missed: string[],
  ) {
    super(message);
  }

  /** For a person: which tasks are in Kern, and what of them isn't. */
  get summary(): string {
    const lost = this.missed.length ? ` (without ${this.missed.join(", ")})` : "";
    return `Added ${this.added.map((a) => `“${a.title}”`).join(", ")}${lost}, then Kern stopped: ${this.message}`;
  }
}

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** What the filing needs to know, as Kern for Mac sends it (capture.ts filingContext). */
function filingContext(ctx: Context, at: Date) {
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const off = -at.getTimezoneOffset();
  const now = `${dayOf(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
  const sections: Record<string, string[]> = {};
  for (const s of ctx.spaces) if (s.sections.length) sections[s.name] = s.sections.map((x) => x.name);
  return {
    today: dayOf(at),
    weekday: at.toLocaleDateString("en-US", { weekday: "long" }),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    dayStart: "09:00",
    spaces: ctx.spaces.map((s) => s.name),
    labels: ctx.labels.map((l) => l.name),
    now,
    ...(Object.keys(sections).length ? { sections } : {}),
  };
}

async function file(text: string, ctx: Context): Promise<FilingResult> {
  const send = async (token: string) =>
    fetch(`${FUNCTIONS}/file`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, apikey: ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ text, context: filingContext(ctx, new Date()) }),
    });
  let res = await send(await accessToken());
  if (res.status === 401) res = await send(await accessToken(true));
  if (res.status === 429) throw new Error("Kern AI has had a lot to write up this hour; try again later");
  if (res.status === 422) throw new Error("Kern AI couldn't write these words up");
  if (!res.ok) throw new Error(`Kern AI didn't answer (${res.status})`);
  const result = (await res.json()) as FilingResult;
  if (!result || !Array.isArray(result.tasks)) throw new Error("Kern AI's answer couldn't be read");
  return result;
}

/** What a person reads once the words are in Kern: where the task went, and every part that didn't land. Add Task's HUD and
 *  Sign in to Kern (adding the words Add Task handed over) say the same. */
export function addedMessage(r: AddResult): string {
  const lost = r.missed.length ? ` (without ${r.missed.join(", ")})` : "";
  if (r.notFiled) return `Saved as typed, no space: ${r.notFiled}${lost}`;
  if (r.added.length !== 1) return `Saved ${r.added.length} tasks${lost}`;
  const first = r.added[0];
  const when = first.when ? ` · ${dayName(first.when, dayOf(new Date()))}` : "";
  return `${first.space ? `Saved to ${first.space}` : "Saved, needs a space"}: ${first.title}${when}${lost}`;
}

/** Files the words and makes the tasks. If only the filing fails, the words are still saved, as the capture;
 *  if Kern can't be reached at all this throws, and the caller keeps the words for the user. */
export async function addTask(text: string): Promise<AddResult> {
  const ctx = await call<Context>("get_context");
  let result: FilingResult | null = null;
  let notFiled: string | undefined;
  try {
    result = await file(text, ctx);
    if (result.tasks.length === 0) notFiled = result.note ?? "Kern AI found no task in these words";
  } catch (e) {
    notFiled = e instanceof Error ? e.message : String(e);
  }

  const tasks: FiledTask[] = result?.tasks.length ? result.tasks : [{ title: captureTitle(text) }];
  const added: Added[] = [];
  const missed: string[] = [];
  let previous: string | null = null;
  for (const f of tasks) {
    try {
      previous = await addOne(f, previous);
    } catch (e) {
      if (added.length) throw new PartialAdd(e instanceof Error ? e.message : String(e), added, missed);
      throw e;
    }
  }
  return { added, notFiled, missed };

  async function addOne(f: FiledTask, previous: string | null): Promise<string> {
    const space = ctx.spaces.find((s) => s.name.toLowerCase() === f.suggested_space?.trim().toLowerCase());
    const section = space?.sections.find((x) => x.name.toLowerCase() === f.suggested_section?.trim().toLowerCase());
    const args: Record<string, unknown> = {
      title: f.title.trim() || captureTitle(text),
      description: (f.description ?? "").trim(),
      raw_source: text,
      labels: (f.labels ?? []).map((l) => l.trim().toLowerCase()).filter(Boolean),
    };
    if (isDay(f.when)) args.when = f.when;
    if (isDay(f.deadline)) args.deadline = f.deadline;
    if (f.priority && ["low", "medium", "high", "urgent"].includes(f.priority)) args.priority = f.priority;
    if (f.rrule?.trim().toUpperCase().startsWith("FREQ=")) args.rrule = f.rrule.trim();
    if (space) {
      args.space_id = space.id;
      if (section) args.section_id = section.id;
    }
    let made: { id: string; number?: number; url?: string };
    try {
      made = await call("create_task", args);
    } catch (e) {
      // only a repeat the server refused is retried without it (any other failure may have saved the task)
      if (!(e instanceof KernError) || !args.rrule) throw e;
      delete args.rrule;
      missed.push("its repeat");
      made = await call("create_task", args);
    }
    added.push({
      number: made.number,
      title: String(args.title),
      when: args.when as string | undefined,
      url: made.url,
      space: space?.name,
    });
    // an unfiled capture lands on top, several in the order they were said; a filed one keeps its place in its space
    if (!args.space_id)
      await call("move_task", { id: made.id, position: previous ? { after: previous } : "top" }).catch(() => undefined);

    for (const step of f.subtasks ?? []) {
      if (!step.trim()) continue;
      await call("create_task", { title: step.trim(), parent_id: made.id }).catch(() =>
        missed.push(`the subtask “${step.trim()}”`),
      );
    }
    for (const r of f.reminders ?? []) {
      const at = r.at ? new Date(r.at) : null;
      if (at && !(at.getTime() > Date.now())) continue; // a moment already past never rings (as on the Mac)
      const reminder = at
        ? { kind: "at_time", fire_at: at.toISOString() }
        : r.anchor && typeof r.offset_minutes === "number"
          ? { kind: "offset", anchor: r.anchor, offset_seconds: r.offset_minutes * 60 }
          : null;
      if (reminder)
        await call("set_reminder", { action: "add", task_id: made.id, ...reminder }).catch(() =>
          missed.push("a reminder"),
        );
    }
    return made.id;
  }
}
