import { access, readFile, readdir, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { commandEnvironment, expandHome, resolveBinary, runExecutable, type Settings } from "./client";

export interface ReviveRecord {
  agent: string;
  session: string;
  cwd?: string | null;
  cwdRefused?: string | null;
  flags?: string[];
  needs?: string[];
  auto: boolean;
}

export interface ReviveEntry {
  address: string;
  where?: string | null;
  title?: string;
  live?: string | null;
  rec: ReviveRecord | null;
  state: string | null;
  unrecorded?: boolean;
  rememberable?: boolean;
  rememberWhy?: string;
}

export interface ReviveInstallation {
  path: string;
  version?: string;
}

export interface ReviveSnapshot {
  entries: ReviveEntry[];
  installation: ReviveInstallation;
}

const AGENT_NAMES: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  pi: "pi",
  omp: "omp",
  droid: "Droid",
  cursor: "Cursor",
  copilot: "Copilot CLI",
  muse: "Muse",
  agy: "Antigravity CLI",
};

export function reviveTitle(entry: ReviveEntry): string {
  const key = entry.rec?.agent || entry.live;
  return key ? AGENT_NAMES[key] || key : "Agent session";
}

export function reviveState(entry: ReviveEntry): string {
  if (entry.unrecorded) return "Not remembered";
  return (
    (
      { running: "Running", lost: "Lost", interrupted: "Interrupted", failed: "Resume failed" } as Record<
        string,
        string
      >
    )[entry.state || ""] || "Unknown"
  );
}

export function needsRecovery(entry: ReviveEntry): boolean {
  return ["lost", "interrupted", "failed"].includes(entry.state || "");
}

/** UI hints only. The installed engine rechecks foreground, folder and transcript when resuming. */
export function reviveControls(entry: ReviveEntry) {
  const local = !entry.address.includes("/");
  const recorded = local && Boolean(entry.rec) && !entry.unrecorded;
  const reason = entry.rec?.cwdRefused
    ? "Revive refused this session's working folder. Open Revive in Herdr App for details."
    : entry.rec?.needs?.length
      ? `Manual setup required: ${entry.rec.needs.join(", ")}. Open Revive in Herdr App for details.`
      : entry.unrecorded
        ? entry.rememberWhy || "This session is running but is not remembered for recovery yet."
        : null;
  return {
    resume: recorded && needsRecovery(entry) && !entry.rec?.cwdRefused && !entry.rec?.needs?.length,
    auto: recorded,
    remember:
      local &&
      Boolean(entry.rec) &&
      Boolean(entry.unrecorded) &&
      entry.rememberable === true &&
      entry.state === "running",
    reason,
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseReviveEntries(output: string): ReviveEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(output);
  } catch {
    throw new Error("Revive returned invalid JSON. Check the installed mod version.");
  }
  if (!object(data) || !Array.isArray(data.entries))
    throw new Error("Revive did not return a session list. Check the installed mod version.");
  const seen = new Set<string>();
  for (const entry of data.entries) {
    if (!object(entry) || typeof entry.address !== "string" || !entry.address || seen.has(entry.address))
      throw new Error("Revive returned an invalid terminal address.");
    seen.add(entry.address);
    if (entry.state !== null && typeof entry.state !== "string")
      throw new Error("Revive returned an invalid session state.");
    for (const field of ["where", "title", "live", "rememberWhy"]) {
      if (entry[field] != null && typeof entry[field] !== "string")
        throw new Error("Revive returned invalid session metadata.");
    }
    for (const field of ["unrecorded", "rememberable"]) {
      if (entry[field] != null && typeof entry[field] !== "boolean")
        throw new Error("Revive returned invalid session controls.");
    }
    if (entry.rec !== null) {
      if (
        !object(entry.rec) ||
        typeof entry.rec.agent !== "string" ||
        !entry.rec.agent ||
        typeof entry.rec.session !== "string" ||
        !entry.rec.session ||
        typeof entry.rec.auto !== "boolean"
      )
        throw new Error("Revive returned an invalid session record.");
      for (const field of ["cwd", "cwdRefused"]) {
        if (entry.rec[field] != null && typeof entry.rec[field] !== "string")
          throw new Error("Revive returned an invalid working folder.");
      }
      for (const field of ["flags", "needs"]) {
        const words = entry.rec[field];
        if (words !== undefined && (!Array.isArray(words) || words.some((word) => typeof word !== "string")))
          throw new Error("Revive returned invalid session flags.");
      }
    }
  }
  // Revive's process/folder checks operate on this computer, as in its native dialog.
  return (data.entries as unknown as ReviveEntry[]).filter((entry) => !entry.address.includes("/"));
}

async function readInstallation(path: string): Promise<ReviveInstallation> {
  await access(path, constants.R_OK);
  if (!(await stat(path)).isFile()) throw new Error("Revive Engine must be a file");
  let version: string | undefined;
  try {
    const manifest = JSON.parse(await readFile(join(dirname(path), "mod.json"), "utf8"));
    if (typeof manifest.version === "string") version = manifest.version;
  } catch {
    /* Explicit paths may point at an engine without a mod manifest. */
  }
  return { path, version };
}

export async function findRevive(settings: Settings): Promise<ReviveInstallation> {
  if (settings.revivePath?.trim()) {
    const path = expandHome(settings.revivePath.trim());
    if (!isAbsolute(path)) throw new Error("Revive Engine must be an absolute path or start with ~/.");
    try {
      return await readInstallation(path);
    } catch {
      throw new Error(`Check the configured Revive Engine: ${path}`);
    }
  }
  const home = settings.appHome?.trim() ? expandHome(settings.appHome.trim()) : join(homedir(), ".config/herdr-app");
  const mods = join(home, "mods");
  let folders: string[];
  try {
    folders = await readdir(mods);
  } catch {
    throw new Error(
      "Revive is not installed in this Herdr App home. Install the mod or set Revive Engine in extension preferences.",
    );
  }
  const matches: ReviveInstallation[] = [];
  for (const folder of folders.sort()) {
    try {
      const manifest = JSON.parse(await readFile(join(mods, folder, "mod.json"), "utf8"));
      if (manifest.title === "Revive") matches.push(await readInstallation(join(mods, folder, "revive.mjs")));
    } catch {
      /* Ignore unrelated or incomplete mods. */
    }
  }
  if (matches.length > 1) throw new Error("Multiple Revive mods found. Choose one with the Revive Engine preference.");
  if (!matches.length)
    throw new Error(
      "Revive is not installed in this Herdr App home. Install the mod or set Revive Engine in extension preferences.",
    );
  return matches[0];
}

export class ReviveClient {
  constructor(private readonly settings: Settings = {}) {}

  private async invoke(installation: ReviveInstallation, args: string[], timeout = 30_000): Promise<string> {
    const [node, hc] = await Promise.all([
      resolveBinary("node", this.settings.nodePath),
      resolveBinary("hc", this.settings.corePath),
    ]);
    const env = commandEnvironment(this.settings);
    env.REVIVE_HC = hc;
    env.PATH = [
      dirname(node),
      dirname(hc),
      join(homedir(), ".local/bin"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
      env.PATH || "",
    ].join(delimiter);
    return runExecutable(node, [installation.path, ...args], env, timeout);
  }

  async list(): Promise<ReviveSnapshot> {
    const installation = await findRevive(this.settings);
    return { entries: parseReviveEntries(await this.invoke(installation, ["list"])), installation };
  }

  private async current(entry: ReviveEntry): Promise<{ entry: ReviveEntry; installation: ReviveInstallation }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(entry.address))
      throw new Error("Revive actions support local terminals only.");
    const latest = await this.list();
    const current = latest.entries.find((candidate) => candidate.address === entry.address);
    if (!current?.rec || current.rec.agent !== entry.rec?.agent || current.rec.session !== entry.rec?.session)
      throw new Error("This terminal's session changed. Refresh Revive Sessions before trying again.");
    return { entry: current, installation: latest.installation };
  }

  async resume(entry: ReviveEntry): Promise<void> {
    const latest = await this.current(entry);
    if (!reviveControls(latest.entry).resume)
      throw new Error(
        reviveControls(latest.entry).reason || "This session does not need recovery. Refresh Revive Sessions.",
      );
    await this.invoke(latest.installation, ["resume", entry.address], 100_000);
  }

  async setAuto(entry: ReviveEntry, on: boolean): Promise<void> {
    const latest = await this.current(entry);
    if (!reviveControls(latest.entry).auto)
      throw new Error("Remember this session before changing automatic recovery.");
    await this.invoke(latest.installation, ["auto", entry.address, on ? "on" : "off"]);
  }

  async remember(entry: ReviveEntry): Promise<void> {
    const latest = await this.current(entry);
    if (!reviveControls(latest.entry).remember)
      throw new Error(latest.entry.rememberWhy || "This session cannot be remembered. Refresh Revive Sessions.");
    await this.invoke(latest.installation, ["adopt", entry.address]);
  }
}
