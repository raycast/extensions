// Everything that reads or writes the vault. The time-entry logic is Obsidian PM's `timeReport.js`,
// the class its ⌘T command (Toggle time entry) uses: the extension carries its own copy in `assets/`,
// synced from obsidian-pm's `main` (`npm run sync-logic`), and loads it with `vm` the way CustomJS and
// obsidian-pm's tests load it. Its note-editing methods don't touch Obsidian, so they run here
// unchanged, and the vault needs only its daily notes and Daily Notes settings. No Raycast APIs in
// this file: the tests run it in plain Node, with the same copy.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import moment from "moment";
import { vaultFolderProblem } from "../vault-folder.ts";

// The copy's file name in the extension's assets folder
export const LOGIC = "timeReport.js";

// timeReport.js as a script for vm. Since obsidian-pm's OBS-271 it's a module: its imports, one per
// line, then `export default class TimeReport`. Each import line becomes a `var` that reads its names
// from the sandbox's globals, on the same line, and `export default` goes. A copy from before is a
// script already, and comes back as it is.
export function scriptOf(source: string): string {
  const lines = source.split("\n");
  const at = lines.findIndex((l) => /^export default class [A-Za-z_$][\w$]*/.test(l));
  if (at < 0) return source;
  return lines
    .map((line, i) => {
      if (i === at) return line.replace(/^export default /, "");
      if (i > at) return line;
      const named = /^import \{([^}]*)\} from "[^"]+";\s*$/.exec(line);
      const all = /^import \* as ([A-Za-z_$][\w$]*) from "[^"]+";\s*$/.exec(line);
      const names = named
        ? named[1]
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean)
        : all
          ? [all[1]]
          : null;
      if (names) return `var ${names.map((n) => `${n} = globalThis.${n}`).join(", ")};`;
      if (/^(import|export)\b/.test(line))
        throw new Error(`timeReport.js:${i + 1}: a line the timer can't read: ${line.trim()}`);
      return line;
    })
    .join("\n");
}

// How far back to look for a timer left running in an earlier day's note. ⌘T looks through every
// daily note; the Timer row refreshes every minute, so it reads only the last month.
export const RECENT_DAYS = 31;
// Start times read like "3:00pm", the way ⌘T writes them
const TIME_FORMAT = "h:mma";

// The TimeReport methods used here (see timeReport.js for what each does)
interface Logic {
  lines(text: string): string[];
  scan(lines: string[]): { visible: string[] };
  classify(line: string): { kind: string; body: string; entry?: string[] };
  openLines(lines: string[]): number[];
  anchorLine(lines: string[], line: number): number;
  itemLabel(line: string): string;
  lineLinks(body: string): { marks: { target: string }[] };
  trailLink(text: string): RegExpMatchArray | null;
  minutes(time: string): number | null;
  taskChoices(lines: string[]): { line: number; label: string }[];
  toggleText(text: string, line: number, now: string, daysAgo?: number, canStart?: boolean): Toggle;
}

interface Toggle {
  action?: "start" | "stop";
  content?: string;
  summary?: string;
  error?: string;
  jump?: { line: number; ch: number };
  pick?: boolean;
  choose?: unknown[];
}

// The patterns on the TimeReport class itself: a block ID that ends a line, and a mark among the links
// that end it
interface Patterns {
  BLOCK_ID: RegExp;
  TRAIL_MARK: RegExp;
}

// A running time entry: `line` is the entry's line in the note at `path` (vault-relative). `task` is
// its task as ⌘T's dropdown shows it; `title` is that without the marks that end the line (⭕, 📝, 🆓);
// `project` is the note its ⭕ or 🗃️ links, by name.
export interface Timer {
  path: string;
  line: number;
  start: string;
  task: string;
  title: string;
  project?: string;
  daysAgo: number;
  minutes: number;
}

// An open task or event in today's note, as ⌘T's dropdown lists it
export interface Task {
  line: number;
  label: string;
}

// settings: the vault folder isn't there or isn't a vault; install: the extension's own copy of
// timeReport.js is missing; note: no daily note for today; changed: the note changed under us;
// long: a stop now would make an entry of 12 hours or more; logic: an error from timeReport.js,
// shown as it is
export type ErrorKind = "settings" | "install" | "note" | "changed" | "long" | "logic";

export class VaultError extends Error {
  kind: ErrorKind;
  timer?: Timer;
  constructor(kind: ErrorKind, message: string, timer?: Timer) {
    super(message);
    this.kind = kind;
    this.timer = timer;
  }
}

// "0:42" for 42 minutes, "1:05" for 65
export function elapsed(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

// The mark on a line's own note link: a new vault's, and the one of a vault whose Plainday settings are
// from before they held one (obsidian-pm's OBS-412)
const DEFAULT_NOTE_MARK = "📝";
const NOTE_MARK_BEFORE = "⋯";

export class Vault {
  root: string;
  logicFile: string;
  clock: () => moment.Moment;
  private loaded?: Logic;
  private mark = DEFAULT_NOTE_MARK;

  // root: the vault folder; logicFile: the extension's copy of timeReport.js
  constructor(root: string, logicFile: string, clock: () => moment.Moment = () => moment()) {
    this.root = root;
    this.logicFile = logicFile;
    this.clock = clock;
  }

  // The vault's Daily Notes settings, as Obsidian PM's Schedule.dailyOpts reads them
  dailyOpts(): { folder: string; format: string } {
    const problem = vaultFolderProblem(this.root);
    if (problem) throw new VaultError("settings", problem);
    let opts: { folder?: string; format?: string } = {};
    try {
      opts = JSON.parse(fs.readFileSync(path.join(this.root, ".obsidian/daily-notes.json"), "utf8"));
    } catch {
      // No Daily Notes settings: Obsidian's defaults
    }
    return { folder: (opts.folder ?? "").replace(/\/$/, ""), format: opts.format || "YYYY-MM-DD" };
  }

  // The extension's timeReport.js, loaded once: the copy changes only with a reinstall, and each
  // command run makes a new Vault. It's a module since obsidian-pm's OBS-271, read here as the
  // script it was before (scriptOf). The sandbox's `plainday` holds only the vault's note mark
  // (noteMark, read again each time), and `customJS`, the name before, nothing, so the class's
  // optional reads of Obsidian PM's other classes (`plainday?.…`) find none here, written with
  // `globalThis.` or without; what it imports from Obsidian (`moment`, `parseYaml`) is undefined
  // too, and it reads the text itself instead.
  logic(): Logic {
    this.mark = this.noteMark();
    if (!this.loaded) {
      let source: string;
      try {
        source = fs.readFileSync(this.logicFile, "utf8");
      } catch {
        throw new VaultError("install", "The extension is missing its timeReport.js: install it again");
      }
      const TimeReport = vm.runInContext(
        scriptOf(source) + "\n;TimeReport",
        vm.createContext({
          plainday: { Settings: { get: () => ({ marks: { note: this.mark } }) } },
          customJS: undefined,
        }),
      );
      this.loaded = new TimeReport() as Logic;
    }
    return this.loaded;
  }

  // The mark the vault's Plainday settings have for a line's own note, by Plainday's rule: a settings
  // file without one is from before it was a setting; with no file, or one that doesn't read, a new
  // vault's
  noteMark(): string {
    let settings: { marks?: { note?: unknown } } | null;
    try {
      settings = JSON.parse(fs.readFileSync(path.join(this.root, ".obsidian/plugins/plainday/data.json"), "utf8"));
    } catch {
      return DEFAULT_NOTE_MARK;
    }
    if (!settings || typeof settings !== "object") return DEFAULT_NOTE_MARK;
    if (!settings.marks || typeof settings.marks !== "object") return NOTE_MARK_BEFORE;
    const { note } = settings.marks;
    return typeof note === "string" && note && !/[\s[\]|]/.test(note) ? note : DEFAULT_NOTE_MARK;
  }

  // Today's daily note, vault-relative
  todayPath(): string {
    return this.notePath(this.clock());
  }

  notePath(day: moment.Moment): string {
    const { folder, format } = this.dailyOpts();
    return `${folder ? folder + "/" : ""}${day.format(format)}.md`;
  }

  // obsidian://open for a note; Obsidian names a vault after its folder
  url(rel: string): string {
    return `obsidian://open?vault=${encodeURIComponent(path.basename(this.root))}&file=${encodeURIComponent(rel)}`;
  }

  // Running timers: today's first, then earlier days' (newest first, the last RECENT_DAYS days)
  timers(): Timer[] {
    const logic = this.logic();
    const out: Timer[] = [];
    for (const { rel, daysAgo } of this.days()) {
      const text = this.read(rel);
      if (text === null) continue;
      // Most notes have no running entry; skip the ones without anything like a start time
      if (daysAgo > 0 && !/\d:\d\d\s?[ap]m\s*[-–—]/i.test(text)) continue;
      out.push(...this.timersIn(logic, text, rel, daysAgo));
    }
    return out;
  }

  running(): Timer | null {
    return this.timers()[0] ?? null;
  }

  // Today's open tasks and events without a running entry. No note for today is an error.
  tasks(): Task[] {
    const rel = this.todayPath();
    const text = this.read(rel);
    if (text === null) throw new VaultError("note", "No daily note for today");
    const logic = this.logic();
    return Array.from(logic.taskChoices(logic.lines(text)), ({ line, label }) => ({ line, label }));
  }

  // Starts a timer on a task in today's note, stopping any running there first, so only one ever
  // runs. The task is found again by its label if lines moved since `tasks()`. Returns what happened.
  start(task: Task): string {
    const logic = this.logic();
    const rel = this.todayPath();
    const now = this.clock().format(TIME_FORMAT);
    let stopped: Timer[] = [];
    this.edit(rel, (text) => {
      stopped = this.timersIn(logic, text, rel, 0);
      for (const timer of stopped) {
        const r = logic.toggleText(text, timer.line, now, 0, true);
        if (r.jump)
          throw new VaultError("long", `${timer.task} has been running since ${timer.start}: type its end time`, timer);
        if (r.action !== "stop" || !r.content) throw new VaultError("logic", r.error ?? `Couldn't stop ${timer.task}`);
        text = r.content;
      }
      // Stops rewrite lines in place, so line numbers still hold
      const line = this.findTask(logic, text, task);
      const r = logic.toggleText(text, line, now, 0, true);
      if (r.action !== "start" || !r.content) throw new VaultError("logic", r.error ?? `Couldn't start ${task.label}`);
      return r.content;
    });
    const was = stopped.map((t) => `${t.task} (${elapsed(t.minutes)})`).join(", ");
    return `Started ${task.label}${was ? ` · stopped ${was}` : ""}`;
  }

  // Stops a running timer. One from an earlier day that would run 12 hours or more is refused
  // (kind "long"), as ⌘T refuses it: its end time gets typed in the note.
  stop(timer: Timer): string {
    const logic = this.logic();
    const now = this.clock().format(TIME_FORMAT);
    let minutes = timer.minutes;
    this.edit(timer.path, (text) => {
      const found = this.timersIn(logic, text, timer.path, timer.daysAgo);
      const current =
        found.find((t) => t.line === timer.line && t.start === timer.start) ??
        found.find((t) => t.start === timer.start && t.task === timer.task);
      if (!current) throw new VaultError("changed", `${timer.task} isn't running any more`);
      minutes = current.minutes;
      const r = logic.toggleText(text, current.line, now, current.daysAgo, current.daysAgo === 0);
      if (r.jump)
        throw new VaultError("long", `${timer.task} has been running since ${timer.start}: type its end time`, current);
      if (r.action !== "stop" || !r.content) throw new VaultError("logic", r.error ?? `Couldn't stop ${timer.task}`);
      return r.content;
    });
    return `Stopped ${timer.task} · ${elapsed(minutes)}`;
  }

  // ---------------------------------------------------------------- helpers

  private timersIn(logic: Logic, text: string, rel: string, daysAgo: number): Timer[] {
    const lines = logic.lines(text);
    const { visible } = logic.scan(lines);
    const now = this.clock();
    const nowMinutes = now.hours() * 60 + now.minutes();
    return logic.openLines(lines).map((line) => {
      const start = logic.classify(visible[line]).entry?.[1] ?? "";
      const anchor = logic.anchorLine(lines, line);
      let minutes = daysAgo * 1440 + nowMinutes - (logic.minutes(start) ?? nowMinutes);
      // In today's note, a start after now ran past midnight
      if (daysAgo === 0 && minutes < 0) minutes += 1440;
      const taskLine = anchor === -1 ? "" : visible[anchor];
      const task = logic.itemLabel(taskLine);
      const mark = logic.lineLinks(logic.classify(taskLine).body).marks[0];
      return {
        path: rel,
        line,
        start,
        task,
        title: logic.itemLabel(this.withoutMarks(logic, taskLine)) || task,
        project: mark?.target.split("/").pop(),
        daysAgo,
        minutes,
      };
    });
  }

  // A line without the links and marks that end it, walked as timeReport.js's lineLinks walks them, so a
  // mark added there comes with the next sync
  private withoutMarks(logic: Logic, line: string): string {
    const { BLOCK_ID, TRAIL_MARK } = logic.constructor as unknown as Patterns;
    let rest = line.trimEnd().replace(BLOCK_ID, "").trimEnd();
    for (;;) {
      const end = logic.trailLink(rest) ?? rest.match(TRAIL_MARK);
      if (!end?.index) return rest;
      rest = rest.slice(0, end.index).trimEnd();
    }
  }

  // The task's line: where `tasks()` saw it if it's still there, else the one line with its label
  private findTask(logic: Logic, text: string, task: Task): number {
    const choices = logic.taskChoices(logic.lines(text));
    if (choices.some((c) => c.line === task.line && c.label === task.label)) return task.line;
    const same = choices.filter((c) => c.label === task.label);
    if (same.length === 1) return same[0].line;
    throw new VaultError("changed", `Couldn't find ${task.label} in today's note any more`);
  }

  // Today's note and the earlier daily notes that exist, newest first
  private days(): { rel: string; daysAgo: number }[] {
    const { folder, format } = this.dailyOpts();
    const today = this.clock().clone().startOf("day");
    const out = [{ rel: this.todayPath(), daysAgo: 0 }];
    let names: string[] = [];
    try {
      names = fs.readdirSync(path.join(this.root, folder));
    } catch {
      return out;
    }
    const earlier = names
      .filter((n) => n.endsWith(".md"))
      .map((n) => ({ n, day: moment(n.slice(0, -3), format, true) }))
      .filter(({ day }) => day.isValid())
      .map(({ n, day }) => ({ rel: `${folder ? folder + "/" : ""}${n}`, daysAgo: today.diff(day, "days") }))
      .filter(({ daysAgo }) => daysAgo >= 1 && daysAgo <= RECENT_DAYS)
      .sort((a, b) => a.daysAgo - b.daysAgo);
    return [...out, ...earlier];
  }

  // A note's text without its byte order mark, or null when it doesn't exist
  private read(rel: string): string | null {
    try {
      return fs.readFileSync(path.join(this.root, rel), "utf8").replace(/^\uFEFF/, "");
    } catch {
      return null;
    }
  }

  // Read, change and write a note. If the note changes between the read and the write (Obsidian
  // saving a keystroke), the change is made again on the new text, once, before giving up.
  private edit(rel: string, change: (text: string) => string) {
    const file = path.join(this.root, rel);
    for (let attempt = 0; attempt < 2; attempt++) {
      let raw: string;
      try {
        raw = fs.readFileSync(file, "utf8");
      } catch {
        throw new VaultError("note", `No note at ${rel}`);
      }
      const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
      const content = change(raw.slice(bom.length));
      if (fs.readFileSync(file, "utf8") !== raw) continue;
      fs.writeFileSync(file, bom + content);
      return;
    }
    throw new VaultError("changed", "The note kept changing; try again");
  }
}
