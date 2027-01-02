import { isRecord, isStringArray, miseJson, MiseOutputError } from "./exec";
import type { MiseLocation } from "./locate";
import { runTask, type MiseOperation } from "./operations";
import { atLeast } from "./version";

// `run` is empty for a file task, whose script is `file`. Older releases may omit both.
// `tags` is set only when the task has some; mise added them in 2026.11.2, and older releases refuse
// a config that uses them, so they only ever come from a mise that can run `mise run --tag`.
export type Task = {
  name: string;
  description: string;
  aliases: string[];
  source: string;
  dir: string;
  run: string[];
  file?: string;
  tags?: string[];
  // The config environments (`ci,test`) whose files give the task its env, vars and tools, from
  // `mise_env`. mise added it in 2026.12.17 (jdx/mise#17378).
  miseEnv?: string;
  // Tasks mise runs before (depends) and after (depends_post) this one.
  depends?: string[];
  // Set when a run step is a table rather than a script: { task = "x" }, { tasks = [...] }, or from
  // mise 2026.12.0 { parallel = [...] } (jdx/mise#16279). `run` shows each as one line, which the
  // one-command edit field can't write back.
  structuredRun?: true;
  // From `tasks ls --json` on mise 2026.11.7 and later (see TASK_LS_HISTORY_SINCE).
  history?: TaskRunSummary;
};

export function parseTasks(raw: unknown): Task[] {
  if (!Array.isArray(raw)) throw new MiseOutputError("mise tasks ls: expected an array", JSON.stringify(raw));
  return raw.map((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry.name !== "string" ||
      typeof entry.description !== "string" ||
      !isStringArray(entry.aliases) ||
      typeof entry.source !== "string" ||
      typeof entry.dir !== "string"
    ) {
      throw new MiseOutputError("mise tasks ls: task is malformed", JSON.stringify(entry));
    }
    const task: Task = {
      name: entry.name,
      description: entry.description,
      aliases: entry.aliases,
      source: entry.source,
      dir: entry.dir,
      run: Array.isArray(entry.run) ? entry.run.flatMap(describeRunStep) : [],
    };
    if (Array.isArray(entry.run) && entry.run.some((step) => typeof step !== "string")) task.structuredRun = true;
    // History only adds to the row, so a summary this extension can't read is left off.
    const history = isRecord(entry.history) ? readRunSummary(entry.history) : undefined;
    if (history) task.history = history;
    if (typeof entry.file === "string") task.file = entry.file;
    if (isStringArray(entry.tags) && entry.tags.length > 0) task.tags = entry.tags;
    // mise prints the value as written, and one with only commas or spaces selects nothing.
    if (typeof entry.mise_env === "string" && /[^,\s]/.test(entry.mise_env)) task.miseEnv = entry.mise_env;
    const depends = [entry.depends, entry.depends_post].flatMap((list) =>
      Array.isArray(list) ? list.map(describeDependency) : [],
    );
    if (depends.length > 0) task.depends = depends;
    return task;
  });
}

function describeRunStep(step: unknown): string[] {
  if (typeof step === "string") return [step];
  if (!isRecord(step)) return [];
  if (isStringArray(step.parallel)) return [`in parallel: ${step.parallel.join(" · ")}`];
  if (isStringArray(step.tasks)) return [`tasks in parallel: ${step.tasks.join(" · ")}`];
  if (typeof step.task === "string") return [`task: ${step.task}`];
  return [JSON.stringify(step)];
}

// mise reports a dependency as a name ("lint"), a name with arguments (["build", "--release"]), or,
// from 2026.11.9, a tag selector ({ "tag": ["ci"] }).
function describeDependency(dep: unknown): string {
  if (typeof dep === "string") return dep;
  if (isStringArray(dep)) return dep.join(" ");
  if (isRecord(dep) && isStringArray(dep.tag)) return `tasks tagged ${dep.tag.join(", ")}`;
  return JSON.stringify(dep);
}

// -g keeps a project config under ~ (such as ~/mise.toml) out of the global task list.
export function listTasks(location: MiseLocation): Promise<Task[]> {
  return miseJson(location, ["tasks", "ls", "-g"], parseTasks);
}

// One line per task from `mise tasks history --summary --json`. `medianMs` covers the runs that
// executed and succeeded, so a task that has only failed has none. `lastStatus` is ok, failed,
// cancelled, skipped or cached.
export type TaskRunSummary = {
  runs: number;
  failures: number;
  medianMs?: number;
  lastMs: number;
  lastStatus: string;
  lastStartedAt: string;
};

// Keyed by task name. A plain object, since useCachedPromise caches it as JSON.
export type TaskHistory = Record<string, TaskRunSummary>;

export function parseTaskHistory(raw: unknown): TaskHistory {
  if (!Array.isArray(raw)) throw new MiseOutputError("mise tasks history: expected an array", JSON.stringify(raw));
  return Object.fromEntries(
    raw.map((entry) => {
      const summary = isRecord(entry) ? readRunSummary(entry) : undefined;
      if (!summary || !isRecord(entry) || typeof entry.task !== "string") {
        throw new MiseOutputError("mise tasks history: summary is malformed", JSON.stringify(entry));
      }
      return [entry.task, summary] as const;
    }),
  );
}

function readRunSummary(entry: Record<string, unknown>): TaskRunSummary | undefined {
  if (
    typeof entry.runs !== "number" ||
    typeof entry.failures !== "number" ||
    typeof entry.last_ms !== "number" ||
    typeof entry.last_status !== "string" ||
    typeof entry.last_started_at !== "string"
  ) {
    return undefined;
  }
  const summary: TaskRunSummary = {
    runs: entry.runs,
    failures: entry.failures,
    lastMs: entry.last_ms,
    lastStatus: entry.last_status,
    lastStartedAt: entry.last_started_at,
  };
  if (typeof entry.median_ms === "number") summary.medianMs = entry.median_ms;
  return summary;
}

// mise records task runs from this release, per directory. Every command here runs from ~, so this
// is the history of the runs started from Raycast or from a shell in the home directory.
export const TASK_HISTORY_SINCE = "2026.11.3";

// From this release `tasks ls --json` carries each task's history summary (jdx/mise#15522), so the
// separate `tasks history --summary` call is needed only from TASK_HISTORY_SINCE up to here.
export const TASK_LS_HISTORY_SINCE = "2026.11.7";

export function listTaskHistory(location: MiseLocation): Promise<TaskHistory> {
  return miseJson(location, ["tasks", "history", "--summary"], parseTaskHistory);
}

// Tasks are namespaced with a colon (dotfiles:apply); the prefix is the section they belong to.
export function taskGroup(name: string): string | undefined {
  const index = name.indexOf(":");
  return index > 0 ? name.slice(0, index) : undefined;
}

// From this release `mise run --global` takes a task name (jdx/mise#16765) and runs the global task
// even in a project with one of the same name. Its dependencies still resolve from the working
// directory. Older mise exits 2: the argument '--global' cannot be used with '[TASK]'.
export const RUN_GLOBAL_SINCE = "2026.12.8";

// For a task from listTasks. Every place that runs, plans or shows the command goes through here.
export function runListedTask(location: MiseLocation, name: string): MiseOperation {
  return runTask(name, { global: atLeast(location.version, RUN_GLOBAL_SINCE) });
}

// mise added `tasks add`, `tasks set` and `tasks rm` in this release.
export const TASK_EDITING_SINCE = "2026.10.25";

// `tasks set` and `tasks rm --path <source>` change a TOML task in whichever config file defines
// it, conf.d files included. File tasks are scripts that `tasks set` refuses.
export function canEditTask(task: Task): boolean {
  return task.file === undefined && task.source.endsWith(".toml");
}

// mise writes almost any name, but `mise run` reads some as something else: a leading - as a flag,
// a leading : or // and ... as monorepo paths, and * ? [ ] { } as a glob over other tasks.
// Whitespace also runs, but only if the name is quoted wherever it is typed.
export function validateTaskName(name: string, taken: string[] = []): string | undefined {
  if (!name) return "Enter a name";
  if (/\s/.test(name)) return "Use : or - instead of spaces";
  if (name.startsWith("-")) return "Can't start with -";
  if (name.startsWith(":") || name.startsWith("//") || name.includes("...")) {
    return "Can't start with : or // or contain ..., which mise reads as a monorepo path";
  }
  if (/[*?[\]{}]/.test(name)) return "Can't contain * ? [ ] { }, which mise run reads as a pattern";
  if (taken.includes(name)) return "A task with this name already exists";
  return undefined;
}

export type SplitCommand = { words: string[] } | { error: string };

const SHELL_SYNTAX_ERROR =
  "mise quotes each word, so | & ; < > $ ` * ? and similar would run literally; wrap it as sh -c '…'";
const UNQUOTED_SYNTAX = new Set("|&;<>()$`*?[]{}");
const WORD_START_SYNTAX = new Set(["#", "~"]);
const ASSIGNMENT = /^\s*[A-Za-z_][A-Za-z0-9_]*=/;

// `mise tasks add/set -- <run>` shell-quotes each word it is given and joins them into the task's
// `run`. So the form splits a command line into words the way sh would and refuses anything sh
// would have interpreted (pipes, variables, globs, leading VAR=value), which quoting would turn
// into literal text.
export function splitCommand(line: string): SplitCommand {
  if (ASSIGNMENT.test(line)) return { error: "Leading VAR=value would run as a command; wrap it as sh -c '…'" };
  const words: string[] = [];
  let word: string | undefined;
  let quote: "'" | '"' | undefined;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else word += char;
    } else if (quote === '"') {
      if (char === '"') quote = undefined;
      else if (char === "\\" && '"\\$`'.includes(line[i + 1] ?? "")) word += line[++i];
      else if (char === "$" || char === "`") return { error: SHELL_SYNTAX_ERROR };
      else word += char;
    } else if (char === " " || char === "\t") {
      if (word !== undefined) words.push(word);
      word = undefined;
    } else if (char === "'" || char === '"') {
      word ??= "";
      quote = char;
    } else if (char === "\\") {
      if (i + 1 === line.length) return { error: "Ends with a lone \\" };
      word = (word ?? "") + line[++i];
    } else if (UNQUOTED_SYNTAX.has(char) || (word === undefined && WORD_START_SYNTAX.has(char))) {
      return { error: SHELL_SYNTAX_ERROR };
    } else {
      word = (word ?? "") + char;
    }
  }
  if (quote) return { error: `Close the ${quote} quote` };
  if (word !== undefined) words.push(word);
  if (words.length === 0) return { error: "Enter a command" };
  return { words };
}

export type TaskWrite = { task: string; action: string; path: string };

// The JSON `mise tasks add` and `tasks set` print: action is added, replaced, updated or unchanged.
export function parseTaskWrite(raw: unknown): TaskWrite {
  if (
    !isRecord(raw) ||
    typeof raw.task !== "string" ||
    typeof raw.action !== "string" ||
    typeof raw.path !== "string"
  ) {
    throw new MiseOutputError("mise tasks add: expected a task write", JSON.stringify(raw));
  }
  return { task: raw.task, action: raw.action, path: raw.path };
}

// `tasks add` replaces a task of the same name without asking. A dry run with no fields reports
// "replaced" when the global config already has one, hidden tasks included.
export function previewAddTask(location: MiseLocation, name: string): Promise<TaskWrite> {
  return miseJson(location, ["tasks", "add", "--global", "--dry-run", name], parseTaskWrite);
}
