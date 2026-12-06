import { Action, ActionPanel, Icon, List, showHUD, showInFinder, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { useRef, useState } from "react";
import { removeItems } from "../lib/actions/organize-flows";
import { tildePath } from "../lib/actions/paths";
import { analyzeFolder, bar, type FolderAnalysis } from "../lib/analyze/folder";
import { analysisCsv, analysisMarkdown } from "../lib/analyze/report";
import { formatBytes } from "../lib/archive/entries";
import { conflictHandlers } from "../lib/create-flow";
import { showFailure } from "../lib/feedback";
import { createFile } from "../lib/filesystem/create";
import type { Preferences } from "../lib/prefs";
import type { ScanEntry } from "../lib/scan/walk";

type Section = "contents" | "kinds" | "extensions" | "largest" | "oldest";

async function exportReport(a: FolderAnalysis, format: "md" | "csv", prefs: Preferences) {
  try {
    const date = new Date().toISOString().slice(0, 10);
    const result = await createFile(
      {
        dir: join(homedir(), "Downloads"),
        name: `${basename(a.root) || "Folder"} analysis ${date}.${format}`,
        content: format === "md" ? analysisMarkdown(a) : analysisCsv(a),
      },
      { ...conflictHandlers(prefs), policy: "keep-both" },
    );
    await showInFinder(result.path);
    await showHUD("Saved the report to Downloads");
  } catch (e) {
    await showFailure(e);
  }
}

export function AnalyzeView({ root, prefs }: { root: string; prefs: Preferences }) {
  const [count, setCount] = useState(0);
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (dir: string) => analyzeFolder(dir, { signal: abortable.current?.signal, onProgress: setCount }),
    [root],
    { abortable, onError: () => undefined },
  );
  const [section, setSection] = useState<Section>("contents");
  const a = data;
  const share = (b: number) => (a && a.bytes ? b / a.bytes : 0);

  const common = a && (
    <>
      <Action title="Export Report as Markdown" icon={Icon.Document} onAction={() => exportReport(a, "md", prefs)} />
      <Action title="Export Report as CSV" icon={Icon.List} onAction={() => exportReport(a, "csv", prefs)} />
      <Action
        title="Scan Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  const fileItem = (f: ScanEntry, accessory: List.Item.Accessory) => (
    <List.Item
      key={f.path}
      title={f.name}
      subtitle={f.rel}
      icon={{ fileIcon: f.path }}
      quickLook={{ path: f.path }}
      accessories={[accessory]}
      actions={
        <ActionPanel>
          <Action.ShowInFinder path={f.path} />
          <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
          <Action
            title="Move to Review Folder"
            icon={Icon.Tray}
            onAction={() =>
              removeItems([f.path], "review", prefs, f.size)
                .then((ok) => {
                  if (ok) revalidate();
                })
                .catch(showFailure)
            }
          />
          <Action
            title="Move to Trash"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={() =>
              removeItems([f.path], "trash", prefs, f.size)
                .then((ok) => {
                  if (ok) revalidate();
                })
                .catch(showFailure)
            }
          />
          {common}
        </ActionPanel>
      }
    />
  );

  const title = a
    ? `${formatBytes(a.bytes)} · ${a.files.toLocaleString()} files · ${a.folders.toLocaleString()} folders${a.stats.truncated ? " (partial)" : ""}`
    : `Scanning… ${count.toLocaleString()} items`;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Analyze ${basename(root) || "/"}`}
      searchBarPlaceholder={title}
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={section} onChange={(v) => setSection(v as Section)}>
          <List.Dropdown.Item value="contents" title="Contents" />
          <List.Dropdown.Item value="kinds" title="Kinds" />
          <List.Dropdown.Item value="extensions" title="Extensions" />
          <List.Dropdown.Item value="largest" title="Largest Files" />
          <List.Dropdown.Item value="oldest" title="Oldest Files" />
        </List.Dropdown>
      }
    >
      {error && <List.EmptyView icon={Icon.Warning} title="Couldn't analyze the folder" description={error.message} />}
      {a && section === "contents" && (
        <List.Section title={tildePath(root)} subtitle={title}>
          {a.children.map((c) => (
            <List.Item
              key={c.path}
              title={c.key}
              icon={{ fileIcon: c.path }}
              subtitle={bar(share(c.bytes))}
              accessories={[{ text: `${(share(c.bytes) * 100).toFixed(1)}%` }, { text: formatBytes(c.bytes) }]}
              actions={
                <ActionPanel>
                  {c.isDir && (
                    <Action.Push
                      title="Analyze Folder"
                      icon={Icon.MagnifyingGlass}
                      target={<AnalyzeView root={c.path} prefs={prefs} />}
                    />
                  )}
                  <Action.ShowInFinder path={c.path} />
                  {common}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {a && (section === "kinds" || section === "extensions") && (
        <List.Section title={section === "kinds" ? "By Kind" : "By Extension"} subtitle={title}>
          {(section === "kinds" ? a.kinds : a.extensions.slice(0, 100)).map((b) => (
            <List.Item
              key={b.key}
              title={section === "kinds" ? b.key : `.${b.key}`}
              icon={Icon.PieChart}
              subtitle={bar(share(b.bytes))}
              accessories={[
                { text: `${b.files.toLocaleString()} files` },
                { text: `${(share(b.bytes) * 100).toFixed(1)}%` },
                { text: formatBytes(b.bytes) },
              ]}
              actions={<ActionPanel>{common}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}
      {a && section === "largest" && (
        <List.Section title="Largest Files">
          {a.largest.map((f) => fileItem(f, { text: formatBytes(f.size) }))}
        </List.Section>
      )}
      {a && section === "oldest" && (
        <List.Section title="Oldest Files (by modification)">
          {a.oldest.map((f) => fileItem(f, { date: new Date(f.mtimeMs) }))}
        </List.Section>
      )}
    </List>
  );
}
