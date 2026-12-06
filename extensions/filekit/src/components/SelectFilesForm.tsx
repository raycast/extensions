import { Action, ActionPanel, Form, Icon, List, useNavigation, Keyboard } from "@raycast/api";
import { useState } from "react";
import { selectInFinder } from "../lib/actions/organize-flows";
import { formatBytes } from "../lib/archive/entries";
import { showFailure } from "../lib/feedback";
import { compileFilter, describeFilter, type FileFilter } from "../lib/filter/filter";
import type { Preferences } from "../lib/prefs";
import { scanAll, type ScanEntry } from "../lib/scan/walk";
import { FileActionsList } from "./FileActionsList";
import { FilterFields, filterFromValues, type FilterValues } from "./FilterFields";
import { WorkflowList } from "./WorkflowList";

function Results({
  root,
  entries,
  filter,
  prefs,
  truncated,
}: {
  root: string;
  entries: ScanEntry[];
  filter: FileFilter;
  prefs: Preferences;
  truncated: boolean;
}) {
  const paths = entries.map((e) => e.path);
  const total = entries.reduce((a, e) => a + e.size, 0);
  const all = (
    <ActionPanel.Section title={`All ${entries.length} results`}>
      <Action title="Select in Finder" icon={Icon.Finder} onAction={() => selectInFinder(paths).catch(showFailure)} />
      <Action.Push
        title="File Actions…"
        icon={{ source: "file-actions.png" }}

        target={<FileActionsList paths={paths} />}
      />
      <Action.Push
        title="Run Workflow…"
        icon={{ source: "run-workflow.png" }}
        target={<WorkflowList prefs={prefs} paths={paths} />}
      />
      <Action.CopyToClipboard title="Copy Paths" content={paths.join("\n")} shortcut={Keyboard.Shortcut.Common.Copy} />
    </ActionPanel.Section>
  );
  return (
    <List
      navigationTitle={`${entries.length} Matching Files`}
      searchBarPlaceholder={`${describeFilter(filter)} · ${formatBytes(total)}${truncated ? " · partial scan" : ""}`}
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No matching files"
        description={`Nothing in ${root} matches: ${describeFilter(filter)}`}
      />
      {entries.map((e) => (
        <List.Item
          key={e.path}
          title={e.name}
          subtitle={e.rel}
          icon={{ fileIcon: e.path }}
          quickLook={{ path: e.path }}
          accessories={[{ date: new Date(e.mtimeMs) }, { text: e.isDir ? "Folder" : formatBytes(e.size) }]}
          actions={
            <ActionPanel>
              {all}
              <ActionPanel.Section title={e.name}>
                <Action.ShowInFinder path={e.path} />
                <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

/** Advanced Selection: describe the files you want, then act on all of them at once. */
export function SelectFilesForm({ root, prefs }: { root: string; prefs: Preferences }) {
  const { push } = useNavigation();
  const [errors, setErrors] = useState<Partial<Record<keyof FilterValues, string>>>({});
  const [busy, setBusy] = useState(false);

  async function submit(v: FilterValues & { folder: string[] }) {
    const parsed = filterFromValues(v);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    const dir = v.folder[0] ?? root;
    setBusy(true);
    try {
      const { entries, stats } = await scanAll(dir, {
        maxDepth: parsed.filter.recursive ? undefined : 0,
        includeHidden: parsed.filter.includeHidden,
      });
      const match = compileFilter(parsed.filter);
      push(
        <Results
          root={dir}
          entries={entries.filter(match)}
          filter={parsed.filter}
          prefs={prefs}
          truncated={stats.truncated}
        />,
      );
    } catch (e) {
      await showFailure(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      navigationTitle="Select Files"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Find Files" icon={Icon.MagnifyingGlass} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Look In"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        defaultValue={[root]}
      />
      <FilterFields errors={errors} />
    </Form>
  );
}
