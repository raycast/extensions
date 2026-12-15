import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  LaunchProps,
  List,
  Toast,
  closeMainWindow,
  popToRoot,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { excludePatternFor, loadIndex } from "./lib/indexer";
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
  IGNORE_FILE,
  KEYWORDS_FILE,
  addKeyword,
  appendIgnoreRule,
  emptyUsage,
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
  const [entries, setEntries] = useState<FolderEntry[]>([]);
  const [meta, setMeta] = useState<IndexMeta | undefined>();
  const [keywords, setKeywords] = useState<Map<string, string[]>>(new Map());
  const [usage, setUsage] = useState<UsageState>(emptyUsage());
  const [loading, setLoading] = useState(true);
  const started = useRef(false);

  async function reindex(showProgress: boolean) {
    const toast = showProgress
      ? await showToast({ style: Toast.Style.Animated, title: "Indexing folders…" })
      : undefined;
    try {
      const built = await rebuildIndex();
      const loaded = await loadIndex(DATA_DIR);
      if (loaded) {
        setEntries(loaded.entries);
        setMeta(loaded.meta);
      }
      if (toast) {
        toast.style = Toast.Style.Success;
        toast.title = `Indexed ${built.meta.count.toLocaleString()} folders`;
        toast.message = `${(built.meta.durationMs / 1000).toFixed(1)} s with ${built.meta.method}`;
      }
    } catch (e) {
      if (toast) {
        toast.style = Toast.Style.Failure;
        toast.title = "Indexing failed";
        toast.message = (e as Error).message;
      }
    }
  }

  useEffect(() => {
    // Run once (React StrictMode in development calls effects twice).
    if (started.current) return;
    started.current = true;
    (async () => {
      const [loaded, kw, u] = await Promise.all([loadIndex(DATA_DIR), loadKeywords(), loadUsage(DATA_DIR)]);
      setKeywords(kw);
      setUsage(pruneMissing(u));
      if (loaded) {
        setEntries(loaded.entries);
        setMeta(loaded.meta);
        setLoading(false);
        if (Date.now() - loaded.meta.builtAt > STALE_AFTER_MS) await reindex(false);
      } else {
        await reindex(true);
        setLoading(false);
      }
    })();
  }, []);

  const results: SearchResult[] = useMemo(() => {
    if (!meta) return [];
    return searchFolders(entries, query, { home: "", meta, keywords, usage, now: Date.now() });
  }, [entries, meta, keywords, usage, query]);

  async function pick(entry: FolderEntry, how: "finder" | "terminal" | "editor") {
    const next = recordPick(usage, entry.path, query);
    setUsage(next);
    await saveUsage(DATA_DIR, next);
    if (how === "terminal") await openInTerminal(entry.path);
    else if (how === "editor") await openInEditor(entry.path);
    else await openInFinder(entry.path);
    await closeMainWindow();
    await popToRoot({ clearSearchBar: true });
  }

  async function exclude(entry: FolderEntry) {
    const rule = excludePatternFor(entry.path, indexOptions().roots);
    await appendIgnoreRule(rule);
    setEntries((list) => list.filter((e) => e.path !== entry.path && !e.path.startsWith(entry.path + "/")));
    await showToast({
      style: Toast.Style.Success,
      title: `Excluded ${entry.display}`,
      message: `Added "${rule}" to the ignore file`,
    });
  }

  const primary = prefs().primaryAction ?? "finder";
  const order: ("finder" | "terminal" | "editor")[] = [
    primary,
    ...(["finder", "terminal", "editor"] as const).filter((a) => a !== primary),
  ];
  const actionMeta = {
    finder: { title: "Open in Finder", icon: Icon.Finder },
    terminal: { title: "Open in Terminal", icon: Icon.Terminal },
    editor: { title: "Open in Editor", icon: Icon.Code },
  };
  const shortcuts: (undefined | { modifiers: ("cmd" | "opt")[]; key: "return" })[] = [
    undefined,
    { modifiers: ["cmd"], key: "return" },
    { modifiers: ["opt"], key: "return" },
  ];

  const sectionTitle = query.trim()
    ? `${results.length} ${results.length === 1 ? "match" : "matches"}`
    : results.length
      ? "Recent and frequent"
      : "Type to search";

  return (
    <List
      isLoading={loading}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search folders by name, path or keyword…"
    >
      <List.Section
        title={sectionTitle}
        subtitle={meta ? `${meta.count.toLocaleString()} folders · indexed ${ago(meta.builtAt)}` : undefined}
      >
        {results.map(({ entry, labels }) => {
          return (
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
                      target={<AddKeywordForm entry={entry} defaultKeyword={query.trim()} onAdded={setKeywords} />}
                    />
                    <Action
                      title="Exclude Folder from Index"
                      icon={Icon.EyeDisabled}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                      onAction={() => exclude(entry)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      title="Rescan Folders"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => reindex(true)}
                    />
                    <Action.Open
                      title="Edit Ignore Rules"
                      icon={Icon.Document}
                      target={IGNORE_FILE}
                      application={prefs().editorApp}
                    />
                    <Action.Open
                      title="Edit Keywords"
                      icon={Icon.Document}
                      target={KEYWORDS_FILE}
                      application={prefs().editorApp}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {!loading && results.length === 0 && query.trim() !== "" && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={`No folder matches "${query.trim()}"`}
          description="Press ⌘R to rescan, or check the ignore rules if the folder is excluded."
          actions={
            <ActionPanel>
              <Action title="Rescan Folders" icon={Icon.ArrowClockwise} onAction={() => reindex(true)} />
              <Action.Open
                title="Edit Ignore Rules"
                icon={Icon.Document}
                target={IGNORE_FILE}
                application={prefs().editorApp}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function AddKeywordForm(props: {
  entry: FolderEntry;
  defaultKeyword: string;
  onAdded: (k: Map<string, string[]>) => void;
}) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      navigationTitle={`Keyword for ${props.entry.display}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Keyword"
            onSubmit={async (values: { keyword: string }) => {
              const kw = values.keyword.trim();
              if (!kw || /\s/.test(kw)) {
                setError("Use one word without spaces");
                return;
              }
              await addKeyword(kw, props.entry.path);
              props.onAdded(await loadKeywords());
              await showToast({ style: Toast.Style.Success, title: `"${kw.toLowerCase()}" → ${props.entry.display}` });
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="keyword"
        title="Keyword"
        placeholder="e.g. ssh, gateway, dotfiles"
        defaultValue={props.defaultKeyword.includes(" ") ? "" : props.defaultKeyword}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text={`Typing this keyword in Search Folders will put ${props.entry.display} at the top.`} />
    </Form>
  );
}
