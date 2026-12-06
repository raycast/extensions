import { Action, ActionPanel, Detail, Icon, Keyboard, showHUD, showInFinder, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { useRef } from "react";
import { recordOperation } from "../../lib/actions/flows";
import { bar } from "../../lib/analyze/folder";
import { conflictHandlers } from "../../lib/create-flow";
import { inspectProject, type ProjectReport } from "../../lib/dev/inspect";
import { createSnapshot } from "../../lib/dev/snapshot";
import { showFailure } from "../../lib/feedback";
import { fingerprint } from "../../lib/filesystem/stat";
import type { Preferences } from "../../lib/prefs";
import { EnvView } from "./EnvView";
import { SearchView } from "./SearchView";
import { TreeView } from "./TreeView";

function reportMarkdown(r: ProjectReport): string {
  const total = r.lines || 1;
  const langs = r.languages
    .slice(0, 12)
    .map(
      (l) =>
        `| ${l.language} | ${l.files} | ${l.lines.toLocaleString()} | \`${bar(l.lines / total, 14)}\` ${((l.lines / total) * 100).toFixed(1)}% |`,
    );
  const deps = r.dependencies.map(
    (d) =>
      `**${d.source}** — ${d.runtime.length} runtime${d.dev.length ? `, ${d.dev.length} dev` : ""}\n\n${[...d.runtime.slice(0, 40)].map((x) => `\`${x}\``).join(" ")}${d.runtime.length > 40 ? " …" : ""}`,
  );
  return [
    `# ${r.name}`,
    "",
    "| Language | Files | Lines | Share |",
    "| --- | ---: | ---: | --- |",
    ...langs,
    "",
    "## Dependencies",
    "",
    deps.length
      ? deps.join("\n\n")
      : "_No known manifest (package.json, pyproject.toml, requirements.txt, go.mod, Cargo.toml)._",
    ...(r.truncated ? ["", "> Stopped after 100,000 items."] : []),
  ].join("\n");
}

async function snapshot(root: string, prefs: Preferences) {
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Snapshotting ${basename(root)}…`,
    primaryAction: { title: "Cancel", onAction: () => controller.abort() },
  });
  try {
    const result = await createSnapshot(
      root,
      join(homedir(), "Downloads"),
      { ...conflictHandlers(prefs), policy: "keep-both" },
      controller.signal,
    );
    const print = await fingerprint(result.path, { tree: true });
    if (print)
      await recordOperation(prefs, "compress", `Snapshot of ${basename(root)}`, [
        { path: result.path, fingerprint: print },
      ]);
    await toast.hide();
    await showInFinder(result.path);
    await showHUD("Saved the snapshot to Downloads");
  } catch (e) {
    await toast.hide();
    await showFailure(e);
  }
}

/** Languages, lines of code and dependencies of a project folder, respecting .gitignore. */
export function ProjectView({ root, prefs }: { root: string; prefs: Preferences }) {
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error } = usePromise(
    (dir: string) => inspectProject(dir, abortable.current?.signal),
    [root],
    { abortable, onError: () => undefined },
  );
  const md = error
    ? `Couldn't inspect the folder: ${error.message}`
    : data
      ? reportMarkdown(data)
      : `# ${basename(root)}\n\nCounting…`;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Inspect ${basename(root)}`}
      markdown={md}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Source Files" text={data.sourceFiles.toLocaleString()} />
            <Detail.Metadata.Label title="Lines of Code" text={data.lines.toLocaleString()} />
            <Detail.Metadata.Label title="All Files" text={data.files.toLocaleString()} />
            <Detail.Metadata.Label
              title="Dependencies"
              text={String(data.dependencies.reduce((a, d) => a + d.runtime.length + d.dev.length, 0))}
            />
            <Detail.Metadata.Separator />
            <Detail.Metadata.TagList title="Manifests">
              {data.manifests.map((m) => (
                <Detail.Metadata.TagList.Item key={m} text={m} />
              ))}
            </Detail.Metadata.TagList>
            <Detail.Metadata.Label title="Git" text={data.hasGit ? "Repository" : "Not a repository"} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Directory Tree"
            icon={{ source: "directory-tree.png" }}
            target={<TreeView root={root} prefs={prefs} />}
          />
          <Action.Push
            title="Search in Project"
            icon={{ source: "search-in-files.png" }}
            shortcut={Keyboard.Shortcut.Common.Duplicate}
            target={<SearchView paths={[root]} prefs={prefs} />}
          />
          {data?.hasEnv && (
            <Action.Push
              title="Inspect .Env"
              icon={Icon.Lock}
              target={<EnvView path={join(root, ".env")} prefs={prefs} />}
            />
          )}
          <Action title="Create Snapshot in Downloads" icon={Icon.Camera} onAction={() => snapshot(root, prefs)} />
          {data && (
            <Action.CopyToClipboard
              title="Copy Report"
              content={reportMarkdown(data)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          <Action.ShowInFinder path={root} />
        </ActionPanel>
      }
    />
  );
}
