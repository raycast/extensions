import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const marker = "raycast-agent-status";
const started = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
];
const stopped = [
  "Stop",
  "Interrupt",
  "SessionEnd",
  "SubagentStart",
  "SubagentStop",
];

export const agents = {
  claude: {
    title: "Claude Code",
    subtitle: "CLI and Desktop Code",
    events: [
      ...started,
      "Notification",
      "PostToolUseFailure",
      "StopFailure",
      ...stopped,
    ],
  },
  codex: {
    title: "Codex",
    subtitle: "Desktop and CLI",
    events: [...started, ...stopped],
  },
  antigravity: {
    title: "Antigravity",
    subtitle: "App, CLI, and IDE",
    events: [
      "SessionStart",
      "PreInvocation",
      "PreToolUse",
      "PostToolUse",
      "Stop",
    ],
  },
  grok: {
    title: "Grok Build",
    subtitle: "Terminal UI",
    events: [
      "SessionStart",
      "UserPromptSubmit",
      "PreToolUse",
      "PostToolUse",
      "Stop",
      "StopFailure",
      "SessionEnd",
    ],
  },
  cursor: {
    title: "Cursor and Agents Window",
    subtitle: "Shared desktop hook configuration",
    events: [
      "sessionStart",
      "beforeSubmitPrompt",
      "postToolUse",
      "stop",
      "sessionEnd",
    ],
  },
  opencode: {
    title: "OpenCode",
    subtitle: "CLI and desktop",
    events: [],
  },
  gemini: {
    title: "Gemini CLI",
    subtitle: "Terminal sessions",
    events: [
      "SessionStart",
      "BeforeAgent",
      "BeforeTool",
      "AfterTool",
      "Notification",
      "AfterAgent",
      "SessionEnd",
    ],
  },
  qoder: {
    title: "Qoder",
    subtitle: "Desktop and CLI",
    events: [
      ...started,
      "PostToolUseFailure",
      "PermissionDenied",
      "Stop",
      "StopFailure",
      "SessionEnd",
    ],
  },
  trae: {
    title: "TRAE",
    subtitle: "IDE",
    events: [
      "SessionStart",
      "UserPromptSubmit",
      "PreToolUse",
      "PostToolUse",
      "Stop",
      "Notification",
    ],
  },
} as const;

export type Provider = keyof typeof agents;
export type ConnectionState =
  "absent" | "installed" | "incomplete" | "disabled" | "unreadable";
type JsonDoc = Record<string, unknown>;
type Setup = { node: string; recorder: string };

export const quoteShellArgument = (value: string) =>
  "'" + value.replaceAll("'", "'\"'\"'") + "'";

function configPath(provider: Provider) {
  const home = homedir();
  switch (provider) {
    case "claude":
      return resolve(
        process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"),
        "settings.json",
      );
    case "codex":
      return resolve(
        process.env.CODEX_HOME || join(home, ".codex"),
        "hooks.json",
      );
    case "antigravity":
      return join(home, ".gemini", "config", "hooks.json");
    case "grok":
      return resolve(
        process.env.GROK_HOME || join(home, ".grok"),
        "hooks",
        marker + ".json",
      );
    case "cursor":
      return join(home, ".cursor", "hooks.json");
    case "opencode":
      return resolve(
        process.env.OPENCODE_CONFIG_DIR ||
          join(
            process.env.XDG_CONFIG_HOME || join(home, ".config"),
            "opencode",
          ),
        "plugins",
        marker + ".js",
      );
    case "gemini":
      return resolve(
        process.env.GEMINI_CLI_HOME || home,
        ".gemini",
        "settings.json",
      );
    case "qoder":
      return join(home, ".qoder", "settings.json");
    case "trae":
      return join(
        home,
        !existsSync(join(home, ".trae")) && existsSync(join(home, ".trae-cn"))
          ? ".trae-cn"
          : ".trae",
        "hooks.json",
      );
  }
}

function object(value: unknown): value is JsonDoc {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function owns(hook: unknown) {
  return (
    object(hook) &&
    typeof hook.command === "string" &&
    hook.command.includes("/record-event.mjs' ") &&
    hook.command.endsWith(quoteShellArgument(marker))
  );
}

function handlers(value: unknown) {
  if (!Array.isArray(value))
    throw new Error("Expected a list of hook handlers.");
  return value;
}

function containsRecorder(group: unknown) {
  return (
    owns(group) ||
    (object(group) && Array.isArray(group.hooks) && group.hooks.some(owns))
  );
}

function withoutRecorder(group: unknown) {
  if (owns(group)) return [];
  if (!containsRecorder(group) || !object(group)) return [group];
  const remaining = handlers(group.hooks).filter((hook) => !owns(hook));
  return remaining.length ? [{ ...group, hooks: remaining }] : [];
}

async function optionalRead(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

async function readConfig(provider: Provider) {
  const requested = configPath(provider);
  let filename = requested;
  try {
    filename = await realpath(requested);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const original = await optionalRead(filename);
  let config: unknown;
  try {
    config = original ? JSON.parse(original.toString("utf8")) : {};
  } catch {
    throw new Error("The agent’s hook configuration is not valid JSON.");
  }
  if (!object(config))
    throw new Error(
      "Expected a JSON object in the agent’s hook configuration.",
    );
  return { filename, original, config };
}

function inspect(config: JsonDoc, provider: Provider) {
  const antigravity = provider === "antigravity";
  const key = antigravity ? marker : "hooks";
  const value = config[key];
  if (value !== undefined && !object(value))
    throw new Error("The hooks entry is not a JSON object.");
  const group = value ?? {};
  const events = agents[provider].events;
  const matches = new Set(
    events.filter((event) =>
      handlers(group[event] ?? []).some(containsRecorder),
    ),
  );
  const disabled = antigravity
    ? group.enabled === false
    : provider === "claude" && config.disableAllHooks === true;
  const state: ConnectionState = !matches.size
    ? "absent"
    : disabled
      ? "disabled"
      : matches.size === events.length
        ? "installed"
        : "incomplete";
  return { group, key, events, matches, state };
}

export async function connectionState(
  provider: Provider,
): Promise<ConnectionState> {
  try {
    if (provider === "opencode") {
      const plugin = await optionalRead(configPath(provider));
      if (!plugin) return "absent";
      return isManagedPlugin(plugin) ? "installed" : "unreadable";
    }
    const { config } = await readConfig(provider);
    return inspect(config, provider).state;
  } catch {
    return "unreadable";
  }
}

export async function findNode(): Promise<string | undefined> {
  const home = homedir();
  const nvm = process.env.NVM_DIR || join(home, ".nvm");
  const versions = await readdir(join(nvm, "versions", "node")).catch(() => []);
  const candidates = new Set([
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    ...(process.env.PATH ?? "")
      .split(delimiter)
      .filter(isAbsolute)
      .map((dir) => join(dir, "node")),
    join(home, ".volta", "bin", "node"),
    join(home, ".local", "bin", "node"),
    ...versions
      .filter((dir) => /^v\d+\.\d+\.\d+$/.test(dir))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((dir) => join(nvm, "versions", "node", dir, "bin", "node")),
  ]);
  for (const node of candidates) {
    try {
      const { stdout } = await run(node, ["--version"], { timeout: 1_500 });
      const version = /^v(\d+)\./.exec(stdout.trim());
      if (version && Number(version[1]) >= 22) return node;
    } catch {
      // This path does not provide a supported Node.js executable.
    }
  }
}

async function atomicWrite(
  filename: string,
  data: string | Buffer,
  mode: number,
  beforeRename?: () => Promise<void>,
) {
  const temporary = filename + ".agent-status-" + randomUUID();
  await mkdir(dirname(filename), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, data, { mode, flag: "wx" });
    await beforeRename?.();
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}

const isManagedPlugin = (plugin: Buffer) =>
  plugin.toString("utf8").startsWith("// Managed by Raycast Agent Status\n");

function dataPath() {
  return join(homedir(), "Library", "Application Support", "Agent Status");
}

async function checkedUnchanged(
  filename: string,
  original: Buffer | undefined,
) {
  const current = await optionalRead(filename);
  if (original ? !current?.equals(original) : current !== undefined) {
    throw new Error(
      "The agent changed its configuration during setup. Try again.",
    );
  }
}

async function copyRecorder(file: string) {
  const script = join(dataPath(), "record-event.mjs");
  const recorder = await readFile(file);
  if (!(await optionalRead(script))?.equals(recorder))
    await atomicWrite(script, recorder, 0o600);
}

async function updateOpenCode(setup?: Setup) {
  const filename = configPath("opencode");
  const original = await optionalRead(filename);
  if (original && !isManagedPlugin(original)) {
    throw new Error(
      "OpenCode already has a plugin with the Agent Status filename.",
    );
  }
  if (!setup) {
    if (original) {
      await checkedUnchanged(filename, original);
      await rm(filename);
    }
    return;
  }
  const plugin = await readFile(
    join(dirname(setup.recorder), "opencode-plugin.js"),
  );
  await copyRecorder(setup.recorder);
  if (!original?.equals(plugin)) {
    await atomicWrite(filename, plugin, 0o600, () =>
      checkedUnchanged(filename, original),
    );
  }
}

export async function updateConnection(
  provider: Provider,
  setup?: Setup,
): Promise<void> {
  if (provider === "opencode") return updateOpenCode(setup);
  const { filename, original, config } = await readConfig(provider);
  const { group, key, events, matches } = inspect(config, provider);
  const antigravity = provider === "antigravity";
  if (antigravity && !matches.size && Object.hasOwn(config, marker)) {
    if (!setup) return;
    throw new Error(
      "Antigravity already has a hook group named raycast-agent-status.",
    );
  }
  if (!setup && !matches.size) return;

  const previous = JSON.stringify(config);
  const appData = dataPath();
  const script = join(appData, "record-event.mjs");
  for (const event of events) {
    const groups = handlers(group[event] ?? []).flatMap(withoutRecorder);
    if (setup) {
      const hook = {
        type: "command",
        command: [setup.node, script, provider, event, marker]
          .map(quoteShellArgument)
          .join(" "),
        timeout:
          provider === "gemini"
            ? 3000
            : provider === "codex" && event === "Interrupt"
              ? 2
              : 3,
      };
      if (provider === "cursor") groups.push({ command: hook.command });
      else if (!antigravity) groups.push({ hooks: [hook] });
      else if (event === "PreToolUse" || event === "PostToolUse")
        groups.push({ matcher: ".*", hooks: [hook] });
      else groups.push(hook);
    }
    if (groups.length) group[event] = groups;
    else delete group[event];
  }

  if (antigravity && setup && group.enabled === undefined) group.enabled = true;
  const retainsEntries = Object.keys(group).some(
    (entry) => !antigravity || entry !== "enabled",
  );
  if (retainsEntries) config[key] = group;
  else delete config[key];

  if (
    setup &&
    (provider === "cursor" || provider === "trae") &&
    config.version === undefined
  )
    config.version = 1;
  if (setup) await copyRecorder(setup.recorder);
  if (JSON.stringify(config) === previous) return;

  if (original) {
    const backup = join(
      appData,
      "backups",
      provider + "-" + randomUUID() + ".json",
    );
    await mkdir(dirname(backup), { recursive: true, mode: 0o700 });
    await writeFile(backup, original, { mode: 0o600, flag: "wx" });
  }
  const mode = original ? (await stat(filename)).mode & 0o777 : 0o600;
  await atomicWrite(
    filename,
    JSON.stringify(config, null, 2) + "\n",
    mode,
    () => checkedUnchanged(filename, original),
  );
}
