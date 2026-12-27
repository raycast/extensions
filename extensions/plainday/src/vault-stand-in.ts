// For the tests: a vault in memory that runs Plainday's real classes (vault-code.ts reads them from
// obsidian-pm's `main`), with Obsidian's own moment. So when Plainday changes how it names, fills
// or files a note, the tests run the new code, and a script that no longer fits it fails here
// rather than in Raycast.
import assert from "node:assert/strict";
import { classParts, obsidianMoment, vaultClass } from "./vault-code";

const moment = obsidianMoment();

/** The class files EventLog.openLog and JumpToDate reach, by the name Plainday gives each one */
const CLASSES = {
  Billing: "billing.js",
  Settings: "settings.js",
  Dates: "dates.js",
  DatePrompt: "datePrompt.js",
  TimeReport: "timeReport.js",
  TaskIds: "taskIds.js",
  Schedule: "schedule.js",
  JumpToDate: "jumpToDate.js",
  PeriodicNotes: "periodicNotes.js",
  ProjectNotes: "projectNotes.js",
  CalendarSync: "calendarSync.js",
  AddTaskNote: "addTaskNote.js",
  EventLog: "eventLog.js",
};

/** What a class file may import from Obsidian or CodeMirror and only extends or builds: none of it is used here */
const UNUSED = [
  "ButtonComponent",
  "FuzzySuggestModal",
  "MarkdownView",
  "Modal",
  "Setting",
  "SuggestModal",
  "TextComponent",
  "Transaction",
];

/**
 * Each class file, compiled once: a function that evaluates the class, given the names it reads by
 * `env`: what it imports (`app` and `plainday` from Plainday, `moment`, `Notice` and the rest from
 * Obsidian), `window` and `setTimeout`. A name it imports that `env` lacks is an error here, not
 * an undefined found later.
 */
const factories = Object.entries(CLASSES).map(([name, file]) => {
  const { expression, imports } = classParts(vaultClass(file));
  const names = [...new Set(["plainday", "app", "window", "Notice", "setTimeout", ...imports])];
  const make = new Function("env", `const { ${names.join(", ")} } = env;\nreturn (${expression}\n);`);
  return [
    name,
    (env: { [key: string]: unknown }) => {
      const missing = names.filter((n) => !(n in env));
      assert.deepEqual(missing, [], `${file} imports names the stand-in vault doesn't have`);
      return make(env) as new () => unknown;
    },
  ] as const;
});

export interface Folder {
  path: string;
  children?: (File | Folder)[];
}
export interface File {
  path: string;
  name: string;
  basename: string;
  extension: string;
  parent: Folder;
}
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/");
export const fileAt = (path: string): File => ({
  path,
  name: path.split("/").pop()!,
  basename: path.split("/").pop()!.replace(/\.md$/, ""),
  extension: "md",
  parent: { path: parentOf(path) },
});

type Props = { [key: string]: unknown };

/** Obsidian's getFrontMatterInfo */
function getFrontMatterInfo(text: string) {
  const m = text.match(/^---\n([\s\S]*?\n)?---(?:\n|$)/);
  if (!m) return { exists: false, frontmatter: "", from: 0, to: 0, contentStart: 0 };
  const frontmatter = m[1] ?? "";
  return { exists: true, frontmatter, from: 4, to: 4 + frontmatter.length, contentStart: m[0].length };
}
/** As much of Obsidian's parseYaml as notes' properties need: `key: value`, and lists of `- item` lines or `[a, b]` */
function parseYaml(yaml: string): Props {
  const props: Props = {};
  const value = (v: string) => (/^".*"$/.test(v) ? JSON.parse(v) : v);
  let key = "";
  for (const line of yaml.split("\n")) {
    const item = line.match(/^\s*- (.*)$/);
    const pair = line.match(/^([^\s:][^:]*):\s*(.*)$/);
    if (item) props[key] = [...((props[key] as unknown[] | null) ?? []), value(item[1].trim())];
    else if (pair) {
      key = pair[1];
      const v = pair[2].trim();
      props[key] = /^\[(?!\[).*\]$/.test(v) ? v.slice(1, -1).split(",").map((t) => t.trim()) : v ? value(v) : null; // prettier-ignore
    }
  }
  return props;
}
const stringifyYaml = (props: Props) =>
  Object.entries(props)
    .map(([k, v]) => (Array.isArray(v) ? `${k}:\n${v.map((x) => `  - ${x}\n`).join("")}` : `${k}: ${v ?? ""}\n`))
    .join("");

export const TEMPLATES = "Config/Templates";
/** What the stand-in Templater adds to a note's properties, so a test can tell which template ran */
export const ranTemplate = (template: string) => `template: ${template}\n`;

/** A vault like the dev vault: daily notes in Planner/days, the other periods beside them, by Notebook Navigator's patterns */
export const PLANNER = {
  daily: { folder: "Planner/days", format: "YYYY-MM-DD", template: `${TEMPLATES}/Daily Note.md` },
  navigator: {
    vaultProfiles: [{ periodicNotesFolder: "Planner" }],
    calendarIntegrationMode: "notebook-navigator",
    calendarCustomFilePattern: "",
    calendarCustomWeekPattern: "[weeks]/gggg[w]ww",
    calendarCustomMonthPattern: "[months]/YYYY-MM",
    calendarCustomYearPattern: "[years]/YYYY",
    calendarCustomWeekTemplate: `${TEMPLATES}/Weekly Note.md`,
    calendarCustomMonthTemplate: `${TEMPLATES}/Monthly Note.md`,
    calendarLocale: "system-default",
    calendarPeriodicNotesLocaleSource: "calendar",
  } as { [key: string]: unknown },
};

/** What a test reads from Plainday's classes directly */
export interface Classes {
  [name: string]: unknown;
  Settings: {
    get(): {
      folders: { [key: string]: unknown };
      templates: { [key: string]: unknown };
      dates: { custom: boolean; format: string };
      marks?: { note: string };
    };
  };
}

/**
 * A vault holding `files` (path → text) and the periodic notes' templates, with the Daily notes and
 * Notebook Navigator settings in `settings`, Plainday's classes on `classes`, dates written M/D/YY,
 * and a Templater whose write_template_to_file adds `ranTemplate(<template>)` to the note's
 * properties; `templater: false` turns it off. A template in `files` replaces the one of its name.
 * `inbox` and `mark` are Plainday's settings for the Inbox and for the mark on a line's
 * link to its own note. `opened`, `created` and `notices` record what
 * the script and the classes did.
 */
export function standInVault(
  files: { [path: string]: string } = {},
  {
    settings = PLANNER,
    inbox = "Inbox",
    mark = "⋯",
    templater: templaterOn = true,
  }: { settings?: typeof PLANNER; inbox?: string; mark?: string; templater?: boolean } = {},
) {
  const text = new Map(Object.entries(files));
  for (const name of ["Daily Note", "Weekly Note", "Monthly Note"]) {
    const path = `${TEMPLATES}/${name}.md`;
    if (!text.has(path)) text.set(path, `<% ${name} %>`);
  }
  const folders = new Set<string>();
  const addFolders = (path: string) => {
    for (let p = path; p !== "/" && p !== ""; p = parentOf(p)) folders.add(p);
  };
  for (const path of text.keys()) addFolders(parentOf(path));
  const opened: string[] = [];
  const created: string[] = [];
  const notices: string[] = [];
  const pending = new Set<string>();
  // One object for each note, as Obsidian keeps them: the classes compare notes by identity
  const kept = new Map<string, File>();
  const getFile = (path: string): File | null => {
    if (!text.has(path)) return null;
    if (!kept.has(path)) kept.set(path, fileAt(path));
    return kept.get(path)!;
  };
  // A folder with what's in it, read as it's asked for
  const folderAt = (path: string): Folder => ({
    path,
    get children() {
      return [
        ...[...text.keys()].filter((p) => parentOf(p) === path).map((p) => getFile(p)!),
        ...[...folders].filter((p) => parentOf(p) === path).map(folderAt),
      ];
    },
  });
  const getFolder = (path: string) => (folders.has(path) ? folderAt(path) : null);
  const templater = {
    files_with_pending_templates: pending,
    async write_template_to_file(tpl: File, file: File) {
      assert.ok(text.has(tpl.path), `no template at ${tpl.path}`);
      const now = text.get(file.path)!;
      const { exists, to } = getFrontMatterInfo(now);
      const added = ranTemplate(tpl.basename);
      text.set(file.path, exists ? now.slice(0, to) + added + now.slice(to) : `---\n${added}---\n${now}`);
    },
  };
  const plugins: { [id: string]: unknown } = {
    ...(templaterOn && { "templater-obsidian": { templater, settings: { templates_folder: TEMPLATES } } }),
    "notebook-navigator": { settings: settings.navigator },
  };
  const app = {
    vault: {
      getFileByPath: getFile,
      getFolderByPath: getFolder,
      getRoot: () => folderAt("/"),
      getAbstractFileByPath: (path: string) => getFile(path) ?? getFolder(path),
      async createFolder(path: string) {
        if (folders.has(path)) throw new Error(`Folder already exists: ${path}`);
        addFolders(path);
        return getFolder(path);
      },
      async create(path: string, data: string) {
        if (text.has(path)) throw new Error(`File already exists: ${path}`);
        if (parentOf(path) !== "/" && !folders.has(parentOf(path))) throw new Error(`No folder for ${path}`);
        text.set(path, data);
        created.push(path);
        return getFile(path);
      },
      read: async (f: File) => text.get(f.path)!,
      cachedRead: async (f: File) => text.get(f.path)!,
      async process(f: File, fn: (t: string) => string) {
        text.set(f.path, fn(text.get(f.path)!));
        return text.get(f.path)!;
      },
      getMarkdownFiles: () => [...text.keys()].map(getFile),
    },
    metadataCache: {
      // A link resolves to the note at that path, else to a note of that name anywhere
      getFirstLinkpathDest(linkpath: string) {
        const path = linkpath.replace(/\.md$/, "") + ".md";
        const name = fileAt(path).basename.toLowerCase();
        return getFile(path) ?? getFile([...text.keys()].find((p) => fileAt(p).basename.toLowerCase() === name) ?? "");
      },
      getFileCache(f: File) {
        const now = text.get(f.path);
        return now === undefined
          ? null
          : { frontmatter: parseYaml(getFrontMatterInfo(now).frontmatter), listItems: [] };
      },
      fileToLinktext: (f: File) => f.basename,
    },
    workspace: {
      getLeaf: () => ({ openFile: async (f: File) => void opened.push(f.path) }),
      getActiveViewOfType: () => null,
      getLeavesOfType: () => [],
      getActiveFile: () => null,
      activeEditor: null,
    },
    internalPlugins: { plugins: { "daily-notes": { enabled: true, instance: { options: settings.daily } } } },
    plugins: { plugins, getPlugin: (id: string) => plugins[id] ?? null },
  };
  const later = () => 0;
  const window: { [key: string]: unknown } = { moment, setTimeout: later, clearTimeout: later };
  class Notice {
    constructor(message: string) {
      notices.push(message);
    }
  }
  const classes = {} as Classes;
  const env: { [key: string]: unknown } = {
    ...Object.fromEntries(UNUSED.map((name) => [name, class {}])),
    moment,
    Notice,
    getLanguage: () => "en",
    getAllTags: (cache: { frontmatter?: Props } | null) =>
      ((cache?.frontmatter?.tags ?? []) as string[]).map((t) => `#${t}`),
    getFrontMatterInfo,
    normalizePath: (p: string) => p.replace(/\/+/g, "/").replace(/^\/|\/$/g, ""),
    parseYaml,
    Platform: { isDesktop: true },
    stringifyYaml,
    app,
    plainday: classes,
    window,
    setTimeout: later,
  };
  for (const [name, make] of factories) classes[name] = new (make(env))();
  const set = classes.Settings.get();
  Object.assign(set.folders, { inbox, periodic: "notebook-navigator" });
  if (set.marks) set.marks.note = mark;
  Object.assign(set.dates, { custom: true, format: "M/D/YY" });
  return { app, window, classes, text, folders, opened, created, notices, pending };
}
export type StandInVault = ReturnType<typeof standInVault>;
