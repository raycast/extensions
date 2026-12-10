import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

export const execute = promisify(execFile);

export type Editor = "vscode" | "zed" | "vim" | "ghostty" | "finder";

export interface Settings {
  binaryPath?: string;
  configPath?: string;
  owner?: string;
  editor?: Editor;
  /** Show owners, leases, and agent filters. Off keeps the UI to plain folders. */
  showOwners?: boolean;
}

export interface StreamInfo {
  name: string;
  path: string;
  repo_count: number;
  owner: string;
}

export interface StreamSummary extends StreamInfo {
  clean: boolean;
  active_repos?: number;
}

export type StreamListItem = StreamInfo & Partial<StreamSummary>;

export interface Repository {
  alias: string;
  path: string;
  base_path: string;
  branch: string;
  dirty_count: number;
  untracked_count: number;
  ahead: number;
  behind: number;
  submodules: "none" | "clean" | "dirty" | "uninitialized";
  active?: boolean;
}

export interface StreamStatus {
  name: string;
  path: string;
  lease: { owner: string; claimed_at: string; note: string } | null;
  repos: Repository[];
  active_repos?: number;
}

export interface StreamPaths {
  path: string;
  repos: string[];
}

export function isRepoActive(repo: Repository): boolean {
  return (
    repo.active ??
    (repo.ahead > 0 ||
      repo.dirty_count > 0 ||
      repo.untracked_count > 0 ||
      repo.submodules === "dirty")
  );
}

export function summarizeActivity(repos: Repository[]): number {
  return repos.filter(isRepoActive).length;
}

export function activityLabel(repoCount: number, activeRepos?: number): string {
  if (activeRepos === 0 || repoCount === 0) return "Untouched";
  if (activeRepos === undefined)
    return `${repoCount} ${repoCount === 1 ? "repo" : "repos"}`;
  return `${activeRepos}/${repoCount} active`;
}

export interface Template {
  name: string;
  description: string;
}

export interface Base {
  alias: string;
  path: string;
  default_branch: string;
  submodules?: boolean;
  exists: boolean;
}

export type StreamFilter = "all" | "mine" | "agents" | "idle" | "dirty";

type Envelope<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: { code: string; message: string; details?: { repos?: string[] } };
    };

export class WorkstreamError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "WorkstreamError";
  }
}

/** The workstream binary could not be found on this Mac. */
export class MissingCliError extends Error {
  constructor() {
    super(
      "Workstream was not found. Install the CLI or set Workstream Binary in preferences.",
    );
    this.name = "MissingCliError";
  }
}

export function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/")
    ? join(homedir(), path.slice(2))
    : path;
}

const searchPath = [
  ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
];

export async function findExecutable(
  name: string,
  fallbacks: string[] = [],
): Promise<string | undefined> {
  const paths = isAbsolute(name)
    ? [name]
    : [...searchPath.map((dir) => join(dir, name)), ...fallbacks];
  for (const path of new Set(paths)) {
    try {
      if (!(await stat(path)).isFile()) continue;
      await access(path, constants.X_OK);
      return path;
    } catch {
      // Try the next installed location.
    }
  }
}

function absoluteSetting(path: string, title: string): string {
  const expanded = expandHome(path.trim());
  if (!isAbsolute(expanded))
    throw new Error(`${title} must be an absolute path.`);
  return expanded;
}

export async function workstream<T>(
  settings: Settings,
  args: string[],
  timeout?: number,
): Promise<T> {
  const requested = settings.binaryPath?.trim() || process.env.WORKSTREAM_BIN;
  const binary = requested
    ? await findExecutable(absoluteSetting(requested, "Workstream Binary"))
    : await findExecutable("workstream", [
        ...(process.env.GOBIN ? [join(process.env.GOBIN, "workstream")] : []),
        ...(process.env.GOPATH ?? "")
          .split(delimiter)
          .filter(Boolean)
          .map((dir) => join(dir, "bin", "workstream")),
        join(homedir(), "go", "bin", "workstream"),
        join(homedir(), ".local", "bin", "workstream"),
      ]);
  if (!binary) throw new MissingCliError();

  const config = settings.configPath?.trim() || process.env.WORKSTREAM_CONFIG;
  const flags = config
    ? ["--config", absoluteSetting(config, "Workstream Config")]
    : [];
  let stdout: string;
  try {
    ({ stdout } = await execute(binary, ["--json", ...flags, ...args], {
      env: { ...process.env, PATH: searchPath.join(delimiter) },
      maxBuffer: 4 * 1024 * 1024,
      timeout,
      killSignal: timeout ? "SIGKILL" : undefined,
    }));
  } catch (error) {
    // Workstream writes its error envelope to stdout before returning a nonzero exit code.
    if (
      !(error instanceof Error) ||
      (timeout && "killed" in error && error.killed) ||
      !("stdout" in error) ||
      typeof error.stdout !== "string" ||
      !error.stdout.trim()
    ) {
      throw new Error(
        `Could not run Workstream: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    stdout = error.stdout;
  }

  let result: Envelope<T>;
  try {
    result = JSON.parse(stdout);
  } catch {
    throw new Error(
      "Workstream did not return valid JSON. Check the configured binary.",
    );
  }
  if (
    !result ||
    typeof result.ok !== "boolean" ||
    (!result.ok && !result.error?.message)
  ) {
    throw new Error(
      "Workstream returned an unexpected response. Check the configured binary.",
    );
  }
  if (!result.ok) {
    const repos = result.error.details?.repos;
    const message = repos?.length
      ? `${result.error.message} (${repos.join(", ")})`
      : result.error.message;
    throw new WorkstreamError(result.error.code, message);
  }
  return result.data;
}

export function ownerArgs(settings: Settings): string[] {
  return settings.owner?.trim() ? ["--by", settings.owner.trim()] : [];
}

export const listStreams = (settings: Settings) =>
  workstream<StreamSummary[]>(settings, ["list"]);

export async function listStreamMetadata(settings: Settings, timeout?: number) {
  try {
    return await workstream<StreamInfo[]>(
      settings,
      ["list", "--metadata-only"],
      timeout,
    );
  } catch (error) {
    if (unknownFlag(error, "--metadata-only")) {
      return undefined;
    }
    throw error;
  }
}

function unknownFlag(error: unknown, flag: string) {
  return (
    error instanceof WorkstreamError &&
    error.code === "INVALID_INPUT" &&
    error.message.includes(`unknown flag: ${flag}`)
  );
}

export function mergeStreamStatus(
  metadata: StreamInfo[],
  summaries: StreamSummary[] | undefined,
): StreamListItem[] {
  const byPath = new Map(summaries?.map((summary) => [summary.path, summary]));
  return metadata.map((info) => {
    const summary = byPath.get(info.path);
    return summary?.repo_count === info.repo_count
      ? { ...summary, ...info }
      : info;
  });
}

export const readStatus = (settings: Settings, name: string) =>
  workstream<StreamStatus>(settings, ["status", "--", name]);

export async function readPaths(
  settings: Settings,
  name: string,
): Promise<StreamPaths> {
  try {
    return await workstream<StreamPaths>(settings, [
      "path",
      "--repos",
      "--",
      name,
    ]);
  } catch (error) {
    if (!unknownFlag(error, "--repos")) throw error;
    const status = await readStatus(settings, name);
    return { path: status.path, repos: status.repos.map((repo) => repo.path) };
  }
}
export const listTemplates = (settings: Settings) =>
  workstream<Template[]>(settings, ["template", "list"]);
export const listBases = (settings: Settings) =>
  workstream<Base[]>(settings, ["base", "list"]);

export function filterStreams<T extends StreamListItem>(
  streams: T[],
  filter: StreamFilter,
  owner?: string,
): T[] {
  const mine = owner?.trim();
  switch (filter) {
    case "mine":
      return mine ? streams.filter((s) => s.owner === mine) : streams;
    case "agents":
      return streams.filter((s) => s.owner.startsWith("agent:"));
    case "idle":
      return streams.filter((s) => s.owner === "idle");
    case "dirty":
      return streams.filter((s) => s.clean === false);
    default:
      return streams;
  }
}

export function relativeTime(iso: string, now = Date.now()): string {
  const ms = now - Date.parse(iso);
  if (Number.isNaN(ms) || ms < 0) return iso;
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function createArgs(
  name: string,
  template: string,
  branch: string,
  owner: string,
): string[] {
  return [
    "new",
    ...(template ? ["--template", template] : []),
    ...(branch ? ["--branch", branch] : []),
    ...(owner ? ["--lease", owner] : []),
    "--",
    name,
  ];
}
