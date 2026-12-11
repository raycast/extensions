import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { errorMessage, expandHome, run } from "../lib/util";

type Repo = {
  name: string;
  path: string;
  branch: string;
  changed: number;
  untracked: number;
  ahead: number;
  behind: number;
  hasUpstream: boolean;
  error?: string;
};

const MAX_ITEMS = 12;

function parseStatus(name: string, path: string, output: string): Repo {
  const [header = "", ...lines] = output.split("\n").filter(Boolean);
  const head = header.replace(/^## /, "");
  let branch = head.split("...")[0].split(" ")[0];
  if (head.startsWith("No commits yet on ")) branch = head.slice("No commits yet on ".length);
  if (head.startsWith("HEAD (no branch)")) branch = "detached";
  return {
    name,
    path,
    branch,
    changed: lines.filter((l) => !l.startsWith("??")).length,
    untracked: lines.filter((l) => l.startsWith("??")).length,
    ahead: Number(/ahead (\d+)/.exec(head)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(head)?.[1] ?? 0),
    hasUpstream: head.includes("...") && !head.includes("[gone]"),
  };
}

// execFile errors start with "Command failed: <command>"; git's own explanation follows on the next lines.
function scanError(e: unknown): string {
  const lines = errorMessage(e)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return (lines.length > 1 ? lines.slice(1) : lines).join(" ");
}

async function loadRepos(root: string): Promise<Repo[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => ({ name: e.name, path: join(root, e.name) }))
    .filter((d) => existsSync(join(d.path, ".git")));

  const repos = await Promise.all(
    dirs.map(async (d) => {
      try {
        const out = await run("/usr/bin/git", [
          "--no-optional-locks",
          "-C",
          d.path,
          "status",
          "--porcelain=v1",
          "-b",
          "--untracked-files=all",
        ]);
        return parseStatus(d.name, d.path, out);
      } catch (e) {
        const failed: Repo = {
          name: d.name,
          path: d.path,
          branch: "",
          changed: 0,
          untracked: 0,
          ahead: 0,
          behind: 0,
          hasUpstream: false,
          error: scanError(e),
        };
        return failed;
      }
    }),
  );

  // Failed scans sort first so they can't pass for clean repos.
  const score = (r: Repo) => (r.error ? Infinity : r.changed + r.untracked + r.ahead * 2 + r.behind);
  return repos.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

const DEFAULT_BRANCHES = new Set(["main", "master"]);

function accessories(repo: Repo): Widget.Accessory[] {
  if (repo.error) return [{ text: { value: "scan failed", color: Color.Red }, tooltip: repo.error }];
  const out: Widget.Accessory[] = [];
  const dirty = repo.changed + repo.untracked;
  if (dirty > 0) {
    out.push({
      text: { value: `±${dirty}`, color: Color.Orange },
      tooltip: `${repo.changed} modified or staged, ${repo.untracked} untracked`,
    });
  }
  if (repo.ahead > 0) {
    out.push({ text: { value: `↑${repo.ahead}`, color: Color.Blue }, tooltip: `${repo.ahead} commits not pushed` });
  }
  if (repo.behind > 0) {
    out.push({
      text: { value: `↓${repo.behind}`, color: Color.Purple },
      tooltip: `${repo.behind} commits behind (as of the last fetch)`,
    });
  }
  return out;
}

function rowIcon(repo: Repo): Widget.List.Item.Props["icon"] {
  if (repo.error) {
    return {
      value: { source: Icon.ExclamationMark, tintColor: Color.Red },
      tooltip: `git status failed: ${repo.error}`,
    };
  }
  const pending = repo.changed + repo.untracked + repo.ahead + repo.behind > 0;
  const upstream = repo.hasUpstream ? "" : " · no upstream";
  return pending
    ? { value: { source: Icon.CircleFilled, tintColor: Color.Orange }, tooltip: `${repo.branch}${upstream}` }
    : { value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: `${repo.branch} · clean${upstream}` };
}

export default function RepoPulse() {
  const prefs = getPreferenceValues<Preferences.Widgets.RepoPulse>();
  const root = expandHome(prefs.projectsDir, "~");
  const { data, isLoading, error, revalidate } = useCachedPromise(loadRepos, [root]);

  const showClean = prefs.showClean ?? true;
  const repos = (data ?? [])
    .filter((r) => showClean || r.error || r.changed + r.untracked + r.ahead + r.behind > 0)
    .slice(0, MAX_ITEMS);

  const cardActions = (
    <ActionPanel>
      <Action.Open title="Open Projects Folder" target={root} icon={Icon.Folder} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={cardActions}>
      {error ? (
        <Widget.EmptyState title="Couldn't read repos" subtitle={errorMessage(error)} />
      ) : (
        <Widget.EmptyState title="All clean" subtitle={`No repos with pending work in ${root}`} />
      )}
      {repos.map((repo) => (
        <Widget.List.Item
          key={repo.path}
          id={repo.path}
          title={repo.name}
          subtitle={!repo.branch || DEFAULT_BRANCHES.has(repo.branch) ? undefined : repo.branch}
          icon={rowIcon(repo)}
          accessories={accessories(repo)}
          actions={
            <ActionPanel>
              {prefs.openWith ? (
                <Action.Open title={`Open in ${prefs.openWith.name}`} target={repo.path} application={prefs.openWith} />
              ) : (
                <Action.Open title="Open in Finder" target={repo.path} icon={Icon.Finder} />
              )}
              <Action.Open
                title="Open in Terminal"
                target={repo.path}
                application="com.apple.Terminal"
                icon={Icon.Terminal}
              />
              <Action.CopyToClipboard title="Copy Path" content={repo.path} />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
