import fs from "node:fs";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  BrowserExtension,
  Clipboard,
  Color,
  Icon,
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
  CutRange,
  PLAYLIST_REFUSAL,
  batchCapText,
  classify,
  cutRangeText,
  expandLinks,
  extractLinks,
  linkKey,
  planBatch,
} from "../lib/batch.js";
import { startBatch } from "../lib/batch-start.js";
import { openCommand } from "../lib/command-actions.js";
import { settleOnStart } from "../lib/jobs/env.js";
import type { MediaChoice } from "../lib/jobs/batch-jobs.js";
import { resolveBrowser } from "../lib/browsers.js";
import { probeLogin, ytdlpConfigUsed } from "../lib/config.js";
import { mayHoldImages } from "../lib/detect.js";
import { batchMaxLinks, rangeLimit } from "../lib/limits.js";
import { LinkChecks, LinkFound, checkLink, foundLabel } from "../lib/link-check.js";
import { forceIpv4, getDenoPath, getGalleryDlPath, getffmpegPath, getytdlPath } from "../utils.js";
import { DownloadHistory, HISTORY_SHORTCUT } from "./history-view.js";
import { DESELECT_ALL, SELECT_ALL } from "./selection-shortcuts.js";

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
  file: { value: "File", color: Color.Green },
};

/**
 * Every link of every source once, in the order of the sections: a link found twice is listed where it came first. A
 * numbered range in a link to files (`file[001-025].zip`) is its files, at most `limit` of them (see `expandLinks`).
 */
function rowsOf(found: Found, pasted: string[], limit: number): Row[] {
  const rows: Row[] = [];
  const seen = new Set<string>();
  const add = (source: Source, url: string, title?: string) => {
    const key = linkKey(url);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ ...classify(url), key, source, title: title?.trim() || url });
  };
  for (const url of expandLinks(found.clipboard, limit).links) add("clipboard", url);
  for (const url of expandLinks(found.selected, limit).links) add("selected", url);
  for (const tab of found.tabs) add("tabs", tab.url, tab.title);
  for (const url of expandLinks(pasted, limit).links) add("pasted", url);
  return rows;
}

/** For each of these texts whose ranges stand for more files than are listed: how many they name and list. */
function cutRanges(texts: string[][], limit: number): CutRange[] {
  return texts.map((links) => expandLinks(links, limit).cut).filter((cut): cut is CutRange => cut !== undefined);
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

/** How many picked links are asked about at a time (one per site). */
const CHECKS_AT_ONCE = 3;

/** What a picked link holds, asked as its download would ask (see `checkLink`). */
function checkPicked(url: string, signal: AbortSignal): Promise<LinkFound> {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const deno = getDenoPath();
  return checkLink(
    url,
    {
      gallery: {
        binaryPath: getGalleryDlPath(),
        cookiesFromBrowser: resolveBrowser(prefs.cookiesFromBrowser, prefs.cookiesFromBrowserCustom).spec || undefined,
      },
      // A video found can only be downloaded with ffmpeg.
      video: fs.existsSync(getffmpegPath())
        ? {
            binaryPath: getytdlPath(),
            forceIpv4,
            denoPath: fs.existsSync(deno) ? deno : undefined,
            useConfig: ytdlpConfigUsed(),
            loginIfRefused: probeLogin(url).loginIfRefused,
          }
        : undefined,
    },
    { signal },
  );
}

/** The accessories of a link the batch takes: its site, and what it is, or what it turned out to be. */
function typeAccessories(row: Row, check: ReturnType<LinkChecks<LinkFound>["get"]>): List.Item.Accessory[] {
  const label = check?.state === "done" && check.found ? foundLabel(check.found) : undefined;
  const tag = label
    ? { value: label.text, color: label.type ? TYPE_TAGS[label.type].color : Color.SecondaryText }
    : TYPE_TAGS[row.type];
  return [
    ...(check?.state === "checking" ? [{ icon: Icon.CircleProgress, tooltip: "Checking what this link holds" }] : []),
    { text: row.site, tooltip: row.url },
    {
      tag,
      tooltip: !label
        ? "Judged by its address"
        : label.type
          ? "Found at this link"
          : "gallery-dl found no images or videos in this post",
    },
  ];
}

/** `initialText`: links handed over to be listed as pasted (a numbered range from Download or Fast Download). */
export function BatchView({ initialText = "" }: { initialText?: string } = {}) {
  const { push } = useNavigation();
  const cap = useMemo(() => batchMaxLinks(), []);
  // How many files one numbered range is listed as: as many as one batch takes, or RANGE_LIMIT_UNLIMITED.
  const limit = useMemo(() => rangeLimit(), []);
  // A range told of once: its length and that only the first are listed.
  const told = useRef(new Set<string>());
  const tellCut = (cuts: CutRange[]) => {
    const fresh = cuts.find((cut) => !told.current.has(cut.key));
    for (const cut of cuts) told.current.add(cut.key);
    if (fresh) void showToast({ style: Toast.Style.Failure, ...cutRangeText(fresh, cap) });
  };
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
  const [searchText, setSearchText] = useState(initialText);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // As they are now, for the reading that started with the command and ends later.
  const now = useRef({ text: searchText, selected });
  now.current = { text: searchText, selected };
  const [media, setMedia] = useState<MediaChoice>("prefs");
  const [starting, setStarting] = useState(false);
  // Pasted links already offered: one deselected stays deselected while the text around it changes.
  const offered = useRef(new Set<string>());

  const pasted = useMemo(() => extractLinks(searchText), [searchText]);
  const rows = useMemo(() => rowsOf(found, pasted, limit), [found, pasted, limit]);
  const picked = rows.filter((row) => !row.refusal && selected.has(row.key));

  // Picked links whose address doesn't tell what they hold are asked about while they are listed.
  const [, setChecked] = useState(0);
  const checks = useRef<LinkChecks<LinkFound> | undefined>(undefined);
  checks.current ??= new LinkChecks<LinkFound>({
    check: checkPicked,
    atOnce: CHECKS_AT_ONCE,
    onChange: () => setChecked((n) => n + 1),
  });
  const askAboutPicked = () => checks.current?.want(picked.filter((row) => mayHoldImages(row.url)));
  const pickedKeys = picked.map((row) => row.key).join("\n");
  useEffect(askAboutPicked, [pickedKeys]);
  useEffect(() => () => checks.current?.stop(), []);
  /** The link with what is known of it by now; the rest is asked by its download, at its turn. */
  const withFound = (row: Row): Row => {
    const check = checks.current?.get(row.key);
    const label = check?.state === "done" && check.found ? foundLabel(check.found) : undefined;
    return label?.type === "gallery" || label?.type === "video" ? { ...row, found: label.type } : row;
  };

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
      // The clipboard's and the selected text's links are what opening this command asks for: picked from the start,
      // and so are the links it was opened with. What was pasted meanwhile was picked as it appeared, and may have
      // been taken out again since: that stays as it is.
      const inSearchBar = extractLinks(now.current.text);
      const listed = rowsOf(sources, inSearchBar, limit);
      const initial = listed.filter((row) => row.source !== "tabs" && !offered.current.has(row.key));
      for (const row of initial) if (row.source === "pasted") offered.current.add(row.key);
      const { next, over } = selectUpTo(initial, now.current.selected, listed);
      setSelected(next);
      const cut = cutRanges([sources.clipboard, sources.selected, inSearchBar], limit);
      if (cut.length > 0) tellCut(cut);
      else if (over) refuseOverCap();
      setLoading(false);
    })();
    return () => {
      gone = true;
    };
  }, []);

  const onSearchTextChange = (text: string) => {
    setSearchText(text);
    const nextRows = rowsOf(found, extractLinks(text), limit);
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
    const cut = cutRanges([extractLinks(text)], limit).filter((c) => !told.current.has(c.key));
    if (cut.length > 0) tellCut(cut);
    else if (over) refuseOverCap();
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
    let queued = false;
    try {
      const links = picked.map(withFound);
      // What isn't known yet is asked by the downloads themselves, not twice.
      checks.current?.stop();
      // Nothing queued: the toast says why, and the links stay here to change and try again.
      queued = await startBatch(links, media, settling.current ?? Promise.resolve());
      if (queued) {
        // Back here from the history, nothing is picked any more: those links are queued.
        setSelected(new Set());
        push(<DownloadHistory />);
      }
    } finally {
      busy.current = false;
      setStarting(false);
      if (!queued) askAboutPicked();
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
                        : typeAccessories(row, checks.current?.get(row.key))
                    }
                    actions={
                      <ActionPanel>
                        {row.refusal ? (
                          row.refusal === PLAYLIST_REFUSAL || row.refusal === CHANNEL_REFUSAL ? (
                            <>
                              <Action
                                icon={Icon.Download}
                                title="Open in Download"
                                onAction={() => openCommand("index", { url: row.url })}
                              />
                              <Action
                                icon={Icon.Bell}
                                title={
                                  row.refusal === PLAYLIST_REFUSAL ? "Follow This Playlist…" : "Follow This Channel…"
                                }
                                onAction={() => openCommand("following", { url: row.url })}
                              />
                            </>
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
