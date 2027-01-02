import { execFile } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { BrowserEntry } from "../types";
import { isProfileId } from "./profiles";
import { browserDefinition } from "./registry";

const executeFile = promisify(execFile);
type Command = (
  file: string,
  args: string[],
) => Promise<{ stdout: string; stderr?: string }>;
const runCommand: Command = (file, args) =>
  executeFile(file, args, { timeout: 2000, maxBuffer: 1024 * 1024 });

// Raycast 不一定继承终端的 PATH。优先使用 ego lite 在 macOS 注册的 CLI。
const cli = path.join(homedir(), ".local/bin/ego-browser");
const prefix = "blazwitcher-spaces:";
const listSpaces = `
const spaces = await listTaskSpaces();
console.log("${prefix}" + JSON.stringify(spaces.map(({ id, name, profileId, recentTabTitles, pinned, ownership }) =>
  ({ id, name, profileId, recentTabTitles, pinned, ownership }))));
`;

function parseSpaces(output: string) {
  // 0.6.5 的 CLI 将 console.log 发到 stderr。只取带标识的结果行。
  const line = output.split("\n").find((value) => value.startsWith(prefix));
  if (!line) throw new Error("Missing Space list.");
  const rows: unknown = JSON.parse(line.slice(prefix.length));
  if (!Array.isArray(rows)) throw new Error("Invalid Space list.");
  const entries: BrowserEntry[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    if (!Number.isSafeInteger(row?.id) || row.id < 0 || seen.has(row.id))
      continue;
    seen.add(row.id);
    const name =
      typeof row.name === "string" && row.name.trim() ? row.name : "";
    const titles = Array.isArray(row.recentTabTitles)
      ? row.recentTabTitles.filter(
          (title: unknown) => typeof title === "string" && title.trim(),
        )
      : [];
    entries.push({
      browserId: "egolite",
      source: "tab",
      id: `space:${row.id}`,
      spaceId: row.id,
      spaceName: name,
      ...(typeof row.profileId === "string" &&
        isProfileId(row.profileId) && { spaceProfileId: row.profileId }),
      ...(row.pinned === true && { spacePinned: true }),
      ...((row.ownership === "user" ||
        row.ownership === "agent" ||
        row.ownership === "agentDelegatedToUser") && {
        spaceOwnership: row.ownership,
      }),
      spaceRecentTitles: titles,
      title: name || `Space #${row.id}`,
      url: "",
    });
  }
  return {
    entries,
    warnings:
      entries.length === rows.length ? [] : ["Some Spaces could not be read."],
  };
}

export async function readSpaces(
  run: Command = runCommand,
): Promise<{ entries: BrowserEntry[]; warnings: string[] }> {
  // CLI 可能唤起浏览器。仅当本用户的主进程存在时才调用它。
  try {
    const { stdout } = await run("/usr/bin/pgrep", [
      "-x",
      "-u",
      String(process.getuid!()),
      browserDefinition("egolite").name,
    ]);
    if (!stdout.trim()) return { entries: [], warnings: [] };
  } catch (error) {
    return {
      entries: [],
      warnings:
        (error as { code?: number }).code === 1
          ? []
          : ["Could not check whether the browser is running."],
    };
  }
  try {
    const args = ["nodejs", "-e", listSpaces];
    const { stdout, stderr = "" } = await run(cli, args).catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return run("ego-browser", args);
    });
    return parseSpaces(`${stdout}\n${stderr}`);
  } catch (error) {
    // CLI 的错误信息可能带完整输出，不能上报给 UI 或日志。
    return {
      entries: [],
      warnings: [
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? "Install the ego-browser CLI to search Spaces."
          : "Could not read Spaces with ego-browser.",
      ],
    };
  }
}

// The CLI identifies Spaces, SNSS identifies windows. Match only within a
// profile. Never synthesize a tab from a title or rely on the CLI list order.
function matchesRecentTitles(tabs: BrowserEntry[], titles: string[]) {
  if (!titles.length) return false;
  const available = tabs.map(({ title, url }) =>
    title === url ? url.replace(/^https?:\/\/(www\.)?/i, "") : title,
  );
  for (const title of titles) {
    const index = available.indexOf(title);
    if (index < 0) return false;
    available.splice(index, 1);
  }
  return true;
}

export function linkSpaceTabs(tabs: BrowserEntry[], spaces: BrowserEntry[]) {
  const windows = new Map<string, BrowserEntry[]>();
  for (const tab of tabs) {
    if (
      tab.incognito ||
      !tab.profile ||
      !tab.windowId ||
      tab.egoWindowName === undefined
    )
      continue;
    const key = JSON.stringify([tab.profile.id, tab.windowId]);
    const group = windows.get(key) ?? [];
    group.push(tab);
    windows.set(key, group);
  }
  const candidates = new Map<BrowserEntry, BrowserEntry[][]>();
  const claims = new Map<BrowserEntry[], number>();
  for (const space of spaces) {
    if (!space.spaceProfileId) continue;
    const named = [...windows.values()].filter(
      ([tab]) =>
        tab.profile?.id === space.spaceProfileId &&
        tab.egoWindowName === space.spaceName,
    );
    // A unique explicit name survives a site's title changing after restore.
    // For unnamed and duplicate Spaces require the complete recent-title sample,
    // including repetitions, and a unique match in both directions.
    const uniqueName =
      space.spaceName &&
      named.length === 1 &&
      !spaces.some(
        (other) =>
          other !== space &&
          other.spaceProfileId === space.spaceProfileId &&
          other.spaceName === space.spaceName,
      );
    const matching = uniqueName
      ? named
      : named.filter((group) =>
          matchesRecentTitles(group, space.spaceRecentTitles ?? []),
        );
    candidates.set(space, matching);
    for (const group of matching)
      claims.set(group, (claims.get(group) ?? 0) + 1);
  }
  const linked = new Map<BrowserEntry, BrowserEntry>();
  const summaries = spaces.map((space) => {
    const groups = candidates.get(space);
    if (groups?.length !== 1 || claims.get(groups[0]) !== 1) return space;
    for (const tab of groups[0])
      linked.set(tab, {
        ...tab,
        spaceId: space.spaceId,
        spaceName: space.spaceName,
      });
    return { ...space, spaceTabCount: groups[0].length };
  });
  return { tabs: tabs.map((tab) => linked.get(tab) ?? tab), spaces: summaries };
}
