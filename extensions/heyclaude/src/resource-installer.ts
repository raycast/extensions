import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FEED_URL, type RaycastEntry } from "./feed";
import { configuredPath, type InstallPreferences } from "./install-preferences";
import { acquireMcpConfigLock } from "./mcp-installer";
import { download } from "./skill-installer";
import { isRecord, normalizeStringArray, optionalString } from "./utils";

const identifier = /^[a-z0-9][a-z0-9-]{0,149}$/;
export const claudeCategories = [
  "agents",
  "commands",
  "rules",
  "hooks",
  "statuslines",
];
const object = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) && !Array.isArray(value);
const interpreters = {
  bash: ["/bin/bash", "sh"],
  sh: ["/bin/sh", "sh"],
  python: ["/usr/bin/env python3", "py"],
  javascript: ["/usr/bin/env node", "js"],
};
type Patch =
  | { statusLine: { type: string; command: string } }
  | { hooks: Record<string, unknown[]> };
export type LocalFile = {
  file: string;
  text: string;
  settings?: string;
  patch?: Patch;
  notice: string;
};

function hookPatch(
  asset: Record<string, unknown>,
  command: string,
): Patch | undefined {
  const event = optionalString(asset.trigger);
  if (
    ![
      "PreToolUse",
      "PostToolUse",
      "Stop",
      "Notification",
      "SessionStart",
      "SessionEnd",
    ].includes(event)
  )
    return;
  let config;
  try {
    config = JSON.parse(optionalString(asset.configSnippet));
  } catch {
    return;
  }
  if (!object(config?.hooks) || Object.keys(config.hooks).length !== 1) return;
  const [key] = Object.keys(config.hooks);
  if (key.toLowerCase() !== event.toLowerCase()) return;
  const group = config.hooks[key];
  let matcher: string | undefined;
  let timeout: number | undefined;
  if (Array.isArray(group)) {
    if (
      group.length !== 1 ||
      !object(group[0]) ||
      Object.keys(group[0]).some((k) => !["hooks", "matcher"].includes(k))
    )
      return;
    const handlers = group[0].hooks;
    if (
      !Array.isArray(handlers) ||
      handlers.length !== 1 ||
      !object(handlers[0]) ||
      handlers[0].type !== "command" ||
      Object.keys(handlers[0]).some(
        (k) => !["command", "type", "timeout"].includes(k),
      )
    )
      return;
    if (handlers[0].timeout !== undefined) {
      if (typeof handlers[0].timeout !== "number" || handlers[0].timeout <= 0)
        return;
      timeout = handlers[0].timeout;
    }
    if (group[0].matcher !== undefined) {
      if (typeof group[0].matcher !== "string" || !group[0].matcher.trim())
        return;
      matcher = group[0].matcher;
    }
  } else if (
    object(group) &&
    typeof group.script === "string" &&
    Object.keys(group).every((k) => ["script", "matchers"].includes(k))
  ) {
    const tools: Record<string, string> = {
      write: "Write",
      edit: "Edit",
      multiedit: "MultiEdit",
      bash: "Bash",
      "*": "*",
    };
    if (group.matchers !== undefined) {
      if (
        !Array.isArray(group.matchers) ||
        !group.matchers.length ||
        !group.matchers.every(
          (k) => typeof k === "string" && Object.hasOwn(tools, k.toLowerCase()),
        )
      )
        return;
      matcher = group.matchers.map((k) => tools[k.toLowerCase()]).join("|");
    }
  } else return;
  if (event.endsWith("ToolUse") && !matcher) return;
  return {
    hooks: {
      [event]: [
        {
          ...(matcher ? { matcher } : {}),
          hooks: [
            { type: "command", command, ...(timeout ? { timeout } : {}) },
          ],
        },
      ],
    },
  };
}

export function buildLocalFile(
  asset: Record<string, unknown>,
  prefs: InstallPreferences,
  reference = false,
): LocalFile {
  const slug = optionalString(asset.slug),
    category = optionalString(asset.category);
  if (!identifier.test(slug) || !identifier.test(category))
    throw new Error("Invalid resource name.");
  const body = optionalString(asset.body);
  if (reference) {
    const root =
      configuredPath(prefs.libraryPath) ??
      path.join(os.homedir(), "Downloads", "HeyClaude");
    if (!body) throw new Error("No article is available.");
    return {
      file: path.join(root, category + "-" + slug + ".md"),
      text: body + "\n",
      notice: "Offline reference only.",
    };
  }
  if (!claudeCategories.includes(category))
    throw new Error("No native Claude Code format.");
  const project = configuredPath(prefs.claudeProject);
  const root = path.join(project ?? os.homedir(), ".claude");
  if (category === "hooks" || category === "statuslines") {
    if (!project || project === os.homedir() || project === "/")
      throw new Error(
        "Set a specific Claude Code project folder in HeyClaude preferences first.",
      );
    const lang = optionalString(asset.scriptLanguage);
    const text = optionalString(asset.scriptBody);
    if (
      !Object.hasOwn(interpreters, lang) ||
      !text ||
      text.includes("\0") ||
      /[\u202a-\u202e\u2066-\u2069]/u.test(text)
    )
      throw new Error("Review setup manually for this script.");
    const [runtime, ext] = interpreters[lang as keyof typeof interpreters];
    const filename = slug + "." + ext;
    const command =
      runtime +
      ' "${CLAUDE_PROJECT_DIR:?}/.claude/' +
      category +
      "/" +
      filename +
      '"';
    const patch =
      category === "hooks"
        ? hookPatch(asset, command)
        : { statusLine: { type: "command", command } };
    if (!patch)
      throw new Error(
        "This hook needs custom setup. Use the original configuration for review.",
      );
    return {
      file: path.join(root, category, filename),
      text: text + "\n",
      settings: path.join(root, "settings.local.json"),
      patch,
      notice:
        "Runs automatically in this project with your account permissions. Review all code and dependencies before enabling.",
    };
  }
  const description = JSON.stringify(
    optionalString(asset.description).slice(0, 600),
  );
  let source = optionalString(asset.copySnippet) || body;
  let header = "";
  let notice = "Claude Code loads these instructions automatically.";
  if (category === "agents") {
    header = "---\nname: " + slug + "\ndescription: " + description + "\n---\n";
    notice =
      "This prompt becomes a Claude Code subagent and inherits the parent’s tools.";
  }
  if (category === "commands") {
    if (
      !new RegExp("^/" + slug + "(?:\\s|$)").test(
        optionalString(asset.commandSyntax),
      )
    )
      throw new Error(
        "This is a command reference. Use the original instructions.",
      );
    header =
      "---\ndescription: " +
      description +
      "\ndisable-model-invocation: true\n---\n";
    source = body + "\n\nArguments: $ARGUMENTS";
    notice = "Run /" + slug + " to use this command.";
  }
  if (
    !source ||
    !body ||
    source.startsWith("---") ||
    /!\s*(?:`|\[)|(^|\s)@(?:~|\.|\/)/m.test(source)
  )
    throw new Error(
      "This resource needs manual review. Save a reference instead.",
    );
  return {
    file: path.join(root, category, slug + ".md"),
    text: header + source + "\n",
    notice,
  };
}

export async function prepareLocalFile(
  entry: RaycastEntry,
  feedUrl: string,
  prefs: InstallPreferences,
  reference = false,
  fetchFn = fetch,
) {
  if (
    feedUrl !== FEED_URL ||
    !identifier.test(entry.category) ||
    !identifier.test(entry.slug)
  )
    throw new Error("Use the production directory to install resources.");
  const key = entry.category + "/" + entry.slug;
  const bytes = await download(
    "/data/entries/" + key + ".json",
    fetchFn,
    "/api/registry/entries/" + key,
  );
  const data = JSON.parse(bytes.toString("utf8"));
  const asset = data?.entry;
  if (
    !object(asset) ||
    asset.slug !== entry.slug ||
    asset.category !== entry.category
  )
    throw new Error("The resource does not match the listing.");
  return {
    ...buildLocalFile(asset, prefs, reference),
    safetyNotes: normalizeStringArray(asset.safetyNotes),
    privacyNotes: normalizeStringArray(asset.privacyNotes),
  };
}

export function mergeSettings(raw: string, patch: Patch) {
  const settings: unknown = JSON.parse(raw);
  if (!object(settings)) throw new Error("Expected a JSON settings object.");
  if ("statusLine" in patch) {
    if (Object.hasOwn(settings, "statusLine"))
      throw new Error(
        "This project already has a statusline. No changes made.",
      );
    settings.statusLine = patch.statusLine;
  } else {
    if (settings.hooks === undefined) settings.hooks = {};
    if (!object(settings.hooks)) throw new Error("Invalid hook settings.");
    const event = Object.keys(patch.hooks)[0];
    const current = settings.hooks[event] ?? [];
    if (!Array.isArray(current))
      throw new Error("Unexpected event configuration.");
    settings.hooks[event] = [...current, ...patch.hooks[event]];
  }
  return JSON.stringify(settings, null, 2) + "\n";
}

async function ensureFolder(dir: string) {
  try {
    await mkdir(dir, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    if (!(await lstat(dir)).isDirectory())
      throw new Error("Choose a real folder, not a symbolic link.");
  }
}

export async function saveLocalFile(plan: LocalFile) {
  const { file, text, settings, patch } = plan;
  const folder = path.dirname(file);
  if (settings && patch) {
    const root = path.dirname(settings);
    if (!(await lstat(path.dirname(root))).isDirectory())
      throw new Error("Choose an existing project folder.");
    await ensureFolder(root);
    await ensureFolder(folder);
    const lock = await acquireMcpConfigLock(
      settings + ".heyclaude.lock.sqlite3",
    );
    const id = randomUUID();
    const tmp = settings + "." + id + ".tmp";
    try {
      let raw: string | undefined;
      try {
        if (!(await lstat(settings)).isFile())
          throw new Error("Expected a regular settings file.");
        raw = await readFile(settings, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const next = mergeSettings(raw ?? "{}", patch);
      await writeFile(tmp, next, { flag: "wx", mode: 0o600 });
      await writeFile(file, text, { flag: "wx", mode: 0o600 });
      try {
        if (raw !== undefined) {
          await writeFile(settings + ".bak.heyclaude-" + id, raw, {
            flag: "wx",
            mode: 0o600,
          });
          if ((await readFile(settings, "utf8")) !== raw)
            throw new Error("Settings changed during review. Retry.");
          await rename(tmp, settings);
        } else await writeFile(settings, next, { flag: "wx", mode: 0o600 });
      } catch (error) {
        await rm(file, { force: true });
        throw error;
      }
    } finally {
      lock.close();
      await rm(tmp, { force: true });
    }
  } else {
    if (path.basename(path.dirname(folder)) === ".claude") {
      const root = path.dirname(folder);
      if (!(await lstat(path.dirname(root))).isDirectory())
        throw new Error("Choose an existing project folder.");
      await ensureFolder(root);
      await ensureFolder(folder);
    } else await mkdir(folder, { recursive: true, mode: 0o700 });
    await writeFile(file, text, { flag: "wx", mode: 0o600 });
  }
}
