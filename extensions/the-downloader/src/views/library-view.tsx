import { useEffect, useMemo, useRef, useState } from "react";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Image,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  open,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { errorText, plural } from "../lib/format.js";
import { KIND_COLOR, KIND_ICON, canChat, hostOf, safeImageUrl } from "../lib/kinds.js";
import {
  Hit,
  LibraryItem,
  Moment,
  highlight,
  listItems,
  passage,
  queryTerms,
  readParts,
  searchLibrary,
} from "../lib/library.js";
import { LibraryState, clearWaiting, forget, libraryState, waitingCount } from "../lib/library-queue.js";
import {
  addFiles,
  addHistory,
  addToLibrary,
  libraryDir,
  libraryOn,
  playAt,
  readableFiles,
} from "../lib/library-run.js";
import { itemMomentUrl, momentTime } from "../lib/play-at.js";
import { AskLibrary } from "./ask-library.js";
import { ChatAboutLinkAction } from "./chat-action.js";

const TYPING_MS = 150;
const LOOK_MS = 1_500;
const MOST_LISTED = 200;

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

function iconOf(item: LibraryItem): Image.ImageLike {
  const thumbnail = safeImageUrl(item.thumbnail);
  return thumbnail
    ? { source: thumbnail, mask: Image.Mask.RoundedRectangle, fallback: KIND_ICON[item.kind] }
    : { source: KIND_ICON[item.kind], tintColor: KIND_COLOR[item.kind] };
}

const TEXT_FROM: Record<LibraryItem["text"], string> = {
  captions: "The site's captions",
  speech: "Speech recognition on this computer",
  file: "The file itself",
  none: "Only its title can be found",
};

/** What is being read now, looked at while the view is open, and how many wait. */
function useReading(): { state?: LibraryState; left: number } {
  const [reading, setReading] = useState<{ state?: LibraryState; left: number }>({ left: 0 });
  useEffect(() => {
    const root = libraryDir();
    const look = () => {
      const next = { state: libraryState(root), left: waitingCount(root) };
      setReading((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return reading;
}

function readingText({ state, left }: { state?: LibraryState; left: number }): string | undefined {
  if (!state) return left > 0 ? `${plural(left, "download")} waiting to be read` : undefined;
  const percent = state.percent === undefined ? "" : ` ${Math.round(state.percent)}%`;
  // The one that is being read waits as well until it is done.
  return `${state.title}: ${state.stage}${percent}${left > 1 ? ` · ${left - 1} more` : ""}`;
}

type Shown = { hits: Hit[]; searched: number };

/** The hits for what is typed; the previous ones stay until the new ones are there. */
function useSearch(
  query: string,
  version: number,
): { shown?: Shown; searching: boolean; failure?: Error; searchAgain: () => void } {
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async ({ query }: { query: string; version: number }): Promise<Shown | undefined> => {
      if (!query) return undefined;
      const signal = abortable.current?.signal;
      // The next key typed meanwhile ends this wait, and the search with it.
      await sleep(TYPING_MS, undefined, { signal });
      return searchLibrary(libraryDir(), query, { signal });
    },
    [{ query, version }],
    { abortable, failureToastOptions: { title: "Couldn't Search" } },
  );
  if (!query) return { searching: false, searchAgain: revalidate };
  return { shown: data, searching: isLoading, failure: isLoading ? undefined : error, searchAgain: revalidate };
}

/** The passage a moment is in, with the found words marked, or how the item begins. */
function textMarkdown(item: LibraryItem, moment: Moment | undefined, query: string): string {
  const parts = readParts(libraryDir(), item.id);
  if (parts.length === 0) return item.note ? `*${item.note}*` : "*There is no text of it.*";
  const said = passage(parts, moment?.part ?? 0);
  const head = moment && moment.start !== null ? `### ${momentTime(moment.start)}\n\n` : "";
  return head + highlight(said, query ? queryTerms(query) : []);
}

function ItemDetail({
  item,
  moment,
  query,
  found,
}: {
  item: LibraryItem;
  moment?: Moment;
  query: string;
  found?: number;
}) {
  const markdown = useMemo(() => textMarkdown(item, moment, query), [item.id, item.at, moment?.part, query]);
  const { Label, Link } = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Title" text={item.title} />
          {item.uploader && <Label title="From" text={item.uploader} />}
          {found !== undefined && found > 0 && <Label title="Found" text={plural(found, "time")} />}
          {item.duration !== undefined && <Label title="Length" text={momentTime(item.duration)} />}
          <Label title="Downloaded" text={day(item.at)} />
          <Label title="Text" text={TEXT_FROM[item.text]} />
          <Label title="File" text={path.basename(item.filePath)} />
          {item.url && <Link title="Link" text={hostOf(item.url)} target={item.url} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** Which of the person's own files go into the library. */
function AddForm({ onAdded }: { onAdded: () => void }) {
  const { pop } = useNavigation();
  const [chosen, setChosen] = useState<string[]>([]);
  async function add() {
    const files = readableFiles(chosen);
    const added = addFiles(files);
    await showToast(
      added > 0
        ? {
            style: Toast.Style.Success,
            title: `${plural(added, "file")} Added`,
            message: "They are read in the background.",
          }
        : { style: Toast.Style.Failure, title: files.length > 0 ? "Already in the Library" : "Nothing to Read There" },
    );
    if (added > 0) {
      pop();
      onAdded();
    }
  }
  return (
    <Form
      navigationTitle="Add Files to the Library"
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Plus} title="Add to Library" onSubmit={add} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Files or Folders"
        allowMultipleSelection
        canChooseDirectories
        canChooseFiles
        value={chosen}
        onChange={setChosen}
      />
      <Form.Description
        title=""
        text="Videos, recordings, saved pages, notes and subtitles. The files stay where they are. Speech in them is recognized only with Transcribe Locally Without Captions on."
      />
    </Form>
  );
}

async function tryTo(work: () => Promise<unknown>, title: string) {
  try {
    await work();
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title, message: errorText(error) });
  }
}

export function SearchLibrary() {
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const query = text.trim();
  const reading = useReading();
  // What was just read can be found at once.
  const readSoFar = useRef(reading.left);
  useEffect(() => {
    if (reading.left < readSoFar.current) setVersion((v) => v + 1);
    readSoFar.current = reading.left;
  }, [reading.left]);
  const { shown, searching, failure, searchAgain } = useSearch(query, version);
  const items = useMemo(() => (query ? [] : listItems(libraryDir(), MOST_LISTED)), [!query, version]);
  const reload = () => setVersion((v) => v + 1);
  const on = libraryOn();
  const status = readingText(reading);

  const dropWaiting = reading.left > 0 && (
    <Action
      icon={Icon.Stop}
      title="Don't Read What's Waiting"
      onAction={() => {
        clearWaiting(libraryDir());
        reload();
      }}
    />
  );
  // Turned off, nothing is read: what is in the library can be searched, but not added to.
  const adding = !on ? (
    <ActionPanel.Section>
      <Action icon={Icon.Gear} title="Turn on the Library in Preferences" onAction={openExtensionPreferences} />
      {dropWaiting}
    </ActionPanel.Section>
  ) : (
    <ActionPanel.Section>
      <Action
        icon={Icon.Clock}
        title="Add Everything from Download History"
        onAction={async () => {
          const added = await addHistory();
          await showToast(
            added > 0
              ? {
                  style: Toast.Style.Success,
                  title: `${plural(added, "download")} Added`,
                  message: "They are read in the background.",
                }
              : { style: Toast.Style.Success, title: "Everything Is in the Library" },
          );
          reload();
        }}
      />
      <Action.Push icon={Icon.PlusCircle} title="Add Files or Folders…" target={<AddForm onAdded={reload} />} />
      {dropWaiting}
    </ActionPanel.Section>
  );
  const ask = query && (
    <Action.Push
      icon={Icon.Stars}
      title="Ask AI About This"
      shortcut={{ macOS: { modifiers: ["cmd"], key: "j" }, Windows: { modifiers: ["ctrl"], key: "j" } }}
      target={<AskLibrary question={query} />}
    />
  );

  function actions(item: LibraryItem, moment?: Moment) {
    const there = fs.existsSync(item.filePath);
    const at = moment?.start ?? null;
    const link = at === null ? item.url : (itemMomentUrl(item, at) ?? item.url);
    const openFile = there && <Action.Open title="Open File" target={item.filePath} />;
    return (
      <ActionPanel title={item.title}>
        {there && at !== null && (
          <Action
            icon={Icon.Play}
            title={`Play from ${momentTime(at)}`}
            onAction={() => tryTo(() => playAt(item, at), "Couldn't Play It")}
          />
        )}
        {openFile}
        {link && (
          <Action
            icon={Icon.Globe}
            title={at !== null && link !== item.url ? "Open at This Moment on the Web" : "Open Link"}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => open(link)}
          />
        )}
        {ask}
        <ActionPanel.Section>
          {there && <Action.ShowInFinder path={item.filePath} />}
          {moment && (
            <Action
              icon={Icon.CopyClipboard}
              title="Copy Passage"
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={async () => {
                await Clipboard.copy(passage(readPartsOf(item), moment.part));
                await showToast({ style: Toast.Style.Success, title: "Passage Copied", message: item.title });
              }}
            />
          )}
          {link && <Action.CopyToClipboard title="Copy Link" content={link} />}
          {item.text !== "none" && <CopyAllAction item={item} />}
          {item.url && canChat(item.url) && <ChatAboutLinkAction url={item.url} />}
        </ActionPanel.Section>
        <ActionPanel.Section>
          {there && on && (
            <Action
              icon={Icon.ArrowClockwise}
              title="Read It Again"
              onAction={async () => {
                addToLibrary([item]);
                await showToast({ style: Toast.Style.Success, title: "It Is Read Again", message: item.title });
              }}
            />
          )}
          <Action
            icon={Icon.Trash}
            title="Remove from Library"
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={async () => {
              const sure = await confirmAlert({
                title: "Remove from Library?",
                message: `“${item.title}” can't be searched anymore. Its file stays where it is.`,
                icon: Icon.Trash,
                primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
              });
              if (!sure) return;
              forget(libraryDir(), item.id);
              reload();
            }}
          />
        </ActionPanel.Section>
        {adding}
      </ActionPanel>
    );
  }

  const row = (item: LibraryItem, moment: Moment | undefined, found?: number) => {
    const id = `${item.id}-${moment?.part ?? "item"}`;
    const time = moment && moment.start !== null ? momentTime(moment.start) : undefined;
    return (
      <List.Item
        key={id}
        id={id}
        icon={moment ? { source: time ? Icon.Play : Icon.Text, tintColor: KIND_COLOR[item.kind] } : iconOf(item)}
        title={moment ? moment.text : item.title}
        accessories={
          moment
            ? time
              ? [{ tag: time }]
              : []
            : item.text === "none"
              ? [{ icon: Icon.SpeechBubble, tooltip: item.note ?? TEXT_FROM.none }]
              : []
        }
        // Read from disk for the selected one only.
        detail={
          selected === id ? (
            <ItemDetail item={item} moment={moment} query={query} found={found} />
          ) : (
            <List.Item.Detail />
          )
        }
        actions={actions(item, moment)}
      />
    );
  };

  const hits = query ? (shown?.hits ?? []) : [];
  const empty = query ? hits.length === 0 : items.length === 0;
  return (
    <List
      isLoading={searching || reading.state !== undefined}
      isShowingDetail={!empty}
      filtering={false}
      throttle
      searchText={text}
      onSearchTextChange={setText}
      onSelectionChange={setSelected}
      searchBarPlaceholder="What was said or written, e.g. creatine"
    >
      {query && failure ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't Search"
          description={errorText(failure)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={searchAgain} />
              {adding}
            </ActionPanel>
          }
        />
      ) : query && shown?.searched !== 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={searching || !shown ? "Searching…" : "Nothing Found"}
          description={
            searching || !shown
              ? undefined
              : `${shown.searched === 1 ? "The one download in your library doesn't have it." : `None of ${shown.searched} downloads has it.`} Try another word for it.${status ? `\n${status}` : ""}`
          }
          actions={<ActionPanel>{adding}</ActionPanel>}
        />
      ) : on || reading.left > 0 ? (
        <List.EmptyView
          icon={Icon.Book}
          title={status ? "Reading Your Downloads" : "The Library Is Empty"}
          description={
            status ??
            "Everything you download from now on is added by itself. Press Enter to add what you downloaded before."
          }
          actions={<ActionPanel>{adding}</ActionPanel>}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Book}
          title="Search What Is Said in Your Downloads"
          description="Turn on Library: Make Downloads Searchable in the preferences. Then add what you downloaded before from the actions here."
          actions={<ActionPanel>{adding}</ActionPanel>}
        />
      )}
      {query
        ? hits.map(({ item, moments, found }) => (
            <List.Section
              key={item.id}
              title={item.title}
              subtitle={[item.uploader, day(item.at)].filter(Boolean).join(" · ")}
            >
              {moments.length > 0 ? moments.map((moment) => row(item, moment, found)) : row(item, undefined, found)}
            </List.Section>
          ))
        : items.length > 0 && (
            <List.Section title={status ?? "In the Library"} subtitle={status ? undefined : String(items.length)}>
              {items.map((item) => row(item, undefined))}
            </List.Section>
          )}
    </List>
  );
}

const readPartsOf = (item: LibraryItem) => readParts(libraryDir(), item.id);

/** The whole text with its times, read from disk only when it is asked for. */
function CopyAllAction({ item }: { item: LibraryItem }) {
  return (
    <Action
      icon={Icon.CopyClipboard}
      title="Copy All of Its Text"
      onAction={async () => {
        const lines = readPartsOf(item).map(([start, said]) =>
          start === null ? said : `[${momentTime(start)}] ${said}`,
        );
        await Clipboard.copy(lines.join("\n"));
        await showToast({ style: Toast.Style.Success, title: "Text Copied", message: item.title });
      }}
    />
  );
}
