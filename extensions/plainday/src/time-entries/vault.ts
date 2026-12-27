// Everything that reads or writes the vault. The time-entry logic is Obsidian PM's `timeReport.js`,
// the class its ⌘T command (Toggle time entry) uses: the extension carries its own copy beside this file,
// synced from obsidian-pm's `main` (`npm run sync-logic`), and builds it in. Its note-editing methods
// don't touch Obsidian, so they run here unchanged, and the vault needs only its daily notes and Daily
// Notes settings. No Raycast APIs in this file: the tests run it in plain Node, with the same copy.
import fs from "node:fs";
import path from "node:path";
import moment from "moment";
import { vaultFolderProblem } from "../vault-folder.ts";
import { setNoteMark } from "./host.ts";
import TimeReport from "./timeReport.js";

// How far back to look for a timer left running in an earlier day's note. ⌘T looks through every
// daily note; the Timer row refreshes every minute, so it reads only the last month.
export const RECENT_DAYS = 31;
// Start times read like "3:00pm", the way ⌘T writes them
const TIME_FORMAT = "h:mma";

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

// settings: the vault folder isn't there or isn't a vault; note: no daily note for today; changed: the note changed under us;
// long: a stop now would make an entry of 12 hours or more; logic: an error from timeReport.js,
// shown as it is
export type ErrorKind = "settings" | "note" | "changed" | "long" | "logic";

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
  clock: () => moment.Moment;
  private report = new TimeReport();

  // root: the vault folder
  constructor(root: string, clock: () => moment.Moment = () => moment()) {
    this.root = root;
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

  // The time-entry logic, with the vault's note mark read again each time. The mark is one for the whole
  // process, so ask for the logic just before using it.
  private logic(): TimeReport {
    setNoteMark(this.noteMark());
    return this.report;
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

  private timersIn(logic: TimeReport, text: string, rel: string, daysAgo: number): Timer[] {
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
  private withoutMarks(logic: TimeReport, line: string): string {
    const { BLOCK_ID, TRAIL_MARK } = TimeReport;
    let rest = line.trimEnd().replace(BLOCK_ID, "").trimEnd();
    for (;;) {
      const end = logic.trailLink(rest) ?? rest.match(TRAIL_MARK);
      if (!end?.index) return rest;
      rest = rest.slice(0, end.index).trimEnd();
    }
  }

  // The task's line: where `tasks()` saw it if it's still there, else the one line with its label
  private findTask(logic: TimeReport, text: string, task: Task): number {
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
