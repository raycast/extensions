import { useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  BrowserExtension,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  environment,
  getPreferenceValues,
  getSelectedText,
  showToast,
  useNavigation,
} from "@raycast/api";
import {
  BatchLink,
  CHANNEL_REFUSAL,
  PLAYLIST_REFUSAL,
  batchCapText,
  classify,
  extractLinks,
  linkKey,
  planBatch,
} from "../lib/batch.js";
import { startBatch } from "../lib/batch-start.js";
import { openCommand } from "../lib/command-actions.js";
import { settleOnStart } from "../lib/jobs/env.js";
import type { MediaChoice } from "../lib/jobs/batch-jobs.js";
import { batchMaxLinks } from "../lib/limits.js";
import { DownloadHistory, HISTORY_SHORTCUT } from "./history-view.js";

// Download Links: the links in the clipboard, the selected text, the browser's tabs and the search bar, to pick from
// and queue as one batch. Each picked link becomes its own download (see `startBatch`).

type Source = "clipboard" | "selected" | "tabs" | "pasted";
type Row = BatchLink & { key: string; source: Source; title: string };
type Found = { clipboard: string[]; selected: string[]; tabs: { url: string; title?: string }[] };

const SECTIONS: { source: Source; title: string }[] = [
  { source: "clipboard", title: "Clipboard" },
  { source: "selected", title: "Selected Text" },
  { source: "tabs", title: "Browser Tabs" },
  { source: "pasted", title: "Pasted" },
];

const TYPE_TAGS: Record<BatchLink["type"], { value: string; color: Color }> = {
  video: { value: "Video", color: Color.Blue },
  gallery: { value: "Gallery", color: Color.Purple },
  webpage: { value: "Webpage", color: Color.Orange },
};

const SELECT_ALL: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "a" },
  Windows: { modifiers: ["ctrl", "shift"], key: "a" },
};
const DESELECT_ALL: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};

/** Every link of every source once, in the order of the sections: a link found twice is listed where it came first. */
function rowsOf(found: Found, pasted: string[]): Row[] {
  const rows: Row[] = [];
  const seen = new Set<string>();
  const add = (source: Source, url: string, title?: string) => {
    const key = linkKey(url);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ ...classify(url), key, source, title: title?.trim() || url });
  };
  for (const url of found.clipboard) add("clipboard", url);
  for (const url of found.selected) add("selected", url);
  for (const tab of found.tabs) add("tabs", tab.url, tab.title);
  for (const url of pasted) add("pasted", url);
  return rows;
}

/** The links in the clipboard, the selected text and (with Browser Extension Support) the browser's tabs. */
async function readSources(tabsAllowed: boolean): Promise<Found> {
  let clipboard = "";
  try {
    clipboard = (await Clipboard.readText()) ?? "";
  } catch {
    /* clipboard unavailable */
  }
  let selected = "";
  try {
    selected = await getSelectedText();
  } catch {
    /* no selection, or no app to read it from */
  }
  let tabs: { url: string; title?: string }[] = [];
  if (tabsAllowed) {
    try {
      // Only a tab's whole link counts, as Fast Download takes one: a tab's address is never prose.
      tabs = (await BrowserExtension.getTabs())
        .filter((tab) => extractLinks(tab.url)[0] === tab.url)
        .map((tab) => ({ url: tab.url, title: tab.title }));
    } catch {
      /* no browser extension */
    }
  }
  return { clipboard: extractLinks(clipboard), selected: extractLinks(selected), tabs };
}

export function BatchView() {
  const { push } = useNavigation();
  const cap = useMemo(() => batchMaxLinks(), []);
  const tabsAllowed = useMemo(
    () =>
      !!getPreferenceValues<ExtensionPreferences>().enableBrowserExtensionSupport &&
      environment.canAccess(BrowserExtension),
    [],
  );
  // Downloads that finished while no command was open: the hour's YouTube count includes them before any reservation.
  const settling = useRef<Promise<void> | undefined>(undefined);
  // A second ⌘↵ while the first is still queueing does nothing.
  const busy = useRef(false);

  const [loading, setLoading] = useState(true);
  const [found, setFound] = useState<Found>({ clipboard: [], selected: [], tabs: [] });
  const [searchText, setSearchText] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [media, setMedia] = useState<MediaChoice>("prefs");
  const [starting, setStarting] = useState(false);
  // Pasted links already offered: one deselected stays deselected while the text around it changes.
  const offered = useRef(new Set<string>());

  const pasted = useMemo(() => extractLinks(searchText), [searchText]);
  const rows = useMemo(() => rowsOf(found, pasted), [found, pasted]);
  const picked = rows.filter((row) => !row.refusal && selected.has(row.key));

  const refuseOverCap = () => {
    if (cap !== undefined) void showToast({ style: Toast.Style.Failure, title: batchCapText(cap) });
  };

  /** Add `candidates` (in order) to the selection while the cap allows; true when some did not fit. */
  const selectUpTo = (
    candidates: Row[],
    current: Set<string>,
    shown: Row[] = rows,
  ): { next: Set<string>; over: boolean } => {
    const already = shown.filter((row) => !row.refusal && current.has(row.key)).length;
    const fresh = candidates.filter((row) => !row.refusal && !current.has(row.key));
    const { taken, over } = planBatch(fresh, cap === undefined ? undefined : Math.max(0, cap - already));
    const next = new Set(current);
    for (const row of taken) next.add(row.key);
    return { next, over: over.length > 0 };
  };

  useEffect(() => {
    settling.current = settleOnStart();
    let gone = false;
    (async () => {
      const sources = await readSources(tabsAllowed);
      if (gone) return;
      setFound(sources);
      // The clipboard's and the selected text's links are what opening this command asks for: picked from the start.
      const initial = rowsOf(sources, []).filter((row) => row.source === "clipboard" || row.source === "selected");
      const { taken, over } = planBatch(initial, cap);
      setSelected(new Set(taken.map((row) => row.key)));
      if (over.length > 0) refuseOverCap();
      setLoading(false);
    })();
    return () => {
      gone = true;
    };
  }, []);

  const onSearchTextChange = (text: string) => {
    setSearchText(text);
    const nextRows = rowsOf(found, extractLinks(text));
    // A pasted link taken out of the search bar is no longer listed, and is no longer picked either: what the title
    // counts is what ⌘↵ queues. Pasted again, it is offered again.
    const listed = new Set(nextRows.map((row) => row.key));
    const kept = new Set([...selected].filter((key) => listed.has(key)));
    for (const key of offered.current) if (!listed.has(key)) offered.current.delete(key);
    // A link pasted into the search bar is picked as it appears (unless the cap is reached), once.
    const fresh = nextRows.filter((row) => row.source === "pasted" && !offered.current.has(row.key));
    for (const row of fresh) offered.current.add(row.key);
    const { next, over } = selectUpTo(fresh, kept, nextRows);
    if (next.size !== selected.size || [...next].some((key) => !selected.has(key))) setSelected(next);
    if (over) refuseOverCap();
  };

  const toggle = (row: Row) => {
    if (selected.has(row.key)) {
      const next = new Set(selected);
      next.delete(row.key);
      setSelected(next);
      return;
    }
    if (cap !== undefined && picked.length >= cap) return refuseOverCap();
    setSelected(new Set(selected).add(row.key));
  };

  const selectAll = () => {
    const { next, over } = selectUpTo(rows, selected);
    setSelected(next);
    if (over) refuseOverCap();
  };

  const download = async () => {
    if (busy.current) return;
    if (picked.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Links Selected",
        message: "Press Enter on a link to select it.",
      });
      return;
    }
    // Never more than the cap, whatever the selection holds (startBatch refuses such a batch as well).
    const { over } = planBatch(picked, cap);
    if (over.length > 0) return refuseOverCap();
    busy.current = true;
    setStarting(true);
    try {
      // Nothing queued: the toast says why, and the links stay here to change and try again.
      if (await startBatch(picked, media, settling.current ?? Promise.resolve())) {
        // Back here from the history, nothing is picked any more: those links are queued.
        setSelected(new Set());
        push(<DownloadHistory />);
      }
    } finally {
      busy.current = false;
      setStarting(false);
    }
  };

  const downloadTitle =
    picked.length > 0 ? `Download ${picked.length} ${picked.length === 1 ? "Link" : "Links"}` : "Download Links";
  const shared = (
    <>
      <Action icon={Icon.Download} title={downloadTitle} onAction={download} />
      <ActionPanel.Section>
        <Action icon={Icon.CheckCircle} title="Select All" shortcut={SELECT_ALL} onAction={selectAll} />
        <Action
          icon={Icon.Circle}
          title="Deselect All"
          shortcut={DESELECT_ALL}
          onAction={() => setSelected(new Set())}
        />
        <Action.Push
          icon={Icon.Clock}
          title="Show Download History"
          shortcut={HISTORY_SHORTCUT}
          target={<DownloadHistory />}
        />
      </ActionPanel.Section>
    </>
  );

  return (
    <List
      isLoading={loading || starting}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      searchBarPlaceholder="Paste links here, or pick from the list"
      navigationTitle={picked.length > 0 ? `Download Links · ${picked.length} selected` : "Download Links"}
      searchBarAccessory={
        <List.Dropdown tooltip="Video Links As" value={media} onChange={(value) => setMedia(value as MediaChoice)}>
          <List.Dropdown.Item value="prefs" title="As in Preferences" />
          <List.Dropdown.Item value="video" title="Video" />
          <List.Dropdown.Item value="audio" title="Audio Only" />
        </List.Dropdown>
      }
    >
      {!loading && rows.length === 0 ? (
        <List.EmptyView
          icon={Icon.Link}
          title="No Links Found"
          description="Copy or select text with links in it, or paste links into the search bar. Each link is downloaded on its own, one after another."
        />
      ) : (
        SECTIONS.map(({ source, title }) => {
          const inSection = rows.filter((row) => row.source === source);
          if (inSection.length === 0) return null;
          return (
            <List.Section key={source} title={title} subtitle={String(inSection.length)}>
              {inSection.map((row) => {
                const isPicked = !row.refusal && selected.has(row.key);
                return (
                  <List.Item
                    key={row.key}
                    title={row.title}
                    keywords={[row.url]}
                    icon={
                      row.refusal
                        ? { source: Icon.XMarkCircle, tintColor: Color.SecondaryText }
                        : isPicked
                          ? { source: Icon.CheckCircle, tintColor: Color.Green }
                          : Icon.Circle
                    }
                    accessories={
                      row.refusal
                        ? [{ tag: { value: row.refusal, color: Color.Red }, tooltip: row.url }]
                        : [{ text: row.site, tooltip: row.url }, { tag: TYPE_TAGS[row.type] }]
                    }
                    actions={
                      <ActionPanel>
                        {row.refusal ? (
                          row.refusal === PLAYLIST_REFUSAL || row.refusal === CHANNEL_REFUSAL ? (
                            <Action
                              icon={Icon.Download}
                              title="Open in Download"
                              onAction={() => openCommand("index", { url: row.url })}
                            />
                          ) : (
                            <Action.CopyToClipboard title="Copy Link" content={row.url} />
                          )
                        ) : (
                          <Action
                            icon={isPicked ? Icon.Circle : Icon.CheckCircle}
                            title={isPicked ? "Deselect Link" : "Select Link"}
                            onAction={() => toggle(row)}
                          />
                        )}
                        {shared}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          );
        })
      )}
    </List>
  );
}
