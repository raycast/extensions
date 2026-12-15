import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  closeMainWindow,
  open,
  popToRoot,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_EXCLUDED, DEFAULT_IGNORE, DEFAULT_KEYWORDS } from "./lib/defaults";
import { ensureFile, loadIndex, optionsSignature, removeFromIndex } from "./lib/indexer";
import {
  DATA_DIR,
  STALE_AFTER_MS,
  indexOptions,
  openInEditor,
  openInFinder,
  openInTerminal,
  prefs,
  rebuildIndex,
} from "./lib/raycast";
import { searchFolders } from "./lib/search";
import {
  EXCLUDED_FILE,
  IGNORE_FILE,
  KEYWORDS_FILE,
  addExcluded,
  addKeyword,
  loadKeywords,
  loadUsage,
  pruneMissing,
  recordPick,
  saveUsage,
} from "./lib/store";
import { FolderEntry, IndexMeta, MatchReason, SearchResult, UsageState } from "./lib/types";

const REASON_COLOR: Record<MatchReason, Color> = {
  keyword: Color.Purple,
  project: Color.Blue,
  learned: Color.Orange,
  recent: Color.SecondaryText,
  path: Color.SecondaryText,
  name: Color.SecondaryText,
};

const REASON_HELP: Record<MatchReason, string> = {
  keyword: "Your keyword for this folder (Edit Folder Keywords)",
  project: "Found in this project's description",
  learned: "You opened this folder from this search before",
  recent: "Opened recently",
  path: "Matches the folder's path",
  name: "Matches the folder's name",
};

type OpenWith = "finder" | "terminal" | "editor";

interface FolderData {
  entries: FolderEntry[];
  meta: IndexMeta;
  keywords: Map<string, string[]>;
  usage: UsageState;
  /** The index is old, or was built with different preferences / ignore rules: rebuild in the background. */
  needsRefresh: boolean;
}

async function loadFolderData(): Promise<FolderData> {
  const [keywords, usage] = await Promise.all([loadKeywords(), loadUsage(DATA_DIR)]);
  let loaded = await loadIndex(DATA_DIR);
  if (!loaded) {
    // First run (or an index from an older version): build it now.
    await rebuildIndex();
    loaded = await loadIndex(DATA_DIR);
    if (!loaded) throw new Error("The folder index could not be read after building it.");
  }
  const outdated = loaded.meta.signature !== optionsSignature(indexOptions());
  const stale = Date.now() - loaded.meta.builtAt > STALE_AFTER_MS;
  return { ...loaded, keywords, usage: pruneMissing(usage), needsRefresh: outdated || stale };
}

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export default function Command(props: LaunchProps) {
  // Text typed before choosing the command (fallback search, deeplink ?fallbackText=) becomes the first query.
  const [query, setQuery] = useState(props.fallbackText ?? "");
  const [rescanning, setRescanning] = useState(false);
  const { data, isLoading, error, revalidate } = usePromise(loadFolderData, [], {
    failureToastOptions: { title: "Could not load folders" },
  });
  const backgroundRefreshStarted = useRef(false);

  async function rescan(showProgress: boolean) {
    setRescanning(true);
    const toast = showProgress
      ? await showToast({ style: Toast.Style.Animated, title: "Indexing folders…" })
      : undefined;
    try {
      const built = await rebuildIndex();
      revalidate();
      if (toast) {
        toast.style = Toast.Style.Success;
        toast.title = `Indexed ${built.meta.count.toLocaleString()} folders`;
        toast.message = `${(built.meta.durationMs / 1000).toFixed(1)} s with ${built.meta.method}`;
      }
    } catch (e) {
      if (toast) await toast.hide();
      await showFailureToast(e, { title: "Indexing failed" });
    } finally {
      setRescanning(false);
    }
  }

  useEffect(() => {
    if (data?.needsRefresh && !backgroundRefreshStarted.current) {
      backgroundRefreshStarted.current = true;
      rescan(false);
    }
  }, [data?.needsRefresh]);

  const results: SearchResult[] = useMemo(() => {
    if (!data) return [];
    return searchFolders(data.entries, query, {
      home: "",
      meta: data.meta,
      keywords: data.keywords,
      usage: data.usage,
      now: Date.now(),
    });
  }, [data, query]);

  async function pick(entry: FolderEntry, how: OpenWith) {
    try {
      if (how === "terminal") await openInTerminal(entry.path);
      else if (how === "editor") await openInEditor(entry.path);
      else await openInFinder(entry.path);
    } catch (e) {
      await showFailureToast(e, { title: `Could not open ${entry.display}` });
      return;
    }
    // Only learn from picks that actually opened.
    if (data) await saveUsage(DATA_DIR, recordPick(data.usage, entry.path, query));
    await closeMainWindow();
    await popToRoot({ clearSearchBar: true });
  }

  async function exclude(entry: FolderEntry) {
    try {
      await addExcluded(entry.path);
      await removeFromIndex(DATA_DIR, entry.path);
      revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: `Excluded ${entry.display}`,
        message: "Listed in ~/.config/folder-jump/excluded",
      });
    } catch (e) {
      await showFailureToast(e, { title: `Could not exclude ${entry.display}` });
    }
  }

  const editorApp = prefs().editorApp;
  const primary: OpenWith = prefs().primaryAction ?? "finder";
  const order: OpenWith[] = [primary, ...(["finder", "terminal", "editor"] as const).filter((a) => a !== primary)];
  const actionMeta: Record<OpenWith, { title: string; icon: Icon }> = {
    finder: { title: "Open in Finder", icon: Icon.Finder },
    terminal: { title: "Open in Terminal", icon: Icon.Terminal },
    editor: { title: "Open in Editor", icon: Icon.Code },
  };
  // The first two actions get ↵ and ⌘↵ automatically; only the third needs its own shortcut.
  const shortcuts: (Keyboard.Shortcut | undefined)[] = [undefined, undefined, { modifiers: ["opt"], key: "return" }];

  const meta = data?.meta;
  const sectionTitle = query.trim()
    ? `${results.length} ${results.length === 1 ? "match" : "matches"}`
    : results.length
      ? "Recent and frequent"
      : "Type to search";

  async function openConfigFile(file: string, defaults: string) {
    try {
      await ensureFile(file, defaults);
      await open(file, editorApp ?? "com.apple.TextEdit");
    } catch (e) {
      await showFailureToast(e, { title: "Could not open the file", message: file });
    }
  }

  const maintenanceActions = (
    <ActionPanel.Section>
      <Action
        title="Rescan Folders"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => rescan(true)}
      />
      <Action
        title="Edit Ignore Rules"
        icon={Icon.Document}
        onAction={() => openConfigFile(IGNORE_FILE, DEFAULT_IGNORE)}
      />
      <Action
        title="Edit Keywords"
        icon={Icon.Document}
        onAction={() => openConfigFile(KEYWORDS_FILE, DEFAULT_KEYWORDS)}
      />
      <Action
        title="Edit Excluded Folders"
        icon={Icon.Document}
        onAction={() => openConfigFile(EXCLUDED_FILE, DEFAULT_EXCLUDED)}
      />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading || rescanning}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search folders by name, path or keyword…"
    >
      {error && !data ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load your folders"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {maintenanceActions}
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section
            title={sectionTitle}
            subtitle={meta ? `${meta.count.toLocaleString()} folders · indexed ${ago(meta.builtAt)}` : undefined}
          >
            {results.map(({ entry, labels }) => (
              <List.Item
                key={entry.path}
                icon={entry.isProject ? { source: Icon.Folder, tintColor: Color.Blue } : Icon.Folder}
                title={entry.display.split("/").pop() || entry.display}
                subtitle={entry.display}
                accessories={labels.slice(0, 2).map((l) => ({
                  tag: { value: l.text, color: REASON_COLOR[l.reason] },
                  tooltip: REASON_HELP[l.reason],
                }))}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {order.map((how, i) => (
                        <Action
                          key={how}
                          title={actionMeta[how].title}
                          icon={actionMeta[how].icon}
                          shortcut={shortcuts[i]}
                          onAction={() => pick(entry, how)}
                        />
                      ))}
                      <Action.ShowInFinder path={entry.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                      <Action.CopyToClipboard
                        title="Copy Path"
                        content={entry.path}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Add Keyword…"
                        icon={Icon.Tag}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                        target={<AddKeywordForm entry={entry} defaultKeyword={query.trim()} onAdded={revalidate} />}
                      />
                      <Action
                        title="Exclude Folder from Index"
                        icon={Icon.EyeDisabled}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                        onAction={() => exclude(entry)}
                      />
                    </ActionPanel.Section>
                    {maintenanceActions}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
          {!isLoading && results.length === 0 && query.trim() !== "" && (
            <List.EmptyView
              icon={Icon.MagnifyingGlass}
              title={`No folder matches "${query.trim()}"`}
              description="Press ⌘R to rescan, or check the ignore rules and excluded folders."
              actions={<ActionPanel>{maintenanceActions}</ActionPanel>}
            />
          )}
        </>
      )}
    </List>
  );
}

interface KeywordFormValues {
  keyword: string;
}

function AddKeywordForm(props: { entry: FolderEntry; defaultKeyword: string; onAdded: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<KeywordFormValues>({
    initialValues: { keyword: props.defaultKeyword.includes(" ") ? "" : props.defaultKeyword },
    validation: {
      keyword: (value) => {
        if (!value?.trim()) return "Enter a keyword";
        if (/\s/.test(value.trim())) return "Use one word without spaces";
      },
    },
    async onSubmit(values) {
      const kw = values.keyword.trim().toLowerCase();
      try {
        await addKeyword(kw, props.entry.path);
      } catch (e) {
        await showFailureToast(e, { title: "Could not save the keyword" });
        return;
      }
      props.onAdded();
      await showToast({ style: Toast.Style.Success, title: `"${kw}" → ${props.entry.display}` });
      pop();
    },
  });
  return (
    <Form
      navigationTitle={`Keyword for ${props.entry.display}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Keyword" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Keyword" placeholder="e.g. infra, gateway, dotfiles" {...itemProps.keyword} />
      <Form.Description text={`Typing this keyword in Search Folders will put ${props.entry.display} at the top.`} />
    </Form>
  );
}
