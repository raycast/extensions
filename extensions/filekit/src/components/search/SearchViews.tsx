import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  showHUD,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { useRef, useState } from "react";
import { conflictHandlers } from "../../lib/create-flow";
import { removeItems, selectInFinder } from "../../lib/actions/organize-flows";
import { tildePath } from "../../lib/actions/paths";
import { findBrokenLinks, findIdenticalFolders } from "../../lib/analyze/cleanup";
import { formatBytes } from "../../lib/archive/entries";
import { showFailure } from "../../lib/feedback";
import { createFile } from "../../lib/filesystem/create";
import { parseSize } from "../../lib/filter/filter";
import { type FileKind, KIND_ORDER } from "../../lib/kinds";
import type { Preferences } from "../../lib/prefs";
import {
  type AdvancedQuery,
  type Condition,
  describeQuery,
  exportResults,
  runAdvancedSearch,
  type SearchHit,
  smartFolderPlist,
  validateQuery,
} from "../../lib/search/query";
import { createSavedSearchStore, newSavedSearch } from "../../lib/search/saved";
import { imageHashes, similarImageGroups, similarNameGroups } from "../../lib/search/similar";
import { scanAll } from "../../lib/scan/walk";
import { raycastStorage } from "../../lib/storage/kv";
import { FileActionsList } from "../FileActionsList";
import { isOcrImage } from "../pdf/PdfToolkit";

interface Values {
  folders: string[];
  match: "all" | "any";
  nameOp: string;
  name: string;
  extensions: string;
  kinds: string[];
  sizeOp: string;
  size: string;
  modifiedOp: string;
  modified: string;
  createdOp: string;
  created: string;
  contentOp: string;
  content: string;
  tag: string;
  pathOp: string;
  path: string;
  checksum: string;
  archiveEntry: string;
  includeHidden: boolean;
  includeFolders: boolean;
}

/** Turns the form into a query; returns an error message for the field that's wrong. */
export function queryFromValues(v: Values): { query?: AdvancedQuery; error?: string } {
  const c: Condition[] = [];
  if (v.name.trim()) c.push({ field: "name", op: v.nameOp as "contains", value: v.name.trim() });
  const exts = v.extensions
    .split(/[\s,]+/)
    .map((e) => e.replace(/^\./, "").toLowerCase())
    .filter(Boolean);
  if (exts.length) c.push({ field: "extension", values: exts });
  if (v.kinds.length) c.push({ field: "kind", values: v.kinds as FileKind[] });
  if (v.size.trim()) {
    const bytes = parseSize(v.size);
    if (bytes === undefined) return { error: "Size: use a value like 10 MB" };
    c.push({ field: "size", op: v.sizeOp as "gt", bytes });
  }
  for (const [field, op, value] of [
    ["modified", v.modifiedOp, v.modified],
    ["created", v.createdOp, v.created],
  ] as const) {
    if (!value.trim()) continue;
    const days = Number(value);
    if (!Number.isFinite(days) || days < 0)
      return { error: `${field === "modified" ? "Modified" : "Created"}: enter a number of days` };
    c.push({ field, op: op as "within", days });
  }
  if (v.content.trim()) c.push({ field: "content", op: v.contentOp as "contains", value: v.content.trim() });
  if (v.tag.trim()) c.push({ field: "tag", value: v.tag.trim() });
  if (v.path.trim()) c.push({ field: "path", op: v.pathOp as "contains", value: v.path.trim() });
  if (v.checksum.trim()) c.push({ field: "checksum", value: v.checksum.trim().toLowerCase() });
  if (v.archiveEntry.trim()) c.push({ field: "archive-entry", value: v.archiveEntry.trim() });
  const query: AdvancedQuery = {
    folders: v.folders,
    match: v.match,
    conditions: c,
    ...(v.includeHidden ? { includeHidden: true } : {}),
    ...(v.includeFolders ? { includeFolders: true } : {}),
  };
  const problem = validateQuery(query);
  return problem ? { error: problem } : { query };
}

function SaveSearchForm({ query, onSaved }: { query: AdvancedQuery; onSaved?: () => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Save Search"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Search"
            icon={Icon.SaveDocument}
            onSubmit={async (v: { name: string }) => {
              if (!v.name.trim()) return;
              await createSavedSearchStore(raycastStorage).update((list) => [...list, newSavedSearch(v.name, query)]);
              await showToast({
                style: Toast.Style.Success,
                title: "Search saved",
                message: "Find it in Search Files",
              });
              onSaved?.();
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="Old invoices, Big videos…" autoFocus />
      <Form.Description title="Finds" text={describeQuery(query)} />
    </Form>
  );
}

/** Conditions as form fields; empty fields are ignored. */
export function AdvancedSearchForm({ prefs, initialFolder }: { prefs: Preferences; initialFolder?: string }) {
  const { push } = useNavigation();
  const [error, setError] = useState<string>();
  const submit = (values: Values, save = false) => {
    const { query, error: problem } = queryFromValues(values);
    if (!query) return setError(problem);
    push(save ? <SaveSearchForm query={query} /> : <SearchResultsView query={query} prefs={prefs} />);
  };
  return (
    <Form
      navigationTitle="Advanced Search"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Search" icon={Icon.MagnifyingGlass} onSubmit={(v: Values) => submit(v)} />
          <Action.SubmitForm
            title="Save Search…"
            icon={Icon.SaveDocument}
            shortcut={Keyboard.Shortcut.Common.Save}
            onSubmit={(v: Values) => submit(v, true)}
          />
        </ActionPanel>
      }
    >
      {error && <Form.Description title="⚠︎" text={error} />}
      <Form.FilePicker
        id="folders"
        title="Look In"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection
        defaultValue={[initialFolder ?? homedir()]}
      />
      <Form.Dropdown id="match" title="Match" defaultValue="all">
        <Form.Dropdown.Item value="all" title="All of these" />
        <Form.Dropdown.Item value="any" title="Any of these" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown id="nameOp" title="Name" defaultValue="contains">
        <Form.Dropdown.Item value="contains" title="contains" />
        <Form.Dropdown.Item value="is" title="is" />
        <Form.Dropdown.Item value="starts" title="starts with" />
        <Form.Dropdown.Item value="ends" title="ends with" />
        <Form.Dropdown.Item value="regex" title="matches pattern" />
      </Form.Dropdown>
      <Form.TextField id="name" title="" placeholder="invoice" />
      <Form.TextField id="extensions" title="Extension" placeholder="pdf, docx" />
      <Form.TagPicker id="kinds" title="Kind">
        {KIND_ORDER.map((k) => (
          <Form.TagPicker.Item key={k} value={k} title={k} />
        ))}
      </Form.TagPicker>
      <Form.Dropdown id="sizeOp" title="Size" defaultValue="gt">
        <Form.Dropdown.Item value="gt" title="larger than" />
        <Form.Dropdown.Item value="lt" title="smaller than" />
      </Form.Dropdown>
      <Form.TextField id="size" title="" placeholder="10 MB" />
      <Form.Dropdown id="modifiedOp" title="Modified" defaultValue="older">
        <Form.Dropdown.Item value="older" title="more than … days ago" />
        <Form.Dropdown.Item value="within" title="within the last … days" />
      </Form.Dropdown>
      <Form.TextField id="modified" title="" placeholder="30" />
      <Form.Dropdown id="createdOp" title="Created" defaultValue="within">
        <Form.Dropdown.Item value="within" title="within the last … days" />
        <Form.Dropdown.Item value="older" title="more than … days ago" />
      </Form.Dropdown>
      <Form.TextField id="created" title="" placeholder="7" />
      <Form.Separator />
      <Form.Dropdown id="contentOp" title="Contents" defaultValue="contains">
        <Form.Dropdown.Item value="contains" title="contain text" />
        <Form.Dropdown.Item value="regex" title="match pattern" />
      </Form.Dropdown>
      <Form.TextField
        id="content"
        title=""
        placeholder="Total due"
        info="Text files and PDFs up to 5 MB, or anything Spotlight has indexed"
      />
      <Form.TextField id="tag" title="Tag" placeholder="Red, Work…" />
      <Form.Dropdown id="pathOp" title="Path" defaultValue="excludes">
        <Form.Dropdown.Item value="excludes" title="doesn't contain" />
        <Form.Dropdown.Item value="contains" title="contains" />
      </Form.Dropdown>
      <Form.TextField id="path" title="" placeholder="node_modules" />
      <Form.TextField id="checksum" title="Checksum" placeholder="SHA-256, SHA-1 or MD5" />
      <Form.TextField id="archiveEntry" title="Inside Archives" placeholder="A name inside zip or tar files" />
      <Form.Checkbox id="includeHidden" label="Include hidden files" defaultValue={false} />
      <Form.Checkbox id="includeFolders" label="Include folders" defaultValue={false} />
      <Form.Description text="Uses Spotlight when it can answer, and scans the folders otherwise. Empty fields are ignored." />
    </Form>
  );
}

async function exportTo(hits: SearchHit[], format: "csv" | "json" | "md", prefs: Preferences) {
  try {
    const date = new Date().toISOString().slice(0, 10);
    const r = await createFile(
      {
        dir: join(homedir(), "Downloads"),
        name: `Search Results ${date}.${format}`,
        content: exportResults(hits, format),
      },
      { ...conflictHandlers(prefs), policy: "keep-both" },
    );
    if (r.status === "created") {
      await showInFinder(r.path);
      await showHUD(`Saved ${hits.length} results to Downloads`);
    }
  } catch (e) {
    await showFailure(e);
  }
}

async function saveSmartFolder(query: AdvancedQuery, name: string, prefs: Preferences) {
  const plist = smartFolderPlist(query);
  if (!plist) return;
  try {
    const r = await createFile(
      { dir: join(homedir(), "Library", "Saved Searches"), name: `${name}.savedSearch`, content: plist },
      { ...conflictHandlers(prefs), policy: "keep-both" },
    );
    if (r.status === "created") {
      await showInFinder(r.path);
      await showHUD("Saved a Smart Folder: drag it to Finder's sidebar to keep it handy");
    }
  } catch (e) {
    await showFailure(e, "Couldn't save the Smart Folder");
  }
}

/** Results of an advanced search, with actions on one file or all of them. */
export function SearchResultsView({ query, prefs, name }: { query: AdvancedQuery; prefs: Preferences; name?: string }) {
  const { push } = useNavigation();
  const [count, setCount] = useState(0);
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (q: AdvancedQuery) => runAdvancedSearch(q, { signal: abortable.current?.signal, onProgress: setCount }),
    [query],
    { abortable, onError: () => undefined },
  );
  const hits = data?.hits ?? [];
  const paths = hits.map((h) => h.path);
  const smart = smartFolderPlist(query) !== undefined;
  const summary = data
    ? `${hits.length.toLocaleString()}${data.truncated ? "+" : ""} ${hits.length === 1 ? "file" : "files"} · ${formatBytes(data.totalBytes)} · ${data.engine === "spotlight" ? "Spotlight" : "scanned"}`
    : `Searching… ${count ? `${count.toLocaleString()} items checked` : ""}`;

  const allActions = (
    <ActionPanel.Section title={`All ${hits.length} Results`}>
      <Action.Push
        title="File Actions on All Results"
        icon={{ source: "file-actions.png" }}
        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        target={<FileActionsList paths={paths} />}
      />
      <Action title="Select in Finder" icon={Icon.Finder} onAction={() => selectInFinder(paths).catch(showFailure)} />
      <Action.CopyToClipboard title="Copy All Paths" content={paths.join("\n")} />
      <Action title="Export as CSV" icon={Icon.Download} onAction={() => exportTo(hits, "csv", prefs)} />
      <Action title="Export as JSON" icon={Icon.Download} onAction={() => exportTo(hits, "json", prefs)} />
      <Action title="Export as Markdown" icon={Icon.Download} onAction={() => exportTo(hits, "md", prefs)} />
      {!name && (
        <Action
          title="Save Search…"
          icon={Icon.SaveDocument}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={() => push(<SaveSearchForm query={query} />)}
        />
      )}
      {smart && (
        <Action
          title="Save as Finder Smart Folder"
          icon={Icon.Folder}
          onAction={() => saveSmartFolder(query, name ?? "FileKit Search", prefs)}
        />
      )}
      <Action
        title="Search Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  return (
    <List isLoading={isLoading} navigationTitle={name ?? "Search Results"} searchBarPlaceholder={`Filter · ${summary}`}>
      <List.EmptyView
        icon={{ source: "search-files.png" }}
        title={error ? "Couldn't search" : isLoading ? "Searching…" : "No files found"}
        description={error?.message ?? describeQuery(query)}
      />
      {hits.length > 0 && (
        <List.Section title={summary} subtitle={describeQuery(query)}>
          {hits.map((h) => (
            <List.Item
              key={h.path}
              title={basename(h.path)}
              subtitle={h.detail ?? tildePath(dirname(h.path))}
              icon={{ fileIcon: h.path }}
              quickLook={{ path: h.path }}
              keywords={[tildePath(dirname(h.path))]}
              accessories={[
                ...(h.isDir ? [] : [{ text: formatBytes(h.size) }]),
                { date: new Date(h.mtimeMs), tooltip: "Modified" },
              ]}
              actions={
                <ActionPanel>
                  <Action.Open title="Open" target={h.path} />
                  <Action.ShowInFinder path={h.path} />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                  <Action.Push
                    title="File Actions…"
                    icon={{ source: "file-actions.png" }}
                    target={<FileActionsList paths={[h.path]} />}
                  />
                  <Action.CopyToClipboard title="Copy Path" content={h.path} shortcut={Keyboard.Shortcut.Common.Copy} />
                  {allActions}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

type SimilarMode = "images" | "names" | "folders" | "broken";

const SIMILAR_LABELS: Record<SimilarMode, string> = {
  images: "Similar Images",
  names: "Similar Names",
  folders: "Identical Folders",
  broken: "Broken Links",
};

async function findSimilar(
  root: string,
  mode: SimilarMode,
  signal?: AbortSignal,
): Promise<{ groups: string[][]; sizes: Map<string, number> }> {
  const sizes = new Map<string, number>();
  if (mode === "folders") {
    const { groups } = await findIdenticalFolders(root, { signal });
    for (const g of groups) for (const f of g) sizes.set(f.path, f.size);
    return { groups: groups.map((g) => g.map((f) => f.path)), sizes };
  }
  if (mode === "broken") {
    const { entries } = await findBrokenLinks(root, { signal });
    return { groups: entries.length ? [entries.map((e) => e.path)] : [], sizes };
  }
  const { entries } = await scanAll(root, { signal });
  const files = entries.filter((e) => !e.isDir && !e.isLink);
  for (const f of files) sizes.set(f.path, f.size);
  if (mode === "names") return { groups: similarNameGroups(files.map((f) => f.path)), sizes };
  const images = files.filter((f) => isOcrImage(f.path)).slice(0, 5000);
  return {
    groups: similarImageGroups(
      await imageHashes(
        images.map((f) => f.path),
        signal,
      ),
    ),
    sizes,
  };
}

/** Near-duplicates that exact matching misses: resized photos, renamed copies, copied folders, dead links. */
export function SimilarView({
  root,
  prefs,
  initialMode = "images",
}: {
  root: string;
  prefs: Preferences;
  initialMode?: SimilarMode;
}) {
  const [mode, setMode] = useState<SimilarMode>(initialMode);
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (dir: string, m: SimilarMode) => findSimilar(dir, m, abortable.current?.signal),
    [root, mode],
    { abortable, onError: () => undefined },
  );
  const groups = data?.groups ?? [];
  const remove = async (paths: string[], how: "trash" | "review") => {
    try {
      if (await removeItems(paths, how, prefs)) revalidate();
    } catch (e) {
      await showFailure(e);
    }
  };
  return (
    <List
      searchBarPlaceholder="Search similar files…"
      isLoading={isLoading}
      navigationTitle={`${SIMILAR_LABELS[mode]} in ${basename(root)}`}
      searchBarAccessory={
        <List.Dropdown tooltip="Find" value={mode} onChange={(v) => setMode(v as SimilarMode)}>
          {(Object.keys(SIMILAR_LABELS) as SimilarMode[]).map((m) => (
            <List.Dropdown.Item key={m} value={m} title={SIMILAR_LABELS[m]} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={{ source: "find-duplicates.png" }}
        title={error ? "Couldn't finish" : isLoading ? "Looking…" : `No ${SIMILAR_LABELS[mode].toLowerCase()}`}
        description={error?.message ?? tildePath(root)}
      />
      {groups.map((g, i) => (
        <List.Section
          key={`${mode}-${i}`}
          title={mode === "broken" ? `${g.length} links point nowhere` : `${g.length} alike`}
        >
          {g.map((p) => (
            <List.Item
              key={p}
              title={basename(p)}
              subtitle={tildePath(dirname(p))}
              icon={mode === "broken" ? { source: Icon.Link, tintColor: Color.Red } : { fileIcon: p }}
              quickLook={mode === "broken" ? undefined : { path: p }}
              accessories={data?.sizes.get(p) !== undefined ? [{ text: formatBytes(data.sizes.get(p) ?? 0) }] : []}
              actions={
                <ActionPanel>
                  <Action.ShowInFinder path={p} />
                  {mode !== "broken" && <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />}
                  <Action title="Move to Review Folder" icon={Icon.Tray} onAction={() => remove([p], "review")} />
                  <Action
                    title="Move to Trash"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => remove([p], "trash")}
                  />
                  {mode === "broken" && (
                    <Action
                      title="Move All Broken Links to Trash"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => remove(g, "trash")}
                    />
                  )}
                  <Action.CopyToClipboard title="Copy Path" content={p} shortcut={Keyboard.Shortcut.Common.Copy} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
