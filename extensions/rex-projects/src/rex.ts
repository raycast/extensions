import { environment, getPreferenceValues } from "@raycast/api";
import { ChildProcess, execFile, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

export type Session = { session_id: string; label: string; cwds: string[] };
export type Project = {
  path: string;
  name: string;
  host?: string;
  session?: Session;
  modified?: number;
};

// The Rex app, under the names its releases have used
const APPS = ["/Applications", join(homedir(), "Applications")].flatMap((dir) =>
  ["Rex.app", "Rex Beta.app"].map((app) => join(dir, app)),
);

// The CLI: the server Rex installs (also on the PATH of Rex terminals as REX_BIN_DIR), the copy
// inside the app, or one installed by hand
const CANDIDATES = [
  join(
    homedir(),
    "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex",
  ),
  ...APPS.map((app) => join(app, "Contents/Helpers/Rex Server.rex/Contents/MacOS/rex")),
  "/opt/homebrew/bin/rex",
  "/usr/local/bin/rex",
  join(homedir(), ".local/bin/rex"),
];

export function rexApp() {
  return APPS.find((app) => existsSync(app));
}

// On macOS ~/code is ~/Code, so these are matched without regard to case
// Documents/GitHub is where GitHub Desktop clones to
const DEFAULT_ROOTS = [
  "Code",
  "Projects",
  "Developer",
  "dev",
  "src",
  "repos",
  "git",
  "GitHub",
  "Documents/GitHub",
  "workspace",
];

export function rexPath() {
  const found = CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new Error("Couldn't find the rex command. Is Rex installed?");
  return found;
}

export async function rex(host: string | undefined, args: string[]) {
  // Never start a Rex server in the background when Rex isn't running
  const flags = ["--autostart=false", ...(host ? ["-S", host] : [])];
  try {
    const { stdout } = await promisify(execFile)(rexPath(), [...flags, ...args], { timeout: 20000 });
    return stdout;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? "";
    if (stderr.includes("no Rex server is running")) throw new Error("Rex isn't running. Open Rex and try again.");
    throw error;
  }
}

async function script(host: string | undefined, name: string, args: object, client?: string) {
  const path = join(environment.assetsPath, name);
  const out = await rex(host, [...(client ? ["-C", client] : []), "do", path, "--args", JSON.stringify(args)]);
  return JSON.parse(out);
}

// Folders as typed in the preferences, with ~ for home; the same names are used on other hosts
function typedRoots() {
  const { projectFolders } = getPreferenceValues<Preferences>();
  return (projectFolders ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// The folders searched for projects, for telling the user where nothing was found
export function searchedFolders() {
  const typed = typedRoots();
  return typed.length > 0 ? typed : DEFAULT_ROOTS.map((r) => `~/${r}`);
}

export function roots() {
  const typed = typedRoots();
  if (typed.length > 0) return typed;
  // Spelled as on disk, as macOS finds ~/code for ~/Code too
  const home = realpathSync.native(homedir());
  const found = DEFAULT_ROOTS.filter((r) => existsSync(join(homedir(), r))).map((r) => {
    const real = realpathSync.native(join(homedir(), r));
    // A folder linked from elsewhere keeps the name it has in the home folder
    return real.startsWith(home + "/") ? `~${real.slice(home.length)}` : `~/${r}`;
  });
  return [...new Set(found)];
}

// Home folders shown as ~, on other machines too
export function tilde(path: string) {
  return path.replace(homedir(), "~").replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~");
}

function expand(path: string) {
  return path.replace(/^~(?=$|\/)/, homedir());
}

// Git repos directly inside each folder. A worktree's .git is a file, so worktrees are left out.
function scanLocal() {
  const projects: Project[] = [];
  for (const root of roots().map(expand)) {
    let names: string[] = [];
    try {
      names = readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      if (name.startsWith(".")) continue;
      try {
        const git = statSync(join(root, name, ".git"));
        if (git.isDirectory()) projects.push({ path: join(root, name), name, modified: git.mtimeMs });
      } catch {
        // not a repo
      }
    }
  }
  return projects.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const inside = (cwd: string, dir: string) => cwd === dir || cwd.startsWith(dir + "/");

// A session named after the project, or else one named after no project whose terminals are all in it
function withSessions(projects: Project[], sessions: Session[]) {
  const names = new Set(projects.map((p) => slug(p.name)));
  return projects.map((project) => ({
    ...project,
    session:
      sessions.find((s) => slug(s.label) === slug(project.name)) ??
      sessions.find(
        (s) => !names.has(slug(s.label)) && s.cwds.length > 0 && s.cwds.every((c) => inside(c, project.path)),
      ),
  }));
}

async function hostProjects(host?: string): Promise<Project[]> {
  // Another host checks every folder itself: which defaults exist there has nothing to do with this Mac
  const folders = host ? searchedFolders() : roots();
  const listed = (await script(host, "list.lua", { roots: folders, scan: Boolean(host) })) as {
    sessions: Session[];
    projects?: string[];
  };
  const projects = host
    ? (listed.projects ?? []).map((path) => ({ path, name: path.split("/").pop() ?? path, host }))
    : scanLocal();
  return withSessions(projects, listed.sessions ?? []);
}

async function hosts() {
  const { hosts } = JSON.parse(await rex(undefined, ["hosts", "check", "--json"])) as {
    hosts?: { label: string; status: string }[];
  };
  return (hosts ?? []).filter((h) => h.status === "reachable").map((h) => h.label);
}

// For Store screenshots: under `ray develop`, demo.json in the support folder replaces real data
function demo<T>(key: "projects" | "sessions"): T | undefined {
  if (!environment.isDevelopment) return;
  try {
    return JSON.parse(readFileSync(join(environment.supportPath, "demo.json"), "utf8"))[key];
  } catch {
    return;
  }
}

export async function allProjects() {
  const sample = demo<Project[]>("projects");
  if (sample) return sample;
  const { otherHosts } = getPreferenceValues<Preferences>();
  // A host that is down, or can't be scanned, just adds nothing
  const remote = otherHosts ? await hosts().catch(() => [] as string[]) : [];
  const lists = await Promise.allSettled([hostProjects(), ...remote.map((h) => hostProjects(h))]);
  if (lists[0].status === "rejected") throw lists[0].reason;
  return lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []));
}

type Client = { client_id: string; info?: { kind?: string; label?: string }; principal?: { transport?: string } };

async function clients(host?: string) {
  return (JSON.parse(await rex(host, ["client", "ls", "--json"])) as { clients: Client[] }).clients;
}

// The Rex app on this Mac, as the host knows it. It goes by the same label on every host.
async function thisMacsApp(host?: string) {
  const local = (await clients()).find((c) => c.info?.kind === "app" && c.principal?.transport === "unix");
  if (!host || !local) return local?.client_id;
  const label = local.info?.label;
  return (await clients(host)).find((c) => c.info?.kind === "app" && label && c.info?.label === label)?.client_id;
}

export async function openProject(project: Project, options: { command?: string; tab: boolean }) {
  const client = await thisMacsApp(project.host);
  return (await script(
    project.host,
    "open.lua",
    {
      path: project.path,
      label: project.name,
      session_id: project.session?.session_id,
      command: options.command,
      tab: options.tab,
    },
    client,
  )) as { session_id: string; switched: boolean; switch_error?: string };
}

export type State = "blocked" | "error" | "working" | "done";
export type Tab = {
  window_id: string;
  label?: string;
  title?: string;
  cwd?: string;
  program?: string;
  state?: State;
  kind?: string;
  app?: string;
  msg?: string;
  updated_at?: string;
  active: boolean;
  panes: number;
};
export type RexSession = { session_id: string; label: string; host?: string; tabs: Tab[] };

async function hostSessions(host?: string): Promise<RexSession[]> {
  const sessions = (await script(host, "sessions.lua", {})) as RexSession[];
  return sessions.map((s) => ({ ...s, host, tabs: s.tabs ?? [] }));
}

export async function allSessions() {
  const sample = demo<RexSession[]>("sessions");
  if (sample) return sample;
  const { otherHosts } = getPreferenceValues<Preferences>();
  const remote = otherHosts ? await hosts().catch(() => [] as string[]) : [];
  const lists = await Promise.allSettled([hostSessions(), ...remote.map((h) => hostSessions(h))]);
  if (lists[0].status === "rejected") throw lists[0].reason;
  return lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []));
}

// Reading sessions connects a client to each of them, so these events follow every reload
const OWN_EVENTS = new Set(["client_joined", "client_left", "client_connected", "client_disconnected"]);

// Calls onChange whenever something changes in a session on this Mac or the given hosts, until the
// returned function is called. A stream that ends (Rex quit, a host went away) restarts after a few
// seconds and reports a change, since events may have been missed in between.
export function watchSessions(hosts: string[], onChange: () => void) {
  let stopped = false;
  const children = new Set<ChildProcess>();
  const timers = new Set<NodeJS.Timeout>();

  const watch = (host?: string) => {
    const child = spawn(rexPath(), ["--autostart=false", ...(host ? ["-S", host] : []), "events", "--all", "--json"], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    children.add(child);
    createInterface({ input: child.stdout! }).on("line", (line) => {
      try {
        const event = JSON.parse(line) as { type: string; payload?: { event?: { type?: string } } };
        if (!OWN_EVENTS.has(event.payload?.event?.type ?? event.type)) onChange();
      } catch {
        // Not an event
      }
    });
    child.on("error", () => undefined);
    child.on("close", () => {
      children.delete(child);
      if (stopped) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        watch(host);
        onChange();
      }, 5000);
      timers.add(timer);
    });
  };

  watch();
  hosts.forEach(watch);
  return () => {
    stopped = true;
    timers.forEach(clearTimeout);
    children.forEach((child) => child.kill());
  };
}

type Opened = { session_id: string; switched: boolean; switch_error?: string };

export async function goToTab(session: RexSession, tab: Tab) {
  const client = await thisMacsApp(session.host);
  return (await script(
    session.host,
    "open.lua",
    { session_id: session.session_id, window_id: tab.window_id },
    client,
  )) as Opened;
}

export async function newTabIn(session: RexSession, path: string | undefined, command?: string) {
  const client = await thisMacsApp(session.host);
  return (await script(session.host, "open.lua", { session_id: session.session_id, path, command }, client)) as Opened;
}

export async function closeTab(session: RexSession, tab: Tab) {
  await rex(session.host, [
    "api",
    "call",
    "-s",
    session.session_id,
    "session.close_window",
    JSON.stringify({ window_id: tab.window_id }),
  ]);
}
